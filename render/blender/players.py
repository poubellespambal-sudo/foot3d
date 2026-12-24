"""The 22 players: one Blender object per piece (skin, kit, boots, eyes, hair...).

At every picture the engine's vertices are copied in. The players close to the
camera ("heroes") also get real hair and motion blur: Blender needs to know
where each point is a little before and a little after the picture.
"""
import bpy
from mathutils import Matrix, Quaternion
from mathutils.kdtree import KDTree
import numpy as np

from data import to_blender
import hair
import materials
import shapes

NOW, BEFORE, AFTER = 10, 9.75, 10.25          # the picture is Blender's frame 10; the shutter is open around it


def rounder_shoulders(obj, points, extra):
    """Raised arms fold the shirt into a bump: smooth that area only."""
    shirt = extra[:, 0] < .2
    across = np.abs(points[:, 0] - np.median(points[shirt, 0]))
    weight = np.clip((across - .115) / .05, 0, 1) * np.clip((points[:, 2] - points[shirt, 2].max() + .24) / .08, 0, 1) * shirt
    edges = tree_of(points[shirt & (np.minimum(extra[:, 1], extra[:, 2]) < .3)])
    for i in np.nonzero(weight > .01)[0]:                                        # keep the collar and the sleeve ends
        weight[i] *= np.clip((edges.find(points[i])[2] - .012) / .035, 0, 1)
    group = obj.vertex_groups.new(name="shoulders")
    for i in np.nonzero(weight > .01)[0]:
        group.add([int(i)], float(weight[i]), "REPLACE")
    smooth = obj.modifiers.new("shoulders", "SMOOTH")
    smooth.factor, smooth.iterations, smooth.vertex_group = .5, 100, "shoulders"


def tree_of(points):
    tree = KDTree(len(points))
    for i, p in enumerate(points):
        tree.insert(p, i)
    tree.balance()
    return tree


def material_for(dump, piece):
    part, looks, path = piece["part"], piece["looks"], piece["map"] and dump.texture(piece["map"])
    if part == "skin":
        return materials.skin(path, looks)
    if part == "kit":
        return materials.cloth(path, looks["trim"])
    if part == "boots":
        return materials.plain(part, path=path, roughness=.3, coat_weight=.4, coat_roughness=.15)
    if part == "eyes":
        return materials.plain(part, path=path, roughness=.05, coat_weight=1., coat_roughness=.02)
    if part in ("gloves", "band"):
        return materials.plain(part, (.8, .82, .8), roughness=.7)
    return materials.cutout(path, (.05, .03, .02) if part == "cards" else tuple(min(1., 1.6 * c) for c in piece["color"]))


def part_uses_extra(piece):
    """On the skin: beard, stubble, scalp. On the kit: which garment, distance to its edges."""
    return piece["part"] in ("skin", "kit")


