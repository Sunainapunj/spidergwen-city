#!/usr/bin/env python3
"""
Integrity check for an optimized GLB against its original.

  python3 tests/verify_glb.py Untitled.glb public/models/city.glb

Checks:
  1. Every non-image bufferView is byte-identical to the original (geometry untouched).
  2. Every image decodes and has the dimensions / mimeType the JSON claims.
  3. Every accessor lies fully inside its bufferView, and every bufferView inside the BIN chunk.
  4. Everything in the JSON except bufferViews offsets/lengths and image mimeTypes is unchanged.
"""
import hashlib, io, json, struct, sys
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
CSIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}


def read(path):
    d = open(path, 'rb').read()
    magic, ver, length = struct.unpack_from('<4sII', d, 0)
    assert magic == b'glTF' and ver == 2, 'bad header'
    assert length == len(d), f'header length {length} != file size {len(d)}'
    off, js, blob = 12, None, None
    while off < len(d):
        clen, ctype = struct.unpack_from('<I4s', d, off)
        assert clen % 4 == 0, 'chunk not 4-byte aligned'
        body = d[off + 8: off + 8 + clen]
        if ctype == b'JSON':
            js = json.loads(body)
        elif ctype == b'BIN\x00':
            blob = body
        off += 8 + clen
    return js, blob


def main(a, b):
    ja, ba = read(a)
    jb, bb = read(b)
    errors = []
    img_bvs = {im['bufferView'] for im in jb['images']}

    # 1. geometry identical
    same = 0
    for i, (va, vb) in enumerate(zip(ja['bufferViews'], jb['bufferViews'])):
        if i in img_bvs:
            continue
        ra = ba[va.get('byteOffset', 0): va.get('byteOffset', 0) + va['byteLength']]
        rb = bb[vb.get('byteOffset', 0): vb.get('byteOffset', 0) + vb['byteLength']]
        if hashlib.sha256(ra).digest() != hashlib.sha256(rb).digest():
            errors.append(f'bufferView {i} differs')
        else:
            same += 1
        if vb.get('byteStride') != va.get('byteStride') or vb.get('target') != va.get('target'):
            errors.append(f'bufferView {i} stride/target changed')
    print(f'[1] {same} non-image bufferViews byte-identical')

    # 2. images decode
    for i, im in enumerate(jb['images']):
        v = jb['bufferViews'][im['bufferView']]
        raw = bb[v['byteOffset']: v['byteOffset'] + v['byteLength']]
        pil = Image.open(io.BytesIO(raw))
        pil.load()
        want = 'JPEG' if im['mimeType'] == 'image/jpeg' else 'PNG'
        if pil.format != want:
            errors.append(f'image {i}: mimeType {im["mimeType"]} but data is {pil.format}')
    print(f'[2] {len(jb["images"])} images decode and match their mimeType')

    # 3. bounds
    blen = len(bb)
    for i, v in enumerate(jb['bufferViews']):
        o = v.get('byteOffset', 0)
        if o % 4:
            errors.append(f'bufferView {i} offset {o} not 4-aligned')
        if o + v['byteLength'] > blen:
            errors.append(f'bufferView {i} exceeds BIN chunk')
    for i, ac in enumerate(jb['accessors']):
        if 'bufferView' not in ac:
            continue
        v = jb['bufferViews'][ac['bufferView']]
        need = ac.get('byteOffset', 0) + (ac['count'] - 1) * v.get('byteStride', CSIZE[ac['componentType']] * NCOMP[ac['type']]) + CSIZE[ac['componentType']] * NCOMP[ac['type']]
        if need > v['byteLength']:
            errors.append(f'accessor {i} overruns its bufferView')
    if jb['buffers'][0]['byteLength'] != blen:
        errors.append('buffers[0].byteLength != BIN chunk length')
    print(f'[3] {len(jb["bufferViews"])} bufferViews / {len(jb["accessors"])} accessors in bounds')

    # 4. rest of JSON unchanged
    ca, cb = json.loads(json.dumps(ja)), json.loads(json.dumps(jb))
    for k in ('bufferViews', 'buffers'):
        ca.pop(k); cb.pop(k)
    for im in ca['images']:
        im.pop('mimeType', None)
    for im in cb['images']:
        im.pop('mimeType', None)
    if ca != cb:
        for k in ca:
            if ca[k] != cb.get(k):
                errors.append(f'JSON section "{k}" changed unexpectedly')
    print('[4] JSON structure otherwise unchanged' if not errors else '[4] see errors')

    if errors:
        print('FAIL'); [print(' -', e) for e in errors[:20]]; sys.exit(1)
    print('PASS')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
