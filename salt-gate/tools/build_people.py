"""Makes the people of Salt Gate. Run with a Python that has Blender's bpy:
     python build_people.py <mpfb checkout> <cmu-mocap checkout> <output folder>
Bodies: MakeHuman base mesh and shape targets (CC0). Clothes and hair are cut and shaped here
from that mesh. Movement: CMU motion capture (free for all uses), fitted to the same skeleton."""
import gzip, json, os, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from glb import Glb
MP, CMU, OUT = sys.argv[1:4]
D = MP + '/src/mpfb/data/'
OUT = os.path.join(OUT, ''); os.makedirs(OUT, exist_ok=True)

# ---------- the base mesh ----------
V, VT, F, FT, G = [], [], [], [], []
g = ''
for line in open(D + '3dobjs/base.obj'):
    p = line.split()
    if not p: continue
    if p[0] == 'v': V.append([float(x) for x in p[1:4]])
    elif p[0] == 'vt': VT.append([float(x) for x in p[1:3]])
    elif p[0] == 'g': g = p[1]
    elif p[0] == 'f':
        q = [x.split('/') for x in p[1:]]
        if len(q) == 3: q.append(q[2])
        F.append([int(x[0]) - 1 for x in q]); FT.append([int(x[1]) - 1 if len(x) > 1 and x[1] else 0 for x in q]); G.append(g)
V = np.array(V); VT = np.array(VT); F = np.array(F); FT = np.array(FT); G = np.array(G)
GV = {n: np.unique(F[G == n]) for n in np.unique(G)}

def target(name):
    o = np.zeros_like(V)
    with gzip.open(D + 'targets/' + name + '.target.gz', 'rt') as f:
        for l in f:
            p = l.split()
            if len(p) == 4 and p[0] != '#': o[int(p[0])] = [float(x) for x in p[1:]]
    return o

rig = json.load(open(D + 'rigs/standard/rig.cmu_mb.json')); rig = rig.get('bones', rig)
wts = json.load(open(D + 'rigs/standard/weights.cmu_mb.json'))['weights']
ORDER = []
def walk(n):
    ORDER.append(n)
    for k, v in rig.items():
        if v['parent'] == n: walk(k)
walk('Hips')
PAR = [ORDER.index(rig[n]['parent']) if rig[n]['parent'] else -1 for n in ORDER]
B = {n: i for i, n in enumerate(ORDER)}
W = np.zeros((len(V), len(ORDER)))
for n, l in wts.items():
    if n in B:
        for i, w in l: W[i, B[n]] = w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)

def spot(e, P):
    s = e['strategy']
    if s == 'CUBE': return P[GV[e['cube_name']]].mean(0)
    if s == 'MEAN': return P[e['vertex_indices']].mean(0)
    if s == 'VERTEX': return P[e['vertex_index']]
    raise ValueError(s)

def smooth_normals(P, tri):
    n = np.zeros_like(P); f = np.cross(P[tri[:, 1]] - P[tri[:, 0]], P[tri[:, 2]] - P[tri[:, 0]])
    for k in range(3): np.add.at(n, tri[:, k], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def tris(q): 
    t = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); return t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
def relax(P, q, keep, n, k=.5):
    e = np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]]); e = e[e[:, 0] != e[:, 1]]; e = np.concatenate([e, e[:, ::-1]])
    P = P.copy(); c = np.bincount(e[:, 0], minlength=len(P)).astype(float); m = (c > 0) & ~keep
    for _ in range(n):
        s = np.zeros_like(P); np.add.at(s, e[:, 0], P[e[:, 1]]); P[m] += k * (s[m] / c[m, None] - P[m])
    return P

# ---------- bodies ----------
def body(gender, race, muscle='average', weight='average', extra=()):
    P = V.copy()
    for r, w in race.items(): P += w * target(f'macrodetails/{r}-{gender}-young')
    for (m, wt, k) in ([(muscle, weight, 1.0)]): P += k * target(f'macrodetails/universal-{gender}-young-{m}muscle-{wt}weight')
    for n, k in extra: P += k * target(n)
    P *= .1
    feet = P[np.unique(F[G == 'body'])][:, 1].min()
    P[:, 1] -= feet
    return P
