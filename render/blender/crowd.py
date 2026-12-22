"""The spectators in the camera's view, as real 3D people.

Fourteen thousand separate people took a third of the computing time, because
Blender has to update each object at every picture. So neighbours are grouped:
a "bench" is a row of six people in one object, and a few dozen different
benches are repeated all around the stadium.
"""
import bpy
import numpy as np

from data import to_blender
import materials
import shapes

BENCH, BENCHES, LONERS = 6, 24, 40


class Crowd:
    def __init__(self, dump, frames, rng):
        self.rng, self.moving = rng, []
        self.fans = [(to_blender(dump.array(f["pos"], 3)), dump.array(f["color"], 3), dump.array(f["idx"]).astype(int)) for f in dump.meta["fans"]]
        seats, self.shirts = dump.array(dump.meta["seats"], 4), np.clip(1.5 * dump.array(dump.meta["shirts"], 3), 0, 1)
        self.places, self.sizes = to_blender(seats[:, :3]), seats[:, 3]
        colour = materials.Material("crowd")
        self.material = colour.surface(colour.node("Attribute", attribute_name="colour").outputs["Color"], .8)

        rows, alone = self.neighbours(np.nonzero(self.visible(frames))[0])
        gap = np.median([np.linalg.norm(self.places[r[0]] - self.places[r[-1]]) / (BENCH - 1) for r in rows]) if rows else .52
        for groups, count in ((rows, BENCHES), (alone, LONERS)):
            self.repeat(groups, count, gap)
        self.count = BENCH * len(rows) + len(alone)

    def visible(self, frames):
        seen = np.zeros(len(self.places), bool)
        for f in frames[::8]:
            to, way = self.places - f["pos"], (f["look"] - f["pos"]) / np.linalg.norm(f["look"] - f["pos"])
            seen |= to @ way > np.cos(np.radians(f["fov"] / 2 + 6)) * np.linalg.norm(to, axis=1)
        return seen

    def neighbours(self, seats):
        """Cut each row of seats into groups of BENCH people; the rest stay alone."""
        p = self.places
        seats = seats[np.lexsort((np.arctan2(p[seats, 1], p[seats, 0]), np.round(p[seats, 2], 1)))]
        step = np.diff(p[seats], axis=0)
        linked = (np.abs(step[:, 2]) < .06) & (np.linalg.norm(step, axis=1) < 1.25)
        rows, alone, i = [], [], 0
        while i < len(seats):
            n = 1
            while n < BENCH and i + n < len(seats) and linked[i + n - 1]:
                n += 1
            if n == BENCH:
                rows.append(seats[i:i + n])
            else:
                alone += [seats[k:k + 1] for k in range(i, i + n)]
            i += n
        return rows, alone

    def repeat(self, groups, count, gap):
        if not groups:
            return
        models = [groups[k] for k in self.rng.permutation(len(groups))[:count]]
        built = [self.build(m, gap) for m in models]
        looks = np.array([self.shirts[m].mean(0) for m in models])
        for g in groups:
            # Among the ready-made groups, take one whose shirts have about the right colour.
            best = np.argmin(np.linalg.norm(looks - self.shirts[g].mean(0), axis=1) + self.rng.random(len(models)) * .25)
            middle, along = self.places[g].mean(0), self.places[g[-1]] - self.places[g[0]]
            turn = np.arctan2(along[1], along[0]) if len(g) > 1 else np.arctan2(middle[1], middle[0]) - np.pi / 2
            if np.array([-np.sin(turn), np.cos(turn)]) @ middle[:2] < 0:
                turn += np.pi                                                     # everybody faces the pitch
            obj = shapes.add(bpy.data.objects.new("crowd", built[best]))
            obj.location, obj.rotation_euler = middle, (0, 0, turn)
            obj.cycles.use_motion_blur = False

    def build(self, group, gap):
        rng, points, colours, index, sway, start = self.rng, [], [], [], [], 0
        for n, seat in enumerate(group):
            p, c, i = self.fans[rng.integers(len(self.fans))]
            turn = rng.normal() * .35
            cos, sin = np.cos(turn), np.sin(turn)
            p = np.column_stack([p[:, 0] * cos - p[:, 1] * sin, p[:, 0] * sin + p[:, 1] * cos, p[:, 2]]) * self.sizes[seat]
            points.append(p + [(n - (len(group) - 1) / 2) * gap, rng.normal() * .05, -.12 - .3 * rng.random()])
            colours.append(np.where(c[:, :1] < 0, self.shirts[seat], c))
            index.append(i + start)
            start += len(p)
            # Everyone moves in their own way: phase, speed, how much they lean, how much they jump.
            sway.append(np.tile([rng.random() * 6.28, 1.2 + 1.8 * rng.random(), .02 + .05 * rng.random(), .035 * rng.random() * (rng.random() > .4)], (len(p), 1)))
        points = np.concatenate(points)
        mesh = shapes.mesh_data("crowd", points, np.concatenate(index), material=self.material, attributes=[("colour", np.concatenate(colours))])
        self.moving.append((mesh, points, np.concatenate(sway).T))
        return mesh

    def move(self, t):
        for mesh, points, (phase, speed, lean, jump) in self.moving:
            a, b = np.sin(2 * t * speed + phase), np.sin(4.1 * t * speed + 2 * phase)
            height = np.maximum(0, points[:, 2] + .27) / 1.8                      # feet stay, heads move most
            shift = np.column_stack([1.6 * lean * a * height ** 2, .5 * lean * b * height, jump * np.abs(b) * np.minimum(1, 3 * height)])
            mesh.vertices.foreach_set("co", (points + shift).astype("f4").ravel())
            mesh.update()
