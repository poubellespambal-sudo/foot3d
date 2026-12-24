"""The pitch: painted lines, mowing stripes, and real blades of grass near the camera."""
import os
import tempfile

import bpy
import numpy as np

import materials
import shapes

MARGIN, PER_METRE = 3, 50                     # picture of the lines: 1 pixel = 2 cm
REACH = 26                                    # blades up to this distance; further, they are thinner than a pixel

# Beyond, the ground is flat and only painted. These tints (darkest and lightest
# spots) make it look like real blades do: from a low camera we see their shaded
# sides, from higher up more of their lit tips. Adjusted by eye and by measuring
# the pictures on both sides of the limit. (camera height in metres, tints)
FAR_GRASS = ((1.5, (.21, .15, .50), (.48, .32, 1.)), (4., (.235, .195, .50), (.54, .41, 1.)))
FAR_GRASS_FROM_STAND = ((.44, .42, .74), (1.02, .92, 1.6))


def paint_lines(length, width):
    """White lines as a grayscale picture of the whole pitch, 12 cm wide."""
    k, half = PER_METRE, .06
    x = (np.arange((length + 2 * MARGIN) * k) + .5) / k - length / 2 - MARGIN
    y = ((np.arange((width + 2 * MARGIN) * k) + .5) / k - width / 2 - MARGIN)[:, None]
    lines = np.zeros((y.size, x.size), "f4")
    x, y = np.abs(x).astype("f4"), np.abs(y).astype("f4")                        # both halves and both sides are symmetric

    def draw(distance, inside=True):                                             # soft edge, one pixel wide
        np.maximum(lines, np.clip((half - distance) * k + .5, 0, 1) * inside, out=lines)
    L, W = length / 2, width / 2
    draw(np.abs(x - L), y <= W + half)
    draw(np.abs(y - W), x <= L + half)
    draw(x)
    lines *= (y <= W + half)
    for depth, side in ((16.5, 20.16), (5.5, 9.16)):
        draw(np.abs(x - (L - depth)), y <= side + half)
        draw(np.abs(y - side), (x >= L - depth - half) & (x <= L + half))
    draw(np.abs(np.hypot(x, y) - 9.15))
    draw(np.hypot(x, y) - .06)
    spot = np.hypot(x - (L - 11), y)
    draw(np.abs(spot - 9.15), x < L - 16.5)
    draw(spot - .06)
    path = os.path.join(tempfile.gettempdir(), f"foot3d-lines-{os.getpid()}.png")
    shapes.write_gray_png(path, (lines[::-1] * 255).astype("u1"))
    picture = materials.image(path, colour=False)
    picture.pack()                                                               # keep it in memory, the file can go
    os.remove(path)
    return picture


def far_grass(frames, close):
    if not close:
        return FAR_GRASS_FROM_STAND
    height = np.mean([f["pos"][2] for f in frames])
    (low, *a), (high, *b) = FAR_GRASS
    u = np.clip((height - low) / (high - low), 0, 1)
    return [tuple(float(v) for v in (1 - u) * np.array(p) + u * np.array(q)) for p, q in zip(a, b)]