BODIES = {
    'm1': ('male', {'caucasian': .7, 'african': .3}, 'average', 'average'),
    'm2': ('male', {'african': 1}, 'max', 'average'),
    'm3': ('male', {'asian': .8, 'caucasian': .2}, 'average', 'max'),
    'f1': ('female', {'caucasian': .7, 'asian': .3}, 'average', 'average'),
    'f2': ('female', {'african': .9, 'caucasian': .1}, 'average', 'average'),
    'f3': ('female', {'asian': .6, 'african': .4}, 'average', 'max'),
}
LIPS = None
def step(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def build(name, spec, lod):
    P = body(*spec)
    J = np.array([spot(rig[n]['head'], P) for n in ORDER]); T = np.array([spot(rig[n]['tail'], P) for n in ORDER])
    female = spec[0] == 'female'
    parts = {}
    bodyq = np.where(G == 'body')[0]; tights = np.where(G == 'helper-tights')[0]
    N = smooth_normals(P, tris(F[bodyq])); NT = smooth_normals(P, tris(F[tights])); N[NT.any(1)] = NT[NT.any(1)]
    arm = W[:, [B[s + n] for s in ('Left', 'Right') for n in ('Arm', 'ForeArm', 'Hand')] + [B[s + n] for s in ('Left', 'Right') for n in ('FingerBase', 'HandFinger1')] + [B['LThumb'], B['RThumb']]].sum(1)
    sh, el, wr = J[B['LeftArm']], J[B['LeftForeArm']], J[B['LeftHand']]
    A = P * [1, 1, 1]; A[:, 0] = np.abs(A[:, 0])
    ax = (wr - sh); L = np.linalg.norm(ax); along = (A - sh) @ ax / L / L
    legs = J[B['LeftUpLeg']][1]; knee = J[B['LeftLeg']][1]; ank = J[B['LeftFoot']][1]; neck = J[B['Neck']]; head = J[B['Head']]
    waist = J[B['LowerBack']][1]
    fc = lambda f, x: x[F[f]].mean(1)
    isarm = lambda f: fc(f, arm) > .5
    neckd = np.linalg.norm((P - (neck + [0, .012, .018])) * [1, 1.0, 1], axis=1)

    def add(part, faces, Pn, cut=None):
        # cut: metres to the edge of the garment. The shader cuts there, so that edges are smooth.
        parts[part] = dict(q=F[faces], t=FT[faces], P=Pn, cut=np.ones(len(P)) if cut is None else cut)
    # Shirts: cut from the tight suit around the body, then loosened. Same for trousers.
    cy, ay, al = fc(tights, P[:, 1]), isarm(tights), fc(tights, along)
    def cloth(sel, out, rounds, hang=None):
        f = tights[sel]; Q = P + N * out[:, None]
        used = np.zeros(len(P), bool); used[np.unique(F[f])] = True
        Q = relax(Q, F[f], ~used, rounds, .5); 
        # never closer to the skin than 5 mm
        d = ((Q - P) * N).sum(1); Q += N * np.maximum(.006 - d, 0)[:, None]
        return f, Q
    rn = .098 if female else .084; hem = legs + (.015 if female else .0)
    trunk = ~ay & (cy > hem - .06) & (fc(tights, neckd) > rn - .03) & (cy < neck[1] + .09)
    loose = .006 + .016 * step(waist + .22, waist - .1, P[:, 1]) * (1 - arm)
    for nm, cut, more in (('shirt_tee', .36, .001), ('shirt_long', .985, .000), ('jacket', .985, .011)):
        f, Q = cloth(trunk | (ay & (al < cut + .1) & (al > -1)), loose + more + arm * step(.05, .35, along) * (.010 if cut < .5 else .004), 5)
        edge = np.minimum(P[:, 1] - hem, neckd - rn); edge = np.where(arm > .5, (cut - along) * L, np.minimum(edge, 1)); edge = np.where((arm > .5), np.minimum(edge, neckd - rn), edge)
        add(nm, f, Q, edge)
    pants = ~ay & (cy < waist + .035)
    flare = .008 + .016 * step(knee + .1, ank, P[:, 1])
    f, Q = cloth(pants & (cy > ank - .03), flare, 4); add('pants', f, Q, P[:, 1] - ank + .005)
    f, Q = cloth(pants & (cy > knee - .01), .008 + .020 * step(legs, knee, P[:, 1]), 4); add('shorts', f, Q, P[:, 1] - knee - .04)
    # Shoes: the smooth foot of the suit, a flat sole.
    f, Q = cloth(~ay & (cy < ank + .035), .008 + 0 * arm, 2)
    Q[:, 1] = np.maximum(np.where(Q[:, 1] < .028, -.004, Q[:, 1]), -.004); add('shoes', f, Q)
    if female:
        s = np.where(G == 'helper-skirt')[0]; ks = fc(s, P[:, 1]); s = s[ks > knee - .02]; add('skirt', s, P + smooth_normals(P, tris(F[s])) * .004)
    # Skin, in pieces, so that what is under clothes can be left out.
    by, ba, bl = fc(bodyq, P[:, 1]), isarm(bodyq), fc(bodyq, along)
    hd = fc(bodyq, neckd)
    face = ~ba & (by > neck[1] - .07) & (hd < .20)
    face |= ~ba & (by > neck[1] + .05)
    add('skin_head', bodyq[face], P); add('skin_hands', bodyq[ba & (bl > .93)], P)
    add('skin_arms', bodyq[ba & (bl <= .93) & (bl > .16)], P); add('skin_legs', bodyq[~ba & (by < knee + .12) & (by > ank)], P)
    add('eyes', np.where((G == 'helper-l-eye') | (G == 'helper-r-eye'))[0], P)
    add('lashes', np.where(np.char.startswith(G, 'helper-l-eyelashes') | np.char.startswith(G, 'helper-r-eyelashes'))[0], P)
    # Hair: grown out of the scalp.
    eye = P[np.unique(F[G == 'helper-l-eye'])].mean(0); top = P[np.unique(F[bodyq])][:, 1].max()
    c = np.array([0, eye[1] + .028, eye[2] - .085]); d = P - c; r = np.linalg.norm(d, axis=1); az = np.arctan2(np.abs(d[:, 0]), d[:, 2]); elv = np.arcsin(np.clip(d[:, 1] / np.maximum(r, 1e-6), -1, 1))
    line = np.interp(az, [0, .55, .95, 1.35, 1.75, 2.1, 3.15], [.50, .46, .22, .02, -.12, -.52, -.80])
    grow = step(0, .28, elv - line) * (W[:, B['Head']] + W[:, B['Neck1']] > .5)
    scalp = np.where((G == 'body') & (fc(np.arange(len(F)), (elv - line > -.12).astype(float)) > .99) & (fc(np.arange(len(F)), P[:, 1]) > neck[1] + .0))[0]
    rng = np.random.default_rng(3); wave = np.sin(P[:, 0] * 95 + P[:, 2] * 30) * np.sin(P[:, 2] * 80) 
    for nm, th, frizz in (('hair_short', .013, .002), ('hair_full', .030, .006)):
        Q = P + (d / np.maximum(r, 1e-6)[:, None]) * (grow * (th + frizz * wave) + .0015)[:, None]
        add(nm, scalp, relax(Q, F[scalp], ~(grow > .3), 3), (elv - line) * .1)
    if female:
        # Long hair: the scalp shell, with everything at the back let down to the shoulders.
        Q = P + (d / np.maximum(r, 1e-6)[:, None]) * (grow * .022 + .0015)[:, None]
        back = step(1.5, 2.2, az) * step(.35, -.35, elv)
        Q[:, 1] -= back * .17; Q[:, 2] -= back * .012; Q[:, 0] *= 1 + back * .18
        add('hair_long', scalp, relax(Q, F[scalp], ~(grow > .3), 2), (elv - line) * .1)
    # A cap: the top of the scalp and a peak.
    capf = scalp[fc(scalp, elv) > .2]; Q = P + (d / np.maximum(r, 1e-6)[:, None]) * .016
    add('cap', capf, relax(Q, F[capf], np.ones(len(P), bool) * False, 3), (elv - .34) * .1)

    # Colour marks baked on the skin: r = lips, g = brows and lashes, b = blood under the skin.
    brow = np.linalg.norm(target('eyebrows/eyebrows-trans-up'), axis=1) if os.path.exists(D + 'targets/eyebrows/eyebrows-trans-up.target.gz') else np.zeros(len(P))
    return P, J, T, parts, brow, N

def ico_cap(P, parts): pass

def finish(name, spec):
    P, J, T, parts, brow, N = build(name, spec, 0)
    out = {}
    for pn, p in parts.items():
        q, t = p['q'], p['t']; tri = tris(q); nn = smooth_normals(p['P'], tri)
        key = np.stack([q.ravel(), t.ravel()], 1); u, inv = np.unique(key, axis=0, return_inverse=True); qi = inv.reshape(-1, 4)
        tr = tris(qi); vi = u[:, 0]
        w = W[vi]; o = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, o, 1); ww /= np.maximum(ww.sum(1, keepdims=True), 1e-9)
        o[ww < 1e-4] = 0
        out[pn] = dict(P=p['P'][vi], N=nn[vi], UV=VT[u[:, 1]], J=o, W=ww, I=tr, src=vi, cut=p['cut'][vi])
    return J, T, out, brow, P

