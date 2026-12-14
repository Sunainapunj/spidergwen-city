#!/usr/bin/env python3
"""
Independent software renderer for a skinned GLB. Reads ONLY the .glb (JSON + binary + embedded textures) and applies
glTF skinning exactly as a viewer would:   skinMatrix_j = inverse(meshNodeWorld) * jointWorld_j * inverseBindMatrix_j
Used to verify tools/maya_to_glb.py output without Blender / three.js / a GPU.

  python3 tests/preview_glb.py model.glb out.png [front|back|side|three] [pose.json]

A pose.json is {"nodeName": [qx,qy,qz,qw], ...} overriding local rotations, and optional "__translate": {"nodeName":[dx,dy,dz]}.
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def load(path):
    d = open(path, 'rb').read()
    assert d[:4] == b'glTF'
    off, js, blob = 12, None, None
    while off < len(d):
        n, t = struct.unpack_from('<I4s', d, off)
        body = d[off + 8:off + 8 + n]
        if t == b'JSON': js = json.loads(body)
        elif t == b'BIN\x00': blob = body
        off += 8 + n
    return js, blob


def acc(js, blob, i):
    a = js['accessors'][i]; v = js['bufferViews'][a['bufferView']]
    dt = CT[a['componentType']]; n = NC[a['type']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    arr = np.frombuffer(blob, dtype=dt, count=a['count'] * n, offset=start)
    return arr.reshape(a['count'], n) if n > 1 else arr.copy()


def q_to_R(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def node_local(nd, pose):
    q = pose.get(nd.get('name'), nd.get('rotation', [0, 0, 0, 1]))
    t = np.array(nd.get('translation', [0, 0, 0]), dtype=np.float64)
    tr = pose.get('__translate', {}).get(nd.get('name'))
    if tr is not None: t = t + np.array(tr)
    M = np.eye(4); M[:3, :3] = q_to_R(q); M[:3, 3] = t
    return M


def world_matrices(js, pose):
    n = len(js['nodes']); W = [None] * n
    parent = {}
    for i, nd in enumerate(js['nodes']):
        for c in nd.get('children', []): parent[c] = i
    def get(i):
        if W[i] is None:
            L = node_local(js['nodes'][i], pose)
            W[i] = (get(parent[i]) @ L) if i in parent else L
        return W[i]
    for i in range(n): get(i)
    return W


def skinned_meshes(js, blob, pose=None):
    pose = pose or {}
    W = world_matrices(js, pose)
    out = []
    for ni, nd in enumerate(js['nodes']):
        if 'mesh' not in nd: continue
        mesh = js['meshes'][nd['mesh']]
        skin = js['skins'][nd['skin']] if 'skin' in nd else None
        if skin:
            ibm = acc(js, blob, skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1).astype(np.float64)  # column-major -> matrices
            JW = np.stack([W[j] for j in skin['joints']])
            S = JW @ ibm                                    # (J,4,4)
            S = np.linalg.inv(W[ni]) @ S if True else S
        for pr in mesh['primitives']:
            at = pr['attributes']
            P = acc(js, blob, at['POSITION']).astype(np.float64); N = acc(js, blob, at['NORMAL']).astype(np.float64)
            UV = acc(js, blob, at['TEXCOORD_0']).astype(np.float64); T = acc(js, blob, pr['indices']).astype(np.int64).reshape(-1, 3)
            if skin:
                J = acc(js, blob, at['JOINTS_0']).astype(np.int64); Wt = acc(js, blob, at['WEIGHTS_0']).astype(np.float64)
                Ph = np.concatenate([P, np.ones((len(P), 1))], 1)
                Pn = np.concatenate([N, np.zeros((len(N), 1))], 1)
                outP = np.zeros((len(P), 3)); outN = np.zeros((len(P), 3))
                for k in range(4):
                    M = S[J[:, k]]                          # (N,4,4)
                    outP += Wt[:, k:k + 1] * np.einsum('nij,nj->ni', M, Ph)[:, :3]
                    outN += Wt[:, k:k + 1] * np.einsum('nij,nj->ni', M, Pn)[:, :3]
                P, N = outP, outN
            else:
                P = (np.concatenate([P, np.ones((len(P), 1))], 1) @ W[ni].T)[:, :3]
            out.append(dict(name=nd.get('name'), P=P, N=N, UV=UV, T=T, mat=pr.get('material', 0)))
    return out


def textures(js, blob):
    imgs = []
    for im in js['images']:
        v = js['bufferViews'][im['bufferView']]
        imgs.append(np.asarray(Image.open(io.BytesIO(blob[v['byteOffset']:v['byteOffset'] + v['byteLength']])).convert('RGB')))
    mats = []
    for m in js['materials']:
        ti = m['pbrMetallicRoughness']['baseColorTexture']['index']
        mats.append(imgs[js['textures'][ti]['source']])
    return mats


def render(meshes, mats, view, size=(560, 900), pad=0.08):
    allP = np.concatenate([m['P'] for m in meshes])
    lo, hi = allP.min(0), allP.max(0)
    # camera frames: image x = screen right, image y = up; depth = toward the camera (larger = nearer)
    if view == 'front':   ax = lambda P: (P[:, 0] * -1, P[:, 1], P[:, 2])      # looking from +Z toward -Z: +X appears on the viewer's left
    elif view == 'back':  ax = lambda P: (P[:, 0], P[:, 1], -P[:, 2])
    elif view == 'side':  ax = lambda P: (P[:, 2], P[:, 1], P[:, 0])
    else: raise ValueError(view)
    sx, sy, _ = ax(allP)
    w, h = size
    scale = min(w * (1 - 2 * pad) / max(np.ptp(sx), 1e-6), h * (1 - 2 * pad) / max(np.ptp(sy), 1e-6))
    cx, cy = (sx.min() + sx.max()) / 2, (sy.min() + sy.max()) / 2
    img = np.full((h, w, 3), (24, 20, 40), dtype=np.float64); zbuf = np.full((h, w), -1e9)
    L = np.array([0.3, 0.5, 0.8]); L /= np.linalg.norm(L)
    for m in meshes:
        tex = mats[m['mat']]; th, tw, _ = tex.shape
        x, y, z = ax(m['P']); px = (x - cx) * scale + w / 2; py = h / 2 - (y - cy) * scale
        nx, ny, nz = ax(m['N'])
        for tri in m['T']:
            xs, ys = px[tri], py[tri]
            x0, x1 = int(max(0, np.floor(xs.min()))), int(min(w - 1, np.ceil(xs.max())))
            y0, y1 = int(max(0, np.floor(ys.min()))), int(min(h - 1, np.ceil(ys.max())))
            if x1 < x0 or y1 < y0: continue
            gx, gy = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
            d = (ys[1] - ys[2]) * (xs[0] - xs[2]) + (xs[2] - xs[1]) * (ys[0] - ys[2])
            if abs(d) < 1e-9: continue
            l1 = ((ys[1] - ys[2]) * (gx - xs[2]) + (xs[2] - xs[1]) * (gy - ys[2])) / d
            l2 = ((ys[2] - ys[0]) * (gx - xs[2]) + (xs[0] - xs[2]) * (gy - ys[2])) / d
            l3 = 1 - l1 - l2
            ok = (l1 >= -1e-4) & (l2 >= -1e-4) & (l3 >= -1e-4)
            if not ok.any(): continue
            zz = l1 * z[tri[0]] + l2 * z[tri[1]] + l3 * z[tri[2]]
            sub = zbuf[y0:y1 + 1, x0:x1 + 1]; upd = ok & (zz > sub)
            if not upd.any(): continue
            u = l1 * m['UV'][tri[0], 0] + l2 * m['UV'][tri[1], 0] + l3 * m['UV'][tri[2], 0]
            v = l1 * m['UV'][tri[0], 1] + l2 * m['UV'][tri[1], 1] + l3 * m['UV'][tri[2], 1]
            col = tex[np.clip((v % 1.0) * th, 0, th - 1).astype(int), np.clip((u % 1.0) * tw, 0, tw - 1).astype(int)].astype(np.float64)
            ndir = np.stack([l1 * nx[tri[0]] + l2 * nx[tri[1]] + l3 * nx[tri[2]], l1 * ny[tri[0]] + l2 * ny[tri[1]] + l3 * ny[tri[2]], l1 * nz[tri[0]] + l2 * nz[tri[1]] + l3 * nz[tri[2]]], -1)
            ndir /= np.maximum(np.linalg.norm(ndir, axis=-1, keepdims=True), 1e-9)
            shade = 0.45 + 0.55 * np.clip((ndir * L).sum(-1), -1, 1) * 0.5 + 0.275
            sub[upd] = zz[upd]
            img[y0:y1 + 1, x0:x1 + 1][upd] = (col * shade[..., None])[upd]
            zbuf[y0:y1 + 1, x0:x1 + 1] = sub
    return Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))


if __name__ == '__main__':
    glb, outp = sys.argv[1], sys.argv[2]
    view = sys.argv[3] if len(sys.argv) > 3 else 'front'
    pose = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}
    js, blob = load(glb)
    render(skinned_meshes(js, blob, pose), textures(js, blob), view).save(outp)
    print('wrote', outp)