class Players:
    def __init__(self, dump, smoothness, rng):
        self.pieces, self.hair = [], []
        neutral = {}
        for n, piece in enumerate(dump.cast):
            points = to_blender(dump.array(piece["rest"], 3))
            index, uv = dump.array(piece["idx"]), dump.array(piece["uv"], 2)
            extra = dump.array(piece["extra"]).reshape(len(points), -1) / 255 if part_uses_extra(piece) else None
            hero, part = piece["hero"], piece["part"]
            neutral[piece["id"], part] = (n, points, index.reshape(-1, 3).astype(int), extra)
            if hero and part.startswith("hair") and piece["looks"]["cut"] in hair.SHORT_CUTS:
                continue                                                          # real hair instead, below
            kept, triangles, valid = np.arange(len(points)), index.reshape(-1, 3).astype(int), slice(None)
            if part in ("skin", "kit", "boots", "eyes", "gloves"):
                kept, triangles, valid = shapes.weld(points, index)
            obj = shapes.mesh(piece["id"] + part, points[kept], triangles, uv=uv[index.reshape(-1, 3)[valid].ravel()],
                              material=material_for(dump, piece), attributes=[("extra", extra[kept])] if extra is not None else [])
            if hero and part == "kit":
                rounder_shoulders(obj, points[kept], extra[kept])
            if hero and smoothness and part in ("skin", "kit", "boots"):
                obj.modifiers.new("smooth", "SUBSURF").render_levels = smoothness
            keys = self.motion_keys(obj) if hero else None
            obj.cycles.use_motion_blur = hero
            self.pieces.append((obj, n, piece["id"], kept, keys))

        for who in {p["id"] for p in dump.cast if p["hero"]}:
            looks = next(p["looks"] for p in dump.cast if p["id"] == who)
            n, points, triangles, extra = neutral[who, "skin"]
            head = np.nonzero((extra[:, 2] > .5) | (extra[:, 1] > .5))[0]
            for obj in hair.grow(points, triangles, extra, neutral[who, "eyes"][1], looks, rng):
                obj.rotation_mode = "QUATERNION"
                self.hair.append((obj, n, who, head, points[head]))

    @staticmethod
    def motion_keys(obj):
        """Two extra shapes, fully applied just before and just after the picture."""
        obj.shape_key_add(name="now")
        keys = []
        for name, at in (("before", BEFORE), ("after", AFTER)):
            k = obj.shape_key_add(name=name)
            for frame in (BEFORE, NOW, AFTER):
                k.value = float(frame == at)
                k.keyframe_insert("value", frame=frame)
            keys.append(k)
        return keys

    def place(self, meshes, visible, eye, way):
        """Copy one picture's vertices. eye, way: camera position and direction."""
        for obj, n, who, kept, keys in self.pieces:
            points = meshes[0, n][kept]
            obj.data.vertices.foreach_set("co", points.astype("f4").ravel())
            if keys:
                for key, instant in zip(obj.data.shape_keys.key_blocks, (0, -1, 1)):
                    key.data.foreach_set("co", meshes[instant, n][kept].astype("f4").ravel())
            towards = points.mean(0) - eye
            obj.hide_render = bool(not visible[who] or towards @ way < -1 or (not keys and np.linalg.norm(towards) < 2.2))
            obj.data.update()
        for obj, n, who, head, neutral in self.hair:
            move(obj, [shapes.rigid(neutral, meshes[instant, n][head]) for instant in (0, -1, 1)])
            obj.hide_render = not visible[who]


def move(obj, matrices):
    """Key an object's position now, just before and just after."""
    first = None
    for frame, m in zip((NOW, BEFORE, AFTER), matrices):
        place, turn, _ = m.decompose()
        first = first or turn
        if first.dot(turn) < 0:
            turn.negate()                                                         # same rotation, but the short way round
        obj.location, obj.rotation_quaternion = place, turn
        obj.keyframe_insert("location", frame=frame)
        obj.keyframe_insert("rotation_quaternion", frame=frame)


class Ball:
    def __init__(self, dump):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=.11)
        self.obj = bpy.context.object
        self.obj.data.shade_smooth()
        self.obj.data.materials.append(materials.plain("ball", path=dump.texture(dump.meta["ball"]), roughness=.32, coat_weight=.3))
        self.obj.rotation_mode = "QUATERNION"

    def place(self, instants, size):
        """instants: [x, y, z, quaternion] now, before, after. size: distant cameras enlarge the ball."""
        matrices = []
        for x, y, z, qx, qy, qz, qw in instants:
            turn = shapes.AXES @ Quaternion((qw, qx, qy, qz)).to_matrix().to_4x4() @ shapes.AXES.inverted() @ Matrix.Rotation(np.pi, 4, "Z")
            place = to_blender([[x, y + .11 * (size - 1), z]])[0]
            matrices.append(Matrix.Translation(place) @ turn)
        move(self.obj, matrices)
        self.obj.scale = [size] * 3