def simplify(m, ratio):
    import bpy
    me = bpy.data.meshes.new('m'); pos, inv = np.unique(np.round(m['P'], 6), axis=0, return_inverse=True); inv = inv.ravel()
    tri = inv[m['I']]; ok = (tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])
    me.from_pydata(pos.tolist(), [], tri[ok].tolist()); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob)
    mod = ob.modifiers.new('d', 'DECIMATE'); mod.ratio = ratio
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles()
    nv = np.array([v.co[:] for v in ev.vertices], float).reshape(-1, 3); nt = np.array([t.vertices[:] for t in ev.loop_triangles]).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    near = np.array([np.argmin(((m['P'] - v) ** 2).sum(1)) for v in nv])
    nn = smooth_normals(nv, nt)
    return dict(P=nv, N=nn, UV=m['UV'][near], J=m['J'][near], W=m['W'][near], I=nt, src=m['src'][near], cut=m['cut'][near])

# ---------- movement ----------
def rot(axis, a):
    c, s = np.cos(a), np.sin(a); o, z = np.ones_like(a), np.zeros_like(a)
    M = {'X': [o, z, z, z, c, -s, z, s, c], 'Y': [c, z, s, z, o, z, -s, z, c], 'Z': [c, -s, z, s, c, z, z, z, o]}[axis]
    return np.stack(M, -1).reshape(a.shape + (3, 3))
