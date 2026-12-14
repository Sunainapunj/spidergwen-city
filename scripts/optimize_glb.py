#!/usr/bin/env python3
"""
Texture-only GLB optimizer (no Blender needed).

  python3 scripts/optimize_glb.py Untitled.glb public/models/city.glb [--max 1024] [--quality 88]

What it does
  * Downscales every embedded texture so its longest side <= --max (default 1024).
  * Re-encodes opaque images as JPEG, keeps PNG only if the image really uses alpha.
  * Copies every NON-image bufferView byte-for-byte (geometry is NOT modified).
  * Rewrites bufferView offsets, image mimeTypes and the buffer length.

Requires: Pillow  (pip install pillow)
"""
import argparse, io, json, struct
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def read_glb(path):
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, _length = struct.unpack_from('<4sII', data, 0)
    assert magic == b'glTF' and version == 2, 'not a glTF 2.0 binary'
    off = 12
    js = None
    blob = None
    while off < len(data):
        clen, ctype = struct.unpack_from('<I4s', data, off)
        body = data[off + 8: off + 8 + clen]
        if ctype == b'JSON':
            js = json.loads(body)
        elif ctype == b'BIN\x00':
            blob = body
        off += 8 + clen
    return js, blob


def pad4(b, fill=b'\x00'):
    return b + fill * ((-len(b)) % 4)


def encode_image(raw, max_side, quality):
    img = Image.open(io.BytesIO(raw))
    img.load()
    w, h = img.size
    if max(w, h) > max_side:
        s = max_side / max(w, h)
        img = img.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS)
    has_alpha = 'A' in img.getbands() and img.getchannel('A').getextrema()[0] < 255
    out = io.BytesIO()
    if has_alpha:
        img.convert('RGBA').save(out, 'PNG', optimize=True)
        mime = 'image/png'
    else:
        if img.mode not in ('RGB', 'L'):
            img = img.convert('RGB')
        img.save(out, 'JPEG', quality=quality, optimize=True)
        mime = 'image/jpeg'
    return out.getvalue(), mime, img.size


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src')
    ap.add_argument('dst')
    ap.add_argument('--max', type=int, default=1024)
    ap.add_argument('--quality', type=int, default=88)
    a = ap.parse_args()

    js, blob = read_glb(a.src)
    bvs = js['bufferViews']
    image_bv = {im['bufferView']: i for i, im in enumerate(js.get('images', [])) if 'bufferView' in im}

    new_blob = bytearray()
    for bi, bv in enumerate(bvs):
        start = bv.get('byteOffset', 0)
        raw = blob[start:start + bv['byteLength']]
        if bi in image_bv:
            ii = image_bv[bi]
            raw, mime, size = encode_image(raw, a.max, a.quality)
            js['images'][ii]['mimeType'] = mime
            name = js['images'][ii].get('name', '')[:40]
            print(f"image {ii:2d} {name:40} -> {size[0]}x{size[1]} {mime} {len(raw) / 1024:.0f} KB")
        while len(new_blob) % 4:
            new_blob.append(0)
        bv['byteOffset'] = len(new_blob)
        bv['byteLength'] = len(raw)
        new_blob += raw
    while len(new_blob) % 4:
        new_blob.append(0)
    js['buffers'][0]['byteLength'] = len(new_blob)
    js['buffers'][0].pop('uri', None)

    jb = pad4(json.dumps(js, separators=(',', ':')).encode('utf-8'), b' ')
    total = 12 + 8 + len(jb) + 8 + len(new_blob)
    with open(a.dst, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total))
        f.write(struct.pack('<I4s', len(jb), b'JSON'))
        f.write(jb)
        f.write(struct.pack('<I4s', len(new_blob), b'BIN\x00'))
        f.write(bytes(new_blob))
    print(f"wrote {a.dst}: {total / 1e6:.1f} MB")


if __name__ == '__main__':
    main()
