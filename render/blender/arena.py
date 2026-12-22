"""Stadium, goals, floodlights."""
import bpy
from mathutils import Matrix, Vector
import numpy as np

from data import to_blender
import materials
import shapes


def build_arena(dump):
    for piece in dump.meta["arena"]:
        points, index, uv = dump.array(piece["pos"], 3), dump.array(piece["idx"]), dump.array(piece["uv"], 2)
        path = piece["map"] and dump.texture(piece["map"])
        if piece["repeat"]:
            uv = uv * piece["repeat"][:2] + piece["repeat"][2:]
        if piece["glows"]:                                                       # LED boards, screens, lamps
            material = materials.glowing(tuple(piece["color"]), 1.6, path) if path else materials.glowing((.85, .93, 1.), 60.)
        elif piece["cutout"]:
            material = materials.cutout(path, (.9, .9, .9))
        else:
            material = materials.plain("stadium", tuple(piece["color"]), path, roughness=piece["rough"], metallic=piece["metal"])
        if piece["copies"]:                                                      # one shape repeated many times: write all the copies
            where = dump.array(piece["copies"], 16).reshape(-1, 4, 4)
            points = to_blender((np.einsum("nij,vi->nvj", where[:, :3, :3], points) + where[:, None, 3, :3]).reshape(-1, 3))
            index = (index[None] + np.arange(len(where))[:, None] * len(uv)).ravel()
            obj = shapes.mesh("stadium", points, index, uv=np.tile(uv, (len(where), 1))[index], material=material, smooth=False)
        else:
            obj = shapes.mesh("stadium", points, index, uv=uv[index], material=material, smooth=len(index) < 360)
            obj.matrix_world = shapes.AXES @ Matrix(np.array(piece["matrix"]).reshape(4, 4).T.tolist())
        obj.cycles.use_motion_blur = False


def lamp(position, target, power, size, colour):
    light = bpy.data.lights.new("lamp", "AREA")
    light.energy, light.size, light.color = power, size, colour
    obj = shapes.add(bpy.data.objects.new("lamp", light))
    obj.location = position
    obj.rotation_euler = Vector(np.asarray(target) - position).to_track_quat("-Z", "Y").to_euler()
    obj.visible_camera = False


def floodlights(eye, target, close):
    """Four banks of lamps, as in a stadium.

    For a close-up they are placed relative to the camera, like a photographer
    would: one strong light from the side, one soft from the other side, two
    from behind that draw a bright edge around the player.
    """
    warm, cold, white = (1, .95, .88), (.92, .96, 1), (1, .96, .9)
    target = np.array([target[0], target[1], 0.])
    if close:
        front = np.array([eye[0], eye[1], 0.]) - target
        front /= np.linalg.norm(front)
        side = np.array([-front[1], front[0], 0])
        for f, s, height, power, size, colour in ((26, -46, 36, 85000, 5, warm), (20, 46, 30, 25000, 8, (.9, .95, 1)), (-44, -26, 30, 72000, 7, cold), (-40, 34, 30, 62000, 7, white)):
            lamp(target + front * f + side * s + [0, 0, height], target + [0, 0, 1], power, size, colour)
    else:
        for x, y, colour in ((-58, -52, warm), (58, -52, cold), (-58, 52, cold), (58, 52, warm)):
            lamp(np.array([x, y, 40.]), (x * .25, y * .2, 0), 260000, 7, colour)
    world = bpy.data.worlds.new("sky")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.03, .05, .10, 1)