def load_bvh(f):
    s = subprocess.check_output(['git', '-C', CMU, 'show', f'HEAD:data/{int(f.split("_")[0]):03d}/{f}.bvh'], text=True)
    h, m = s.split('MOTION'); names, par, off, ch, st = [], [], [], [], []
    for l in h.splitlines():
        p = l.split()
        if not p: continue
        if p[0] in ('ROOT', 'JOINT'): names.append(p[1]); par.append(st[-1] if st else -1); cur = len(names) - 1; off.append(None); ch.append(None)
        elif p[0] == 'End': cur = None; ends = True
        elif p[0] == '{': st.append(cur)
        elif p[0] == '}': st.pop()
        elif p[0] == 'OFFSET':
            if cur is not None: off[cur] = [float(x) for x in p[1:]]
        elif p[0] == 'CHANNELS': ch[cur] = p[2:]
    A = np.array([[float(x) for x in l.split()] for l in m.strip().splitlines()[2:]])
    pos = A[:, :3]; R, k = np.zeros((len(A), len(names), 3, 3)), 0
    for i, c in enumerate(ch):
        M = np.tile(np.eye(3), (len(A), 1, 1))
        for x in c:
            if x.endswith('rotation'): M = M @ rot(x[0], np.radians(A[:, k]))
            k += 1
        R[:, i] = M if par[i] < 0 else R[:, par[i]] @ M
    return names, par, np.array(off, float), pos, R
