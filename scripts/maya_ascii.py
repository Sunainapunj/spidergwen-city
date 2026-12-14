"""
Minimal Maya ASCII (.ma) reader: just enough to extract polygon meshes, joint bind matrices and skin weights.
No Maya / Blender / third-party packages. Pure Python + numpy.
"""
import re
import numpy as np

NODE_RE = re.compile(r'^createNode (\w+)(.*)$', re.M)


class MayaFile:
    def __init__(self, path):
        self.text = open(path, encoding='cp1252', errors='replace').read()
        self.nodes = {}   # name -> dict(type, parent, start, end)
        starts = [(m.start(), m) for m in NODE_RE.finditer(self.text)]
        for i, (pos, m) in enumerate(starts):
            end = starts[i + 1][0] if i + 1 < len(starts) else len(self.text)
            rest = m.group(2)
            n = re.search(r'-n "([^"]+)"', rest)
            p = re.search(r'-p "([^"]+)"', rest)
            if n:
                self.nodes[n.group(1)] = dict(type=m.group(1), parent=p.group(1) if p else None, start=pos, end=end)

    def block(self, name):
        n = self.nodes[name]
        return self.text[n['start']:n['end']]

    # ---------------------------------------------------------------- meshes
    def mesh(self, name):
        """Bind-pose polygon mesh from a mesh node: positions (N,3), faces (list of vertex-index lists),
        per-face-vertex uv indices, and the UV table. Tweak offsets (.pt) are applied."""
        b = self.block(name)
        V = {}
        for m in re.finditer(r'setAttr[^"\n]*"\.vt\[(\d+):(\d+)\]"\s+([^;]*);', b):
            a, z = int(m.group(1)), int(m.group(2))
            f = np.array(m.group(3).split(), dtype=np.float64).reshape(-1, 3)
            assert len(f) == z - a + 1, (name, a, z, len(f))
            V[a] = f
        nv = max(a + len(f) for a, f in V.items())
        pos = np.zeros((nv, 3))
        for a, f in V.items():
            pos[a:a + len(f)] = f
        # tweak offsets
        for m in re.finditer(r'setAttr "\.pt\[(\d+)\]" -type "float3" ([^;]*);', b):
            pos[int(m.group(1))] += np.array(m.group(2).split(), dtype=np.float64)
        for m in re.finditer(r'setAttr (?:-s \d+ )?"\.pt\[(\d+):(\d+)\]" -type "float3" ([^;]*);', b):
            a, z = int(m.group(1)), int(m.group(2))
            pos[a:z + 1] += np.array(m.group(3).split(), dtype=np.float64).reshape(-1, 3)

        E = []
        for m in re.finditer(r'setAttr[^"\n]*"\.ed\[(\d+):(\d+)\]"\s+([^;]*);', b):
            E.append((int(m.group(1)), np.array(m.group(3).split(), dtype=np.int64).reshape(-1, 3)))
        E.sort(key=lambda t: t[0])
        edges = np.concatenate([e for _, e in E]) if E else np.zeros((0, 3), dtype=np.int64)

        UV = {}
        for m in re.finditer(r'setAttr "\.uvst\[0\]\.uvsp\[(\d+):(\d+)\]"(?: -type "float2")?\s+([^;]*);', b):
            a, z = int(m.group(1)), int(m.group(2))
            UV[a] = np.array(m.group(3).split(), dtype=np.float64).reshape(-1, 2)
        nuv = max(a + len(f) for a, f in UV.items()) if UV else 0
        uvs = np.zeros((nuv, 2))
        for a, f in UV.items():
            uvs[a:a + len(f)] = f

        faces, fuv = [], []
        for m in re.finditer(r'setAttr[^"\n]*"\.fc\[\d+:\d+\]"(?:\s+-type\s+"polyFaces")?\s+([^;]*);', b, re.S):
            tok = m.group(1).split()
            i = 0
            while i < len(tok):
                if tok[i] == 'f':
                    n = int(tok[i + 1]); es = [int(t) for t in tok[i + 2:i + 2 + n]]; i += 2 + n
                    vs = []
                    for e in es:
                        vs.append(int(edges[e][0]) if e >= 0 else int(edges[-e - 1][1]))
                    faces.append(vs); fuv.append(None)
                elif tok[i] == 'mu':
                    n = int(tok[i + 2]); fuv[-1] = [int(t) for t in tok[i + 3:i + 3 + n]]; i += 3 + n
                else:  # 'h' holes / 'mc' colour sets are not expected; skip safely
                    if tok[i] == 'mc':
                        n = int(tok[i + 2]); i += 3 + n
                    else:
                        i += 1
        return dict(pos=pos, faces=faces, face_uv=fuv, uvs=uvs)

    # ---------------------------------------------------------------- skin
    def skin_influences(self, sc):
        """{slot: joint name} for a skinCluster."""
        out = {}
        for m in re.finditer(r'connectAttr "([^"]+)\.wm" "%s\.ma\[(\d+)\]";' % re.escape(sc), self.text):
            out[int(m.group(2))] = m.group(1)
        return out

    def skin_bind_matrices(self, sc):
        """bindPreMatrix per slot (Maya row-vector convention, 4x4)."""
        b = self.block(sc)
        out = {}
        for m in re.finditer(r'setAttr "\.pm\[(\d+)\]" -type "matrix"\s+([^;]*);', b):
            out[int(m.group(1))] = np.array(m.group(2).split(), dtype=np.float64).reshape(4, 4)
        return out

    def skin_geom_matrix(self, sc):
        b = self.block(sc)
        m = re.search(r'setAttr "\.gm" -type "matrix"\s+([^;]*);', b)
        return np.array(m.group(1).split(), dtype=np.float64).reshape(4, 4) if m else np.eye(4)

    def skin_weights(self, sc, nverts):
        """Dense (nverts, maxslot+1) weights from the sparse .wl[v].w[...] lists."""
        b = self.block(sc)
        rows = {}
        for m in re.finditer(r'setAttr (?:-s \d+ )?"\.wl\[(\d+)\]\.w\[([\d:]+)\]"\s+([^;]*);', b):
            v = int(m.group(1))
            r = m.group(2)
            vals = [float(t) for t in m.group(3).split()]
            if ':' in r:
                a, z = map(int, r.split(':')); slots = list(range(a, z + 1))
            else:
                slots = [int(r)]
            assert len(slots) == len(vals), (sc, v, r, len(vals))
            rows.setdefault(v, {}).update(dict(zip(slots, vals)))
        ns = 1 + max(s for r in rows.values() for s in r)
        W = np.zeros((nverts, ns))
        for v, r in rows.items():
            for s, w in r.items():
                W[v, s] = w
        return W

    # ---------------------------------------------------------------- transforms
    def attr(self, name, short, default=None):
        b = self.block(name)
        m = re.search(r'setAttr (?:-\w+ )*"\.%s" (?:-type "\w+" )?([^;]*);' % re.escape(short), b)
        if not m:
            return default
        return [float(t) for t in m.group(1).split() if re.match(r'^-?[\d.e+-]+$', t)]
