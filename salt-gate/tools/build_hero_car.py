"""Makes the light game version of the "Car Concept" model (CC BY 4.0, see CREDITS.md).
     python build_hero_car.py <folder with CarConcept.gltf> <output.glb>
Changes: logos, plates and wipers left out, colours replaced, far fewer triangles, all parts joined
into: body, glass, door_l, door_r and wheel. Each vertex keeps the number of its material (slot)."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb
from build_people_util import smooth_by, decimate
src, out = sys.argv[1:3]
g = json.load(open(src + '/CarConcept.gltf')); buf = open(src + '/' + g['buffers'][0]['uri'], 'rb').read()
def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = {5123: np.uint16, 5125: np.uint32, 5126: np.float32, 5121: np.uint8}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
    o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride')
    if st and st != n * t().itemsize: return np.stack([np.frombuffer(buf, t, n, o + k * st) for k in range(a['count'])])
    return np.frombuffer(buf, t, a['count'] * n, o).reshape(-1, n)
# slots: 0 paint 1 second paint 2 black trim 3 chrome 4 interior 5 seats 6 headlight 7 tail light 8 signal 9 dash 10 rubber 11 rim 12 brake 13 mirror 14 glass
SLOT = {0: 2, 1: 14, 2: 2, 3: 4, 4: 4, 5: 3, 6: 5, 7: 4, 8: 9, 9: None, 10: 1, 11: 0, 12: 8, 13: 7, 14: 6, 15: 13, 16: 12, 17: 3, 18: 10, 19: 10, 20: 11, 21: 2, 28: 4}
RATIO = {'glass': .35, 'paint': .30, 'in': .16, 'wheel': .22}
SKIP = ('Wipers', 'License', 'Emblem', 'Engine', 'HoodInterior', 'HoodUnder')
bags = {}; info = {}
def walk(i, M, door, wheel):
    n = g['nodes'][i]; name = n.get('name') or ''
    T = np.array(n['matrix'], float).reshape(4, 4).T if 'matrix' in n else np.eye(4)
    if 'translation' in n: T[:3, 3] = n['translation']
    M = M @ T
    if name.startswith('BodyDoorR'): door = 'door_r'
    if name.startswith('BodyDoorL'): door = 'door_l'
    if name.startswith('Wheel') and len(name) in (10, 11): wheel = name; info.setdefault('hubs', {})[name] = M[:3, 3].tolist(); M = np.eye(4)
    if 'mesh' in n and not any(s in name for s in SKIP) and (not wheel or wheel == 'WheelFrontL'):
        for p in g['meshes'][n['mesh']]['primitives']:
            s = SLOT.get(p['material']); 
            if s is None: continue
            P = acc(p['attributes']['POSITION']) @ M[:3, :3].T + M[:3, 3]; I = acc(p['indices']).reshape(-1, 3).astype(int)
            part = 'wheel' if wheel and 'BrakePad' not in name else door or ('glass' if s == 14 else 'body')
            if door and s == 14: part = door
            inside = name.startswith('Interior') or 'Underside' in name or name == 'Axles'
            bags.setdefault(part, []).append((P, I, s, RATIO['wheel'] if wheel else RATIO['glass'] if s == 14 else RATIO['in'] if inside else RATIO['paint'], name))
    for c in n.get('children', []): walk(c, M, door, wheel)
print('root', g['scenes'][0]['nodes'])
for r in g['scenes'][0]['nodes']: walk(r, np.eye(4), None, None)
G = Glb()
allp = np.concatenate([p for b in ('body',) for p, *_ in bags[b]]); lo, hi = allp.min(0), allp.max(0); print('size', lo, hi)
w = np.concatenate([p for p, i, s, r, n in bags['wheel'] if s == 10]); wc = (w.min(0) + w.max(0)) / 2; info['wheel'] = wc.tolist(); info['radius'] = float(np.ptp(w[:, 1]) / 2); info['width'] = float(np.ptp(w[:, 0])); info['lo'] = lo.tolist(); info['hi'] = hi.tolist()
for part, lst in bags.items():
    for lod, k in ((0, 1), (1, .22)):
        if lod and part == 'glass': k = .5
        A = dict(P=[], N=[], S=[], I=[]); o = 0
        for P, I, s, r, name in lst:
            if lod and (s in (5, 9, 3) and part != 'wheel'): continue
            q, nn, t = decimate(P, I, min(1, max(r * k, 24 / len(I))))
            A['P'].append(q); A['N'].append(nn); A['S'].append(np.full(len(q), s, np.float32)); A['I'].append(t + o); o += len(q)
        P = np.concatenate(A['P']); piv = [0, 0, 0]
        if part == 'wheel': P = P - wc
        if part.startswith('door'):
            m = np.concatenate([p for p, i, s, r, n in lst if s in (0, 1)]); piv = [float(m[:, 0].mean()), float(m[:, 1].mean()), float(m[:, 2].max())]; P = P - piv; info[part] = piv
        I = np.concatenate(A['I'])
        G.node(root=True, name=f'{part}_L{lod}', mesh=G.mesh(f'{part}_L{lod}', [dict(attr={'POSITION': P.astype(np.float32), 'NORMAL': np.concatenate(A['N']).astype(np.float32), '_SLOT': np.concatenate(A['S'])}, idx=I)]))
        print(part, lod, len(I), 'triangles')
G.j['asset']['extras'] = info
G.save(out); json.dump(info, open(out.replace('.glb', '.json'), 'w')); print(info, os.path.getsize(out) // 1024, 'kB')
