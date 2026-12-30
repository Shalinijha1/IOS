# A very small GLB writer: meshes with materials, a skeleton, and animations.
import json, struct
import numpy as np

class Glb:
    def __init__(self):
        self.j = {'asset': {'version': '2.0', 'generator': 'Salt Gate tools'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [],
                  'accessors': [], 'bufferViews': [], 'materials': [], 'skins': [], 'animations': []}
        self.b = bytearray()

    def acc(self, a, target=None, kind=None, norm=False):
        a = np.ascontiguousarray(a)
        ct = {'float32': 5126, 'uint32': 5125, 'uint16': 5123, 'uint8': 5121, 'int16': 5122, 'int8': 5120}[a.dtype.name]
        n = 1 if a.ndim == 1 else a.shape[1]
        t = kind or {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4'}[n]
        while len(self.b) % 4: self.b.append(0)
        v = {'buffer': 0, 'byteOffset': len(self.b), 'byteLength': a.nbytes}
        if target: v['target'] = target
        self.j['bufferViews'].append(v)
        self.b += a.tobytes()
        o = {'bufferView': len(self.j['bufferViews']) - 1, 'componentType': ct, 'count': len(a), 'type': t}
        if norm: o['normalized'] = True
        if t in ('VEC3', 'SCALAR') and a.dtype == np.float32: o['min'] = np.atleast_1d(a.min(0)).tolist(); o['max'] = np.atleast_1d(a.max(0)).tolist()
        self.j['accessors'].append(o)
        return len(self.j['accessors']) - 1

    def mesh(self, name, prims):
        ps = []
        for p in prims:
            at = {k: self.acc(v, 34962, norm=(k.startswith('COLOR') or (k.startswith('WEIGHTS') and v.dtype == np.uint8))) for k, v in p['attr'].items()}
            idx = p['idx'].astype(np.uint16 if p['idx'].max() < 65535 else np.uint32).ravel()
            q = {'attributes': at, 'indices': self.acc(idx, 34963)}
            if p.get('mat') is not None: q['material'] = p['mat']
            ps.append(q)
        self.j['meshes'].append({'name': name, 'primitives': ps})
        return len(self.j['meshes']) - 1

    def node(self, root=False, **k):
        self.j['nodes'].append(k)
        i = len(self.j['nodes']) - 1
        if root: self.j['scenes'][0]['nodes'].append(i)
        return i

    def save(self, path):
        for k in [k for k, v in self.j.items() if v == []]: del self.j[k]
        while len(self.b) % 4: self.b.append(0)
        self.j['buffers'] = [{'byteLength': len(self.b)}]
        s = json.dumps(self.j, separators=(',', ':')).encode()
        s += b' ' * (-len(s) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(self.b)))
            f.write(struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(self.b), 0x004E4942) + bytes(self.b))
