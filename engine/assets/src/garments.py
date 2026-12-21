"""Shirt and shorts: start from CC0 surfaces, then let Blender's cloth solver make the folds."""

import bpy, bmesh
import numpy as np
import scipy.sparse as sp, scipy.sparse.csgraph as cg
import mh, rend


def compact(v, f, *extra):
    ids = np.unique(np.concatenate([np.array(q) for q in f]))
    lut = -np.ones(len(v), int)
    lut[ids] = np.arange(len(ids))
    return v[ids], [lut[q].tolist() for q in f], ids


def components(n, f):
    e = np.array([(q[a], q[(a + 1) % len(q)]) for q in f for a in range(len(q))])
    return cg.connected_components(sp.coo_matrix((np.ones(len(e)), e.T), (n, n)))


def normals(v, f):
    n = np.zeros_like(v)
    for q in f:
        q = list(q)
        a = np.cross(v[q[1]] - v[q[0]], v[q[-1]] - v[q[0]])
        if len(q) == 4:
            a = np.cross(v[q[2]] - v[q[0]], v[q[3]] - v[q[1]])
        for i in q:
            n[i] += a
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)


def adjacency(n, f):
    e = np.array([(q[a], q[(a + 1) % len(q)]) for q in f for a in range(len(q))])
    e = np.r_[e, e[:, ::-1]]
    A = sp.csr_matrix((np.ones(len(e)), e.T), (n, n))
    A.data[:] = 1
    return sp.diags(1 / np.maximum(A.sum(1).A1, 1)) @ A


def rings(n, f):
    """Boundary loops as sets of vertices."""
    c = {}
    for q in f:
        for a in range(len(q)):
            k = tuple(sorted((q[a], q[(a + 1) % len(q)])))
            c[k] = c.get(k, 0) + 1
    e = np.array([k for k, x in c.items() if x == 1])
    k, l = cg.connected_components(sp.coo_matrix((np.ones(len(e)), e.T), (n, n)))
    ids = np.unique(e)
    return [ids[l[ids] == g] for g in np.unique(l[ids])]


def subdivide(v, f):
    m = bpy.data.meshes.new("t")
    m.from_pydata(v.tolist(), [], f)
    bm = bmesh.new()
    bm.from_mesh(m)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True, smooth=0.6)
    bm.verts.ensure_lookup_table()
    out = np.array([x.co[:] for x in bm.verts]), [[x.index for x in q.verts] for q in bm.faces]
    bm.free()
    return out


def drape(v, f, pin, bv, bf, frames=45, shrink=-0.04, bend=0.6, tension=15, thick=0.004):
    rend.reset()
    sc = bpy.context.scene
    body = rend.mesh("body", bv, bf)
    body.modifiers.new("c", "COLLISION")
    body.collision.thickness_outer = thick
    body.collision.cloth_friction = 12
    o = rend.mesh("cloth", v, f)
    g = o.vertex_groups.new(name="pin")
    for i, w in enumerate(pin):
        if w > 0:
            g.add([i], float(w), "REPLACE")
    c = o.modifiers.new("cloth", "CLOTH")
    s = c.settings
    s.quality = 10
    s.mass = 0.18
    s.tension_stiffness = s.compression_stiffness = tension
    s.shear_stiffness = 5
    s.bending_stiffness = bend
    s.air_damping = 1.5
    s.vertex_group_mass = "pin"
    s.pin_stiffness = 1
    s.shrink_min = shrink
    c.collision_settings.collision_quality = 4
    c.collision_settings.distance_min = 0.003
    c.collision_settings.use_self_collision = False
    c.point_cache.frame_end = frames
    sc.frame_end = frames
    for i in range(1, frames + 1):
        sc.frame_set(i)
    m = o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    r = np.array([x.co[:] for x in m.vertices])
    return np.c_[r[:, 0], r[:, 2], -r[:, 1]]
