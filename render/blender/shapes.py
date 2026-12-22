"""Small geometry helpers on top of bpy and numpy."""
import struct
import zlib

import bpy
from mathutils import Matrix
import numpy as np

# three.js axes -> Blender axes, as a matrix (for objects placed by a matrix).
AXES = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))


def add(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def mesh_data(name, points, index, uv=None, material=None, attributes=(), smooth=True):
    """A Blender mesh from numpy arrays: points (n, 3), index (3 per triangle)."""
    index = np.asarray(index, "i4").ravel()
    m = bpy.data.meshes.new(name)
    m.vertices.add(len(points))
    m.vertices.foreach_set("co", np.asarray(points, "f4").ravel())
    m.loops.add(len(index))
    m.loops.foreach_set("vertex_index", index)
    m.polygons.add(len(index) // 3)
    m.polygons.foreach_set("loop_start", np.arange(0, len(index), 3, dtype="i4"))
    m.update(calc_edges=True)
    if uv is not None:
        m.uv_layers.new().data.foreach_set("uv", np.asarray(uv, "f4").ravel())       # one pair per triangle corner
    for label, values in attributes:
        rgba = np.ones((len(points), 4), "f4")
        rgba[:, :values.shape[1]] = values
        m.attributes.new(label, "FLOAT_COLOR", "POINT").data.foreach_set("color", rgba.ravel())
    if smooth:
        m.shade_smooth()
    else:
        m.shade_flat()
    if material:
        m.materials.append(material)
    return m


def mesh(name, points, index, **options):
    return add(bpy.data.objects.new(name, mesh_data(name, points, index, **options)))


def weld(points, index):
    """Merge the vertices that three.js duplicates along texture seams.

    Without this, seams would show as creases. Returns the kept vertices (as
    numbers in "points"), the new triangles, and which triangles survived.
    """
    _, kept, inverse = np.unique(np.round(points * 2e5).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    triangles = inverse.ravel()[index.reshape(-1, 3).astype(int)]
    a, b, c = triangles.T
    valid = (a != b) & (b != c) & (a != c)
    return kept, triangles[valid], valid


def rigid(a, b):
    """The rotation + translation that best moves points a onto points b (Kabsch)."""
    ca, cb = a.mean(0), b.mean(0)
    u, _, vt = np.linalg.svd((a - ca).T @ (b - cb))
    r = vt.T @ np.diag([1, 1, np.sign(np.linalg.det(vt.T @ u.T))]) @ u.T
    m = np.eye(4)
    m[:3, :3], m[:3, 3] = r, cb - r @ ca
    return Matrix(m.tolist())


def write_gray_png(path, pixels):
    """8-bit grayscale PNG with the standard library only (Blender ships no image library)."""
    h, w = pixels.shape
    rows = np.zeros((h, w + 1), "u1")
    rows[:, 1:] = pixels
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    with open(path, "wb") as f:
        f.write(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows.tobytes(), 1)) + chunk(b"IEND", b""))