def between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def quat(M):
    q = np.empty(M.shape[:-2] + (4,)); t = np.trace(M, axis1=-2, axis2=-1)
    c = np.stack([1 + M[..., 0, 0] - M[..., 1, 1] - M[..., 2, 2], 1 - M[..., 0, 0] + M[..., 1, 1] - M[..., 2, 2], 1 - M[..., 0, 0] - M[..., 1, 1] + M[..., 2, 2], 1 + t], -1)
    k = c.argmax(-1); s = np.sqrt(np.maximum(np.take_along_axis(c, k[..., None], -1)[..., 0], 1e-12)) * 2
    a = np.stack([M[..., 2, 1] - M[..., 1, 2], M[..., 0, 2] - M[..., 2, 0], M[..., 1, 0] - M[..., 0, 1]], -1)
    S = np.stack([M[..., 0, 1] + M[..., 1, 0], M[..., 0, 2] + M[..., 2, 0], M[..., 1, 2] + M[..., 2, 1]], -1)
    for v in range(4):
        m = k == v; e = s[m]
        if v == 3: q[m] = np.stack([a[m][:, 0] / e, a[m][:, 1] / e, a[m][:, 2] / e, e / 4], -1)
        if v == 0: q[m] = np.stack([e / 4, S[m][:, 0] / e, S[m][:, 1] / e, a[m][:, 0] / e], -1)
        if v == 1: q[m] = np.stack([S[m][:, 0] / e, e / 4, S[m][:, 2] / e, a[m][:, 1] / e], -1)
        if v == 2: q[m] = np.stack([S[m][:, 1] / e, S[m][:, 2] / e, e / 4, a[m][:, 2] / e], -1)
    return q
def nlerp(a, b, t):
    b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); q = a + (b - a) * t; return q / np.linalg.norm(q, axis=-1, keepdims=True)

