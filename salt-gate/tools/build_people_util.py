import bpy
import numpy as np
from mathutils.kdtree import KDTree

def smooth_by(P, I, angle=35):
    """Normals per corner: smooth where faces meet gently, sharp at edges."""
    f = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]]); u = f / np.maximum(np.linalg.norm(f, axis=1, keepdims=True), 1e-14)
    at = [[] for _ in P]
    for k, t in enumerate(I):
        for v in t: at[v].append(k)
    c = np.cos(np.radians(angle)); out = np.zeros((len(I), 3, 3))
    for k, t in enumerate(I):
        for j, v in enumerate(t):
            n = np.array(at[v]); m = u[n] @ u[k] > c; s = f[n[m]].sum(0); out[k, j] = s / max(np.linalg.norm(s), 1e-14)
    return out

def decimate(P, I, ratio, angle=38):
    pos, inv = np.unique(np.round(P, 5), axis=0, return_inverse=True); t = inv.ravel()[I]
    t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])]
    me = bpy.data.meshes.new('m'); me.from_pydata(pos.tolist(), [], t.tolist()); ob = bpy.data.objects.new('m', me); bpy.context.collection.objects.link(ob)
    if ratio < 1: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = ratio
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh(); ev.calc_loop_triangles()
    V = np.array([v.co[:] for v in ev.vertices], float).reshape(-1, 3); T = np.array([x.vertices[:] for x in ev.loop_triangles], int).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    n = smooth_by(V, T, angle); flat = np.concatenate([V[T].reshape(-1, 3), n.reshape(-1, 3)], 1)
    u, iv = np.unique(np.round(flat, 4), axis=0, return_inverse=True)
    return u[:, :3], u[:, 3:], iv.reshape(-1, 3)
