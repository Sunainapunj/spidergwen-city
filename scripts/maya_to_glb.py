#!/usr/bin/env python3
"""
Convert the Spider-Gwen Maya ASCII scene to a skinned GLB. No Maya, Blender or third-party converters.

  python3 scripts/maya_to_glb.py spiderGwen_project/scenes/spiderGwen.ma spiderGwen_project/sourceimages public/models/spidergwen.glb

What it exports
  * body, mask, shoes, hoodie: the BIND-POSE polygon meshes (the "...ShapeOrig" nodes), triangulated, UV-split.
  * ONE skeleton: the 92 deform joints of the body skin cluster, re-parented into clean limb chains
    (pelvis > spine > neck > head, clavicle > armRoll > elbow > wrist > fingers, legRoll > knee > ankle > ball).
    World bind matrices come from the skin cluster's bind-pre matrices, so the bind pose is exact.
  * Skin weights: body = copied from skinCluster6 (top 4 influences per vertex, renormalised).
    mask / shoes / hoodie = transferred from the NEAREST body vertex (in Maya they are wrap-deformed to the body,
    which glTF cannot express).
  * Textures: bodyColor (body, mask, shoes) and hoodieColor (hoodie), downsized to 1024 px.
  * Scale: model units -> metres so the character is 1.7 m tall.

What it does NOT export (deliberately, and reported honestly in docs/ASSET_REPORT.md)
  * blend shapes / face rig / corrective shapes, the 460-joint control rig, constraints, IK, animation.
  * normal and spec maps (Maya spec is not glTF roughness; normal-map orientation could not be verified here).
  * the web-shooter geometry.
"""
import io, json, struct, sys, os
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree

sys.path.insert(0, os.path.dirname(__file__))
from maya_ascii import MayaFile

SKIN = 'skinCluster6'
MESHES = [  # (output name, Maya bind-mesh node, material)
    ('body', 'spiderGwen_body_GEOShapeOrig', 'body'),
    ('mask', 'spiderGwen_mask_GEOShapeOrig', 'body'),
    ('shoes', 'spiderGwen_shoes_GEOShapeOrig', 'body'),
    ('hoodie', 'spiderGwen_hoodie_GEOShapeOrig', 'hoodie'),
]
TARGET_HEIGHT = 1.7


def parent_of(name):
    """Re-parenting rules: clean limb chains instead of Maya's rig hierarchy (which routes through non-skin joints)."""
    p = 'spiderGwen_'
    n = name[len(p):] if name.startswith(p) else name
    side = n[:2] if n[:2] in ('L_', 'R_') else ''
    core = n[len(side):]
    S = lambda x: p + side + x
    C = lambda x: p + 'C_' + x
    if n == 'C_pelvis_bindJNT':
        return None
    spine = ['spine1', 'spine2', 'spine3', 'spine4', 'spine5', 'cage1', 'cage2', 'neckBase', 'neck', 'head']
    if n.startswith('C_'):
        c = n[2:].replace('_bindJNT', '')
        if c in spine:
            return C('pelvis_bindJNT') if c == 'spine1' else C(spine[spine.index(c) - 1] + '_bindJNT')
        if c in ('upperHead', 'lowerHead', 'jaw'):
            return C('head_bindJNT')
    if core.startswith('breast'): return C('cage1_bindJNT')
    if core.startswith('clavicle'): return C('cage2_bindJNT')
    if core.startswith('ear_') or core == 'ear_bindJNT': return C('head_bindJNT')
    if core.startswith('earMid'): return S('ear_bindJNT')
    for limb, root in (('arm', 'clavicle_bindJNT'), ('leg', 'pelvis')):
        if core.startswith(limb + 'Roll'):
            k = int(core[len(limb) + 4])
            if k == 1:
                return S('clavicle_bindJNT') if limb == 'arm' else C('pelvis_bindJNT')
            return S(f'{limb}Roll{k - 1}_JNT')
    if core.startswith('elbow'): return S('armRoll4_JNT')
    if core.startswith('forearm'): return S('elbow_bindJNT')
    if core.startswith('wrist'): return S('elbow_bindJNT')
    if core.startswith('palm'): return S('wrist_bindJNT')
    for f in ('index', 'mid', 'ring', 'pinky', 'thumb'):
        if core.startswith(f):
            k = int(core[len(f)])
            return S('palm_bindJNT') if k == 1 else S(f'{f}{k - 1}_bindJNT')
    if core.startswith('knee'): return S('legRoll4_JNT')
    if core.startswith('lowerLeg'): return S('knee_bindJNT')
    if core.startswith('ankle'): return S('knee_bindJNT')
    if core.startswith('ball'): return S('ankle_bindJNT')
    raise ValueError(f'no parent rule for joint {name}')