def grass(lines, length, width, tints=None):
    """tints: flat ground that looks like grass from afar. None: the blades."""
    blade = tints is None
    m = materials.Material("grass")
    where = m.node("NewGeometry").outputs["Position"]
    size = (length + 2 * MARGIN, width + 2 * MARGIN)
    uv = m.node("Mapping", {"Vector": where, "Location": (.5, .5, 0.), "Scale": (1 / size[0], 1 / size[1], 1.)}).outputs[0]
    paint = m.node("TexImage", {"Vector": uv}, extension="CLIP")
    paint.image = lines
    x, _, z = m.node("SeparateXYZ", {0: where}).outputs[:3]
    stripe = m.math("GREATER_THAN", m.math("SINE", m.math("MULTIPLY", m.math("ADD", x, length / 2), 18 * np.pi / length)), 0.)
    colour = m.mix(stripe, (.040, .105, .012), (.062, .150, .018))
    colour = m.mix(m.noise(1.3, 6., where), colour, (.085, .135, .026))
    if blade:
        own = m.math("MULTIPLY", m.node("NewGeometry").outputs["Random Per Island"], .55)
        colour = m.mix(own, colour, (.10, .16, .03))
        colour = m.mix(m.math("MINIMUM", m.math("MULTIPLY", z, 26.), 1.), (.012, .03, .005), colour)      # dark at the root
    else:
        colour = m.mix(1., colour, m.mix(m.noise(9., 8., where), *tints), "MULTIPLY")
    colour = m.mix(m.math("MULTIPLY", paint.outputs[0], .88), colour, (.72, .75, .70))
    # Flat ground would shine under low lamps, which grass does not: no reflection there.
    m.surface(colour, .45 if blade else .9, specular_ior_level=.5 if blade else 0.)
    if blade:                                                                    # a blade lets a third of the light through
        through = m.node("BsdfTranslucent", {"Color": colour})
        m.finish(m.node("MixShader", {0: .3, 1: m.shader.outputs[0], 2: through.outputs[0]}).outputs[0])
    return m.material


def blades(rng, count=9000):
    """One square metre of grass: each blade is a bent strip of three triangles."""
    root = np.column_stack([rng.random((count, 2)), np.zeros(count)])
    turn = rng.random(count) * 2 * np.pi
    across = np.column_stack([np.cos(turn), np.sin(turn), 0 * turn]) * (.0016 + .0012 * rng.random(count))[:, None]
    lean = np.column_stack([-np.sin(turn), np.cos(turn), 0 * turn]) * (.004 + .018 * rng.random(count))[:, None]
    up = np.outer(.020 + .016 * rng.random(count), [0, 0, 1])
    points = np.stack([root - across, root + across, root - .8 * across + .6 * up + .35 * lean, root + .8 * across + .6 * up + .35 * lean, root + up + lean], 1)
    index = np.arange(count)[:, None] * 5 + np.array([[0, 1, 2, 2, 1, 3, 2, 3, 4]])
    return points.reshape(-1, 3), index


def build_pitch(dump, frames, rng, close):
    length, width = dump.meta["pitch"]
    lines = paint_lines(length, width)
    # The square metres that the camera sees from close enough, at any moment of the shot.
    gx, gy = np.meshgrid(np.arange(-length // 2 - 4, length // 2 + 5), np.arange(-width // 2 - 4, width // 2 + 5))
    corner = np.column_stack([gx.ravel(), gy.ravel()]).astype(float)
    seen = np.zeros(len(corner), bool)
    for f in frames[::8] if close else []:                                       # from the stand, blades are too thin to see
        to = np.column_stack([corner + .5, np.zeros(len(corner))]) - f["pos"]
        distance, way = np.linalg.norm(to, axis=1), (f["look"] - f["pos"]) / np.linalg.norm(f["look"] - f["pos"])
        wide = np.cos(np.radians(f["fov"] / 2 + 12))
        seen |= (distance < REACH) & ((distance < 2.5) | (to @ way > wide * distance))
    x, y = length / 2 + 25, width / 2 + 25
    shapes.mesh("ground", np.array([[-x, -y, 0], [x, -y, 0], [x, y, 0], [-x, y, 0]]), np.array([0, 1, 2, 0, 2, 3]), material=grass(lines, length, width, far_grass(frames, close)))
    if not seen.any():
        return 0
    points, index = blades(rng)
    patch = shapes.mesh_data("blades", points, index, material=grass(lines, length, width))
    for (cx, cy), quarter in zip(corner[seen], rng.integers(4, size=seen.sum())):       # same patch, turned: the repetition does not show
        obj = shapes.add(bpy.data.objects.new("blades", patch))
        obj.rotation_euler = (0, 0, quarter * np.pi / 2)
        obj.location = (cx + (quarter in (1, 2)), cy + (quarter in (2, 3)), 0)
        obj.cycles.use_motion_blur = False
    return int(seen.sum())