def clip(f, J, T, kind, lo=0, hi=None, cyc=None):
    """kind: 'loop' = cut one clean cycle; 'once' = as it is. Returns times, local rotations, hip moves, speed."""
    names, par, off, pos, R = load_bvh(f); names = [n.replace('HandIndex1', 'HandFinger1') for n in names]
    pos, R = pos[1:][lo:hi][::4], R[1:][lo:hi][::4] # 30 pictures a second; the first one is a T-pose
    kids = {n: [off[i] for i in range(len(names)) if par[i] == names.index(n)] for n in names}
    legB = sum(np.linalg.norm(off[names.index(n)]) for n in ('LeftLeg', 'LeftFoot')); legC = np.linalg.norm(J[B['LeftLeg']] - J[B['LeftUpLeg']]) + np.linalg.norm(J[B['LeftFoot']] - J[B['LeftLeg']])
    k = legC / legB; pos = pos * k
    C = {}
    AIM = {'LeftUpLeg': 'LeftLeg', 'LeftLeg': 'LeftFoot', 'LeftFoot': 'LeftToeBase', 'LeftArm': 'LeftForeArm', 'LeftForeArm': 'LeftHand'} # the collar bones keep their own resting angle
    AIM.update({a.replace('Left', 'Right'): b.replace('Left', 'Right') for a, b in AIM.items()})
    for n in ORDER:
        if n in AIM: C[n] = between(J[B[AIM[n]]] - J[B[n]], off[names.index(AIM[n])])
        elif 'Hand' in n or 'Finger' in n or 'Thumb' in n: C[n] = C['LeftForeArm' if n[0] == 'L' else 'RightForeArm']
        elif 'Toe' in n: C[n] = np.eye(3)
        else: C[n] = np.eye(3)
    # walk along +z
    way = pos[-1] - pos[0]; far = np.hypot(way[0], way[2]); sec = (len(pos) - 1) / 30
    fw = R[:, 0] @ np.array([0, 0, 1.]); head = np.arctan2(fw[:, 0].mean(), fw[:, 2].mean())
    if kind == 'loop' and far > 1: head = np.arctan2(way[0], way[2])
    Y = rot('Y', np.array(-head)); R = Y @ R; pos = pos @ Y.T
    Gt = np.stack([R[:, names.index(n)] @ C[n] for n in ORDER], 1)
    loc = np.stack([Gt[:, i] if PAR[i] < 0 else np.swapaxes(Gt[:, PAR[i]], -1, -2) @ Gt[:, i] for i in range(len(ORDER))], 1)
    q = quat(loc); speed = 0
    if kind == 'loop':
        a, b = cyc or (24, 45); best = None
        feat = np.concatenate([(Gt[:, [B[x] for x in ('LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm')]] @ np.array([0, 1., 0])).reshape(len(q), -1)], 1); vel = np.gradient(feat, axis=0) * 6
        ff = np.concatenate([feat, vel], 1); BL = min(6, max(2, len(q) // 12))
        for ln in range(a, b + 1):
            for s in range(0, len(q) - ln - BL):
                e = np.abs(ff[s:s + BL] - ff[s + ln:s + ln + BL]).mean()
                if best is None or e < best[0]: best = (e, s, ln)
        e, s, ln = best; speed = np.hypot(*(pos[s + ln] - pos[s])[[0, 2]]) / (ln / 30)
        t = np.linspace(0, 1, BL + 1)[:-1, None, None]; seg = q[s:s + ln].copy(); seg[:BL] = nlerp(q[s + ln:s + ln + BL], q[s:s + BL], t)
        drift = (pos[s + ln] - pos[s]) / ln; pp = pos[s:s + ln] - drift * np.arange(ln)[:, None]; end = pos[s + ln:s + ln + BL] - drift * (ln + np.arange(BL))[:, None]
        pp[:BL] = end + (pp[:BL] - end) * t[:, 0]
        q = np.concatenate([seg, seg[:1]]); pos = np.concatenate([pp, pp[:1]]); print(f'  {f}: cycle {ln} pictures, error {e:.3f}, {speed:.2f} m/s')
    for i in range(1, len(q)): q[i] = np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -q[i], q[i])
    return q, pos, speed, Gt
def lowest(q, pos, J, T):
    """Height of the lowest foot joint in each picture, to stand on the ground."""
    n = len(q); R = np.zeros((n, len(ORDER), 3, 3)); X = np.zeros((n, len(ORDER), 3)); x, y, z, w = np.moveaxis(q, -1, 0)
    L = np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(n, len(ORDER), 3, 3)
    for i, p in enumerate(PAR):
        if p < 0: R[:, i] = L[:, i]; X[:, i] = pos
        else: R[:, i] = R[:, p] @ L[:, i]; X[:, i] = X[:, p] + R[:, p] @ (J[i] - J[p])
    f = [X[:, B[s + 'Foot']][:, 1] - J[B[s + 'Foot']][1] for s in ('Left', 'Right')] + [(X[:, B[s + 'ToeBase']])[:, 1] - J[B[s + 'ToeBase']][1] for s in ('Left', 'Right')]
    return np.min(f, 0)

CLIPS = { # name: (recording, kind, from, to, cycle length)
    'walk_m': ('07_01', 'loop', 0, None, (28, 42)), 'walk_f': ('08_01', 'loop', 0, None, (26, 42)), 'jog': ('16_35', 'loop', 0, None, (18, 28)), 'run': ('09_01', 'loop', 0, None, (16, 24)),
    'stand': ('77_02', 'loop', 0, None, (90, 200)), 'wait': ('40_10', 'loop', 0, 3600, (150, 300)), 'look': ('77_01', 'loop', 0, None, (90, 200)), 'talk': ('18_08', 'loop', 0, None, (120, 260)), 'talk2': ('19_08', 'loop', 0, None, (120, 260)),
    'phone': ('79_36', 'loop', 0, None, (40, 120)), 'scared': ('79_73', 'loop', 0, None, (30, 90)), 'wave': ('13_26', 'loop', 0, None, (60, 160)), 'jump': ('16_01', 'once', 0, None, None), 'climb': ('13_33', 'loop', 0, None, (24, 70)), 'swim': ('79_02', 'loop', 0, None, (20, 80)),
}
if __name__ == '__main__':
    only = sys.argv[4:]
    info = {}
    for name, spec in BODIES.items():
        J, T, parts, brow, P = finish(name, spec)
        g = Glb(); mats = {}
        nodes = []
        for i, n in enumerate(ORDER): nodes.append(g.node(root=PAR[i] < 0, name=n, translation=(J[i] - (J[PAR[i]] if PAR[i] >= 0 else 0)).tolist()))
        for i in range(len(ORDER)):
            c = [nodes[k] for k in range(len(ORDER)) if PAR[k] == i]
            if c: g.j['nodes'][nodes[i]]['children'] = c
        ib = np.tile(np.eye(4), (len(ORDER), 1, 1)); ib[:, 3, :3] = -J
        g.j['skins'].append({'joints': nodes, 'skeleton': nodes[0], 'inverseBindMatrices': g.acc(ib.reshape(-1, 16).astype(np.float32))})
        lips = target('mouth/mouth-lowerlip-volume-incr') + target('mouth/mouth-upperlip-volume-incr') if os.path.exists(D + 'targets/mouth/mouth-lowerlip-volume-incr.target.gz') else np.zeros_like(P)
        lm = np.linalg.norm(lips, axis=1); lm /= max(lm.max(), 1e-9); bm = brow / max(brow.max(), 1e-9)
        total = [0, 0]
        for lod, ratio in ((0, 1), (1, .28)):
            for pn, m in parts.items():
                if lod and pn == 'lashes': continue
                if lod: m = simplify(m, max(ratio, min(1, 60 / len(m['I']))) if pn not in ('skin_hands',) else .12)
                total[lod] += len(m['I'])
                col = np.zeros((len(m['P']), 4), np.uint8); col[:, 0] = np.clip(lm[m['src']] * 1.6, 0, 1) * 255; col[:, 1] = np.clip(bm[m['src']] * 1.0, 0, 1) * 255; col[:, 2] = np.clip(128 + m['cut'] * 1270, 0, 255); col[:, 3] = 255
                w8 = np.round(m['W'] * 255).astype(int); w8[:, 0] += 255 - w8.sum(1)
                at = {'POSITION': m['P'].astype(np.float32), 'NORMAL': m['N'].astype(np.float32), 'TEXCOORD_0': m['UV'].astype(np.float32), 'JOINTS_0': m['J'].astype(np.uint8), 'WEIGHTS_0': w8.astype(np.uint8), 'COLOR_0': col}
                g.node(root=True, name=f'{pn}_L{lod}', mesh=g.mesh(f'{pn}_L{lod}', [dict(attr=at, idx=m['I'])]), skin=0)
        eyes = P[np.unique(F[G == 'helper-l-eye'])]; info[name] = dict(height=float(P[np.unique(F[G == 'body'])][:, 1].max()), eye=eyes.mean(0).tolist(), eyeR=float(np.ptp(eyes[:, 1]) / 2), joints={n: J[i].tolist() for i, n in enumerate(ORDER)}, female=spec[0] == 'female')
        g.save(OUT + f'person_{name}.glb'); print(name, 'triangles', total, 'height', round(info[name]['height'], 2), os.path.getsize(OUT + f'person_{name}.glb') // 1024, 'kB', flush=True)
        if name == 'm1':
            a = Glb(); an = [a.node(root=PAR[i] < 0, name=n, translation=(J[i] - (J[PAR[i]] if PAR[i] >= 0 else 0)).tolist()) for i, n in enumerate(ORDER)]
            for i in range(len(ORDER)):
                c = [an[k] for k in range(len(ORDER)) if PAR[k] == i]
                if c: a.j['nodes'][an[i]]['children'] = c
            speeds = {}
            for cn, (f, kind, lo, hi, cyc) in CLIPS.items():
                q, pos, sp, _ = clip(f, J, T, kind, lo, hi, cyc); low = lowest(q, pos, J, T)
                pos[:, 1] -= (np.percentile(low, 5) if cn not in ('climb', 'swim') else pos[:, 1].mean() - J[0][1]); pos[:, [0, 2]] -= pos[:, [0, 2]].mean(0) if kind == 'loop' else pos[0, [0, 2]]
                if kind == 'once': pos[:, [0, 2]] = 0
                speeds[cn] = dict(speed=float(sp), hip=float(pos[:, 1].mean()))
                t = a.acc((np.arange(len(q)) / 30).astype(np.float32)); s, c = [], []
                qi = np.round(q * 32767).astype(np.int16)
                for i in range(len(ORDER)):
                    if np.abs(q[:, i] - q[:1, i]).max() < 1e-4 and np.abs(q[0, i] - [0, 0, 0, 1]).max() < 1e-4: continue
                    s.append({'input': t, 'output': a.acc(qi[:, i], norm=True), 'interpolation': 'LINEAR'}); c.append({'sampler': len(s) - 1, 'target': {'node': an[i], 'path': 'rotation'}})
                s.append({'input': t, 'output': a.acc(pos.astype(np.float32)), 'interpolation': 'LINEAR'}); c.append({'sampler': len(s) - 1, 'target': {'node': an[0], 'path': 'translation'}})
                a.j['animations'].append({'name': cn, 'samplers': s, 'channels': c})
            a.save(OUT + 'moves.glb'); info['speeds'] = speeds; print('moves', os.path.getsize(OUT + 'moves.glb') // 1024, 'kB')
    json.dump(info, open(OUT + 'people.json', 'w'), indent=1)