def quat_from_matrix(R):
    """R: 3x3 rotation (column-vector convention). Returns (x,y,z,w)."""
    t = np.trace(R)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2; w = 0.25 * s
        x = (R[2, 1] - R[1, 2]) / s; y = (R[0, 2] - R[2, 0]) / s; z = (R[1, 0] - R[0, 1]) / s
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        w = (R[2, 1] - R[1, 2]) / s; x = 0.25 * s; y = (R[0, 1] + R[1, 0]) / s; z = (R[0, 2] + R[2, 0]) / s
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        w = (R[0, 2] - R[2, 0]) / s; x = (R[0, 1] + R[1, 0]) / s; y = 0.25 * s; z = (R[1, 2] + R[2, 1]) / s
    else:
        s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        w = (R[1, 0] - R[0, 1]) / s; x = (R[0, 2] + R[2, 0]) / s; y = (R[1, 2] + R[2, 1]) / s; z = 0.25 * s
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)


def build_mesh(M, node):
    """Triangulate, split vertices per UV, smooth normals across UV seams. Returns dict of arrays + source-vertex map."""
    m = M.mesh(node)
    pos, faces, fuv, uvs = m['pos'], m['faces'], m['face_uv'], m['uvs']
    # per-position smooth normals (area weighted)
    nrm = np.zeros_like(pos)
    for f in faces:
        for i in range(1, len(f) - 1):
            a, b, c = pos[f[0]], pos[f[i]], pos[f[i + 1]]
            n = np.cross(b - a, c - a)
            nrm[f[0]] += n; nrm[f[i]] += n; nrm[f[i + 1]] += n
    ln = np.linalg.norm(nrm, axis=1, keepdims=True); ln[ln == 0] = 1; nrm /= ln
    key, out_src, out_uv, tris = {}, [], [], []
    for f, u in zip(faces, fuv):
        idx = []
        for v, t in zip(f, u):
            k = (v, t)
            if k not in key:
                key[k] = len(out_src); out_src.append(v); out_uv.append(uvs[t])
            idx.append(key[k])
        for i in range(1, len(f) - 1):
            tris.append((idx[0], idx[i], idx[i + 1]))
    src = np.array(out_src)
    return dict(pos=pos[src], nrm=nrm[src], uv=np.array(out_uv), tris=np.array(tris, dtype=np.int64), src=src, bind_pos=pos)


def top4(W):
    """Keep the 4 largest weights per row, renormalise. Returns (idx[N,4], w[N,4])."""
    idx = np.argsort(-W, axis=1)[:, :4]
    w = np.take_along_axis(W, idx, axis=1)
    s = w.sum(1, keepdims=True); s[s == 0] = 1
    return idx, w / s


def jpeg(path, size=1024, q=88):
    im = Image.open(path).convert('RGB')
    im.thumbnail((size, size), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True); return b.getvalue()


