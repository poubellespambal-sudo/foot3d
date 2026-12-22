"""Real hair: tens of thousands of curves that grow from the scalp.

Everything is computed once on the neutral standing pose, where the head looks
towards -Y with Z up. Then the hair follows the head as one rigid piece.
"""
import bpy
from mathutils.kdtree import KDTree
import numpy as np

import materials
import shapes

SHORT_CUTS = {"buzz", "short01", "short02", "sweep"}      # the other cuts keep the engine's hair mesh
# Axes of the haircut. They lean 15 degrees back: the longest hair is on the crown,
# and it gets shorter towards the forehead instead of hanging over it.
FORWARD, UP, SIDE = np.array([0, -.967, .254]), np.array([0, .254, .967]), np.array([-1., 0, 0])


def strands(name, points, triangles, density, count, length, radius, colour, comb, rng, curl=.2, segments=4, spread=.35):
    """Grow "count" curves at random places of a surface.

    density: how much hair around each vertex. length, comb: functions of the
    root positions giving the length and the direction in which it is combed.
    """
    a, b, c = (points[triangles[:, k]] for k in range(3))
    normal = np.cross(b - a, c - a)
    area = np.linalg.norm(normal, axis=1)
    normal /= np.maximum(area, 1e-12)[:, None]
    chance = density[triangles].mean(1)
    chance = np.where(chance > .12, chance, 0) * area
    if not chance.sum():
        return None
    on = rng.choice(len(triangles), count, p=chance / chance.sum())
    r1, r2 = np.sqrt(rng.random(count))[:, None], rng.random(count)[:, None]     # uniform inside a triangle
    root = (1 - r1) * a[on] + r1 * (1 - r2) * b[on] + r1 * r2 * c[on]
    out = normal[on]
    unit = lambda v: v / np.linalg.norm(v, axis=1)[:, None]
    combed = comb(root)
    combed -= out * (combed * out).sum(1, keepdims=True)                         # lie along the skin, not into it
    way = unit(out + combed + rng.normal(size=(count, 3)) * spread)
    step = (length(root) * (.7 + .5 * rng.random(count)) / (segments - 1))[:, None]
    path, at = np.zeros((count, segments, 3), "f4"), root - out * .0004
    for k in range(segments):
        path[:, k] = at
        way = unit(way + combed * .35 + rng.normal(size=(count, 3)) * curl * .35)
        at = at + way * step

    curves = bpy.data.hair_curves.new(name)
    curves.add_curves([segments] * count)
    curves.attributes["position"].data.foreach_set("vector", path.ravel())
    thickness = curves.attributes.get("radius") or curves.attributes.new("radius", "FLOAT", "POINT")
    thickness.data.foreach_set("value", np.tile(np.linspace(radius, radius * .35, segments), count).astype("f4"))
    curves.materials.append(materials.hair(colour))
    return shapes.add(bpy.data.objects.new(name, curves))


def grow(points, triangles, extra, eyes, looks, rng):
    """Hair and beard of one player. extra: beard, stubble and scalp masks painted on the head."""
    beard, stubble, scalp = extra[:, 0], extra[:, 1], extra[:, 2]
    colour = tuple(max(.0015, .20 * c) for c in looks["hair"])                   # curves catch more light than a flat colour
    middle = eyes.mean(0)
    height = lambda p: (p - middle) @ UP
    top = height(points[scalp > .5]).max()
    crown = lambda p: np.clip((height(p) - (top - .085)) / .06, 0, 1)            # 0 on the sides, 1 on top
    wave = lambda p: np.sin(p @ [310., 170, 240] + 3 * np.sin(p @ [90., -120, 60]))
    made = []

    if looks["cut"] in SHORT_CUTS:
        # The painted scalp stops too high: let the hair run down to the ears.
        tree = KDTree(int((scalp > .5).sum()))
        for i, p in enumerate(points[scalp > .5]):
            tree.insert(p, i)
        tree.balance()
        away = np.array([tree.find(p)[2] for p in points])
        temples = (height(points) > -.02) & (height(points) < top) & ((points - middle) @ FORWARD < -.050) & (np.abs(points[:, 0] - middle[0]) < .081) & (away < .026) & (beard < .5)
        density = np.maximum(np.where(scalp > .35, scalp, 0), np.where(temples, np.clip(1.15 - away / .026, 0, 1), 0))
        if looks["cut"] == "buzz":
            made.append(strands("hair", points, triangles, density, 90000, lambda p: np.full(len(p), .0045), .00004, colour,
                                lambda p: np.tile(-UP * .5, (len(p), 1)), rng, spread=.3, curl=.1))
        else:
            long = {"short01": .030, "short02": .038, "sweep": .044}[looks["cut"]]

            def comb(p):
                u, w = crown(p)[:, None], wave(p)[:, None]
                return u * (FORWARD * .55 + SIDE * (.75 + .35 * w) + UP * (.55 + .25 * w)) - (1 - u) * (UP * .9 + FORWARD * .35)
            made.append(strands("hair", points, triangles, density, 120000, lambda p: .0075 + (long + .008 * wave(p)) * crown(p) ** 1.3, .000042, colour,
                                comb, rng, spread=.22, curl=.16, segments=7))

    amount = np.maximum(beard * looks["beard"][0], stubble * looks["beard"][1])
    if amount.max() > .3:
        made.append(strands("beard", points, triangles, amount, 16000, lambda p: np.full(len(p), .0040), .000045, colour,
                            lambda p: np.tile(-UP * .8, (len(p), 1)), rng))
    return [o for o in made if o]