def convert(ma_path, tex_dir, out_path, verbose=True):
    M = MayaFile(ma_path)
    inf = M.skin_influences(SKIN)           # slot -> joint name
    pm = M.skin_bind_matrices(SKIN)         # slot -> bindPre (row convention)
    Wb = M.skin_weights(SKIN, len(M.mesh(MESHES[0][1])['pos']))

    # ---- skeleton -----------------------------------------------------------------------------------
    slots = sorted(inf)
    names = [inf[s] for s in slots]
    slot_of = {inf[s]: s for s in slots}
    world_row = {n: np.linalg.inv(pm[slot_of[n]]) for n in names}   # joint world matrix AT BIND (row vectors)
    parents = {n: parent_of(n) for n in names}
    for n, p in parents.items():
        assert p is None or p in slot_of, f'{n} -> missing parent {p}'

    # ---- scale: normalise to 1.7 m using the skinned meshes' bind bounding box --------------------------
    built = {k: build_mesh(M, node) for k, node, _ in MESHES}
    allp = np.concatenate([b['pos'] for b in built.values()])
    height = allp[:, 1].max() - allp[:, 1].min()
    s = TARGET_HEIGHT / height
    y0 = allp[:, 1].min()
    if verbose:
        print(f'model height {height:.3f} units -> scale {s:.5f} (1 unit = {s*100:.2f} cm)')

    def xf(p):  # model units -> metres, feet on y=0
        q = p * s; q = q.copy(); q[..., 1] -= y0 * s; return q

    # scaled world matrices: rotation unchanged, translation transformed
    wr = {}
    for n in names:
        W = world_row[n].copy(); W[3, :3] = xf(W[3, :3]); wr[n] = W
    ibm = {n: np.linalg.inv(wr[n]) for n in names}

    nodes, node_index = [], {}
    order = []
    def visit(n):
        if n in node_index: return
        if parents[n] is not None: visit(parents[n])
        node_index[n] = len(nodes); order.append(n); nodes.append(None)
    for n in names: visit(n)
    armature = None
    bones_extra = {}
    for n in order:
        p = parents[n]
        local = wr[n] @ (np.linalg.inv(wr[p]) if p else np.eye(4))
        R = local[:3, :3]; scl = np.linalg.norm(R, axis=1)
        assert np.allclose(scl, 1, atol=1e-3), (n, scl)
        q = quat_from_matrix((R / scl[:, None]).T)
        nd = dict(name=n, translation=[float(v) for v in local[3, :3]], rotation=[float(v) for v in q])
        nodes[node_index[n]] = nd
        wq = quat_from_matrix(wr[n][:3, :3].T)
        bones_extra[n] = dict(parent=p, bindRot=[float(v) for v in wq], bindPos=[float(v) for v in wr[n][3, :3]])
    for n in order:
        p = parents[n]
        if p is not None:
            nodes[node_index[p]].setdefault('children', []).append(node_index[n])
    roots = [node_index[n] for n in order if parents[n] is None]
    assert len(roots) == 1, roots

    # ---- binary buffer ------------------------------------------------------------------------------
    buf = bytearray(); views = []; accs = []
    def add_view(data, target=None):
        while len(buf) % 4: buf.append(0)
        v = dict(buffer=0, byteOffset=len(buf), byteLength=len(data))
        if target: v['target'] = target
        buf.extend(data); views.append(v); return len(views) - 1
    def add_acc(arr, ctype, atype, target=None, minmax=False):
        vi = add_view(arr.tobytes(), target)
        a = dict(bufferView=vi, componentType=ctype, count=int(len(arr)), type=atype)
        if minmax:
            a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
        accs.append(a); return len(accs) - 1

    joint_slot = {n: i for i, n in enumerate(order)}   # skin joint index = position in `order`
    tree = cKDTree(built['body']['bind_pos'])
    prims, meshes_json, mesh_nodes = [], [], []
    # weights per source (Maya) vertex of the body, then per output vertex
    body_W_joint = np.zeros((Wb.shape[0], len(order)))
    for s_slot in range(Wb.shape[1]):
        if s_slot in inf:
            body_W_joint[:, joint_slot[inf[s_slot]]] += Wb[:, s_slot]
    for k, node, mat in MESHES:
        b = built[k]
        if k == 'body':
            W = body_W_joint[b['src']]
        else:  # nearest body vertex (bind pose) -> copy its weights
            _, nn = tree.query(b['bind_pos'][b['src']])
            W = body_W_joint[nn]
        jidx, jw = top4(W)
        # glTF winding is CCW: check the winding against the (outward) vertex normals, flip if needed
        t = b['tris']; p = b['pos']
        fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
        agree = (fn * b['nrm'][t[:, 0]]).sum(1).mean()
        if agree < 0:
            t = t[:, [0, 2, 1]]
        P = xf(b['pos']).astype(np.float32)
        N = b['nrm'].astype(np.float32)
        UV = np.stack([b['uv'][:, 0], 1.0 - b['uv'][:, 1]], 1).astype(np.float32)
        a_pos = add_acc(P, 5126, 'VEC3', 34962, True)
        a_nrm = add_acc(N, 5126, 'VEC3', 34962)
        a_uv = add_acc(UV, 5126, 'VEC2', 34962)
        a_j = add_acc(jidx.astype(np.uint16), 5123, 'VEC4', 34962)
        a_w = add_acc(jw.astype(np.float32), 5126, 'VEC4', 34962)
        itype = np.uint16 if len(P) < 65535 else np.uint32
        a_i = add_acc(t.astype(itype).reshape(-1), 5123 if itype is np.uint16 else 5125, 'SCALAR', 34963)
        meshes_json.append(dict(name=k, primitives=[dict(attributes=dict(POSITION=a_pos, NORMAL=a_nrm, TEXCOORD_0=a_uv, JOINTS_0=a_j, WEIGHTS_0=a_w), indices=a_i, material=0 if mat == 'body' else 1)]))
        if verbose:
            print(f'  {k:7} verts {len(P):5d} tris {len(t):5d} winding-agree {agree:+.4f}{" (flipped)" if agree<0 else ""}  weights from {"skinCluster6" if k=="body" else "nearest body vertex"}')

    ibm_arr = np.stack([ibm[n].astype(np.float32).reshape(16) for n in order])   # row-major flatten == glTF column-major of the transpose
    a_ibm = add_acc(ibm_arr, 5126, 'MAT4')

    images = [add_view(jpeg(os.path.join(tex_dir, 'spiderGwen_TEX_bodyColor.png'))), add_view(jpeg(os.path.join(tex_dir, 'spiderGwen_TEX_hoodieColor.png')))]
    gltf = dict(
        asset=dict(version='2.0', generator='maya_to_glb.py (custom Maya ASCII converter)'),
        scene=0, scenes=[dict(nodes=[roots[0]] + [len(nodes) + i for i in range(len(MESHES))])],
        nodes=nodes + [dict(name=k, mesh=i, skin=0) for i, (k, _, _) in enumerate(MESHES)],
        meshes=meshes_json, skins=[dict(name='spiderGwen', joints=[node_index[n] for n in order], inverseBindMatrices=a_ibm, skeleton=roots[0])],
        materials=[
            dict(name='body', pbrMetallicRoughness=dict(baseColorTexture=dict(index=0), metallicFactor=0.0, roughnessFactor=0.65), doubleSided=True),
            dict(name='hoodie', pbrMetallicRoughness=dict(baseColorTexture=dict(index=1), metallicFactor=0.0, roughnessFactor=0.75), doubleSided=True)],
        textures=[dict(source=0, sampler=0), dict(source=1, sampler=0)],
        samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)],
        images=[dict(bufferView=images[0], mimeType='image/jpeg', name='bodyColor'), dict(bufferView=images[1], mimeType='image/jpeg', name='hoodieColor')],
        accessors=accs, bufferViews=views, buffers=[dict(byteLength=len(buf))])
    # rig description for runtime posing (read by three.js as node.userData)
    gltf['nodes'][roots[0]]['extras'] = dict(gwen=dict(bones=bones_extra, scale=float(s), height=TARGET_HEIGHT, pelvis=names[0] and 'spiderGwen_C_pelvis_bindJNT'))
    jb = json.dumps(gltf, separators=(',', ':')).encode()
    jb += b' ' * ((-len(jb)) % 4)
    while len(buf) % 4: buf.append(0)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 12 + 8 + len(jb) + 8 + len(buf)))
        f.write(struct.pack('<I4s', len(jb), b'JSON')); f.write(jb)
        f.write(struct.pack('<I4s', len(buf), b'BIN\x00')); f.write(bytes(buf))
    if verbose:
        print(f'joints {len(order)}  wrote {out_path}  {os.path.getsize(out_path)/1e6:.2f} MB')
    return dict(order=order, parents=parents, wr=wr, ibm=ibm, built=built, scale=s, y0=y0, W=body_W_joint, MESHES=MESHES, tree=tree)


if __name__ == '__main__':
    convert(*sys.argv[1:4])
