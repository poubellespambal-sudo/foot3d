"""Arrows, lines, zones, rings and distances, drawn on the grass of a finished picture.

Blender is not needed here. We know where its camera was, so we know where any
point of the pitch lands in the picture. A shape painted on the ground is
hidden by whatever stands in front of it: the outline of the players is cut
out of the shape, using the same 3D models as Blender.

Drawing after the render has two advantages: changing an arrow does not mean
computing the pictures again, and an arrow can grow during a freeze-frame,
where only one picture was computed.
"""
import json
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "blender"))
from data import Dump  # noqa: E402

W, H = 1080, 1920
FINE = 2                                      # shapes are drawn twice as large, then reduced: smooth edges
COLOURS = {"orange": "#ff8a1f", "white": "#ffffff", "red": "#ff3b30", "green": "#35e07f", "yellow": "#ffd60a"}
DEFAULT = {"zone": "yellow", "ring": "yellow", "line": "red", "measure": "white", "arrow": "white"}      # colour if none is given, in the order they are painted
APPEAR, VANISH = .5, .25                      # seconds
FONT = str(HERE / "fonts" / "BarlowCondensed-Bold.ttf")


def rgb(colour):
    h = COLOURS.get(colour, colour).lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def ease(u):
    """Fast at first, slow at the end."""
    return 1 - (1 - min(1., max(0., u))) ** 3


class Tracks:
    """Where everybody is according to the replay file: this is what we measure."""

    def __init__(self, replay):
        frames = replay["frames"]
        self.t = np.array([f["t"] for f in frames])
        ids = [p["id"] for p in frames[0]["players"]]
        rows = [{p["id"]: (p["x"], p["y"]) for p in f["players"]} for f in frames]
        self.paths = {i: np.array([r[i] for r in rows], float) for i in ids}
        self.paths["ball"] = np.array([f["ball"][:2] for f in frames], float)

    def at(self, who, t):
        path = self.paths[who]
        return np.array([np.interp(t, self.t, path[:, 0]), np.interp(t, self.t, path[:, 1])])

    def speed(self, who, t, window=.5):
        """km/h, averaged over one second so that small position errors do not show."""
        a, b = max(self.t[0], t - window), min(self.t[-1], t + window)
        return 3.6 * np.linalg.norm(self.at(who, b) - self.at(who, a)) / (b - a)


class Camera:
    """From a point of the world (Blender's axes, metres) to a pixel."""

    def __init__(self, frame):
        self.eye = np.asarray(frame["pos"], float)
        self.way = np.asarray(frame["look"], float) - self.eye
        self.way /= np.linalg.norm(self.way)
        self.right = np.cross(self.way, [0, 0, 1.])
        self.right /= np.linalg.norm(self.right)
        self.up = np.cross(self.right, self.way)
        self.zoom = H / 2 / np.tan(np.radians(frame["fov"]) / 2)               # pixels for one metre, one metre away

    def depth(self, p):
        return (np.asarray(p, float) - self.eye) @ self.way

    def project(self, p):
        p = np.asarray(p, float) - self.eye
        d = p @ self.way
        return np.stack([W / 2 + self.zoom * (p @ self.right) / d, H / 2 - self.zoom * (p @ self.up) / d], -1)

    def visible_part(self, polygon, near=.3):
        """Cut the part of a polygon that is behind the camera."""
        polygon = np.asarray(polygon, float)
        d = self.depth(polygon) - near
        if (d > 0).all():
            return polygon
        out = []
        for a, b, da, db in zip(polygon, np.roll(polygon, -1, 0), d, np.roll(d, -1)):
            if da > 0:
                out.append(a)
            if da * db < 0:
                out.append(a + (b - a) * da / (da - db))
        return np.array(out).reshape(-1, 3)


def silhouettes(dump, i):
    """White where a player or the ball is, black elsewhere.

    No need to compare distances: the ground is always behind what stands on it.
    Fast limbs are blurred, so the close-up players are drawn at three instants.
    """
    camera, (meshes, balls, visible) = Camera(dump.frames[i]), dump.poses(i)
    total = np.zeros((3, H, W), "u1")
    for (instant, n), points in meshes.items():
        piece = dump.cast[n]
        depth = camera.depth(points)
        if not visible[piece["id"]] or depth.min() < .3 or piece["part"] == "cards":
            continue
        pixels = camera.project(points)
        if pixels[:, 0].max() < 0 or pixels[:, 0].min() > W or pixels[:, 1].max() < 0 or pixels[:, 1].min() > H:
            continue
        triangles = np.round(pixels[dump.array(piece["idx"], 3)] * 8).astype("i4")
        layers = [total[instant]] if piece["hero"] else total
        for layer in layers:
            for t in triangles:
                cv2.fillConvexPoly(layer, t, 255, shift=3)
    size = dump.frames[i]["ball"]
    for layer, (x, y, z, *_) in zip((total[0], total[-1], total[1]), balls):
        centre = np.array([x, -z, y + .11 * (size - 1)])
        if camera.depth(centre) > .3:
            u, v = camera.project(centre)
            cv2.circle(layer, (int(u), int(v)), max(1, round(camera.zoom * .11 * size / camera.depth(centre))), 255, -1)
    return cv2.GaussianBlur(total.mean(0).astype("u1"), (0, 0), 1.2)


class Annotator:
    """Draws a list of annotations. Their "start" and "end" are seconds of the clip."""

    def __init__(self, replay, folder, annotations, fps):
        self.dump, self.fps, self.annotations = Dump(folder), fps, annotations
        self.tracks = Tracks(replay)
        self.length, self.width = self.dump.meta["pitch"]
        self.masks = Path(folder) / "masks"
        self.known = (None, None)
        for a in annotations:
            if a["draw"] not in DEFAULT:
                raise SystemExit(f"Unknown annotation: {a['draw']}. Known: {', '.join(DEFAULT)}")
            named = [a.get("player"), a.get("path", {}).get("of"), *a.get("players", [])]
            for end in (a.get("from"), a.get("to")):
                named += end if isinstance(end, list) else [end]
            for who in named:
                if isinstance(who, str) and who != "goal" and who not in self.tracks.paths:
                    raise SystemExit(f"Unknown player in an annotation: {who}")

    # ---- places
    def ground(self, p, z=0.):
        """Pitch metres (corner at the origin) -> Blender."""
        p = np.asarray(p, float)
        return np.concatenate([p - [self.length / 2, self.width / 2], np.broadcast_to(z, p.shape[:-1])[..., None]], -1)

    def seen(self, who):
        """Where the player stands in the picture: a kicker can be a metre away from the recorded path."""
        x, _, z = self.frame["people"][who]
        return np.array([x + self.length / 2, self.width / 2 - z])

    def place(self, what, measured=False):
        """A player, a point [x, y], or the middle of a group of players."""
        if isinstance(what, str):
            return self.tracks.at(what, self.frame["t"]) if measured else self.seen(what)
        if isinstance(what[0], str):
            return np.mean([self.place(w, measured) for w in what], 0)
        return np.asarray(what, float)

    # ---- drawing tools
    def thickness(self, *points):
        """Readable from the stand without covering the pitch in a close-up."""
        d = np.linalg.norm(self.ground(np.mean(points, 0)) - self.camera.eye)
        return float(np.clip(.0085 * d, .07, .6))

    def layer(self):
        return np.zeros((H * FINE, W * FINE), "u1")

    def fill(self, layer, polygon, value=255):
        polygon = self.camera.visible_part(polygon)
        if len(polygon) > 2:
            pixels = np.clip(self.camera.project(polygon) * FINE, -20000, 20000)
            cv2.fillPoly(layer, [np.round(pixels * 16).astype("i4")], int(value), shift=4)

    def ribbon(self, layer, path, width, dashed=False, fade=0., period=None):
        """A strip along a path (n, 3). fade: how transparent the first end is."""
        step = np.diff(path, axis=0)
        length = np.linalg.norm(step, axis=1)
        along = np.r_[0, np.cumsum(length)]
        flat = np.ptp(path[:, 2]) < .01
        across = np.cross(step, [0, 0, 1.] if flat else self.camera.eye - path[:-1])       # in the air, turned towards us
        across /= np.maximum(np.linalg.norm(across, axis=1), 1e-9)[:, None]
        across = np.vstack([across[:1], (across[1:] + across[:-1]) / 2, across[-1:]]) * width / 2
        period = period or 5 * width
        for k in range(len(step)):
            if dashed and along[k] % period > .6 * period:
                continue
            value = 255 * (1 - fade * (1 - along[k] / along[-1]) ** 1.5)
            self.fill(layer, [path[k] - across[k], path[k] + across[k], path[k + 1] + across[k + 1], path[k + 1] - across[k + 1]], value)

    def disc(self, layer, centre, radius, value=255, hole=0.):
        a = np.linspace(0, 2 * np.pi, 65)[:-1]
        circle = np.column_stack([np.cos(a), np.sin(a)])
        self.fill(layer, self.ground(centre + radius * circle), value)
        if hole:
            self.fill(layer, self.ground(centre + hole * circle), 0)

    def paint(self, layer, colour, opacity=.95, on_grass=True, shadow=.45):
        """Lay a shape over the picture: a soft dark edge, then the colour."""
        x, y, w, h = cv2.boundingRect(cv2.resize(layer, (W // 4, H // 4), interpolation=cv2.INTER_AREA))
        if not w:
            return
        x0, y0, x1, y1 = max(0, 4 * x - 24), max(0, 4 * y - 24), min(W, 4 * (x + w) + 24), min(H, 4 * (y + h) + 24)
        area = np.s_[y0:y1, x0:x1]
        a = cv2.resize(layer[y0 * FINE:y1 * FINE, x0 * FINE:x1 * FINE], (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA).astype("f4") / 255
        clear = 1 - self.mask[area].astype("f4") / 255 if on_grass else 1.
        picture = self.picture[area].astype("f4")
        if shadow:
            picture *= (1 - shadow * opacity * cv2.GaussianBlur(a, (0, 0), 5) * clear)[..., None]
        a = (a * clear * opacity)[..., None]
        paint = np.array(rgb(colour), "f4")
        if on_grass:                                                             # keep the texture of the grass under the paint
            light = picture.mean(2) + 4
            paint = np.clip(light / cv2.GaussianBlur(light, (0, 0), 9), .75, 1.2)[..., None] * paint
        self.picture[area] = np.clip(picture * (1 - a) + paint * a, 0, 255).astype("u1")

    def label(self, a, text, spot, age, opacity):
        self.labels.append((text, self.camera.project(spot) + a.get("shift", (0, 0)), a.get("color", DEFAULT[a["draw"]]), age, opacity, a.get("below", False)))

    def write_labels(self):
        """Numbers and names, always on top and always the same size."""
        picture = Image.fromarray(self.picture)
        size = 70
        for text, (x, y), colour, age, opacity, below in self.labels:
            u = age / .3
            if u <= 0 or not (-200 < x < W + 200 and -200 < y < H + 200):
                continue
            pop = 1 if u >= 1 else 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2   # grows a little too much, then settles
            font = ImageFont.truetype(FONT, 2 * size)
            left, top, right, bottom = font.getbbox(text, anchor="ls")
            w, h, pad, tip = right - left, int(1.9 * size), size // 2, size // 3
            card = Image.new("RGBA", (w + 2 * pad, h + 2 * tip + 8), (*rgb(colour), 0))
            pen = ImageDraw.Draw(card)
            box, middle = h + tip // 2, card.width / 2
            pen.rounded_rectangle((0, 0, card.width - 1, box), size // 3, (*rgb(colour), 255))
            pen.polygon([(middle - tip, box - 1), (middle + tip, box - 1), (middle, card.height - 2)], (*rgb(colour), 255))
            if below:
                card = card.transpose(Image.FLIP_TOP_BOTTOM)
            dark = np.dot(rgb(colour), (.3, .59, .11)) > 140
            ImageDraw.Draw(card).text((middle, (card.height - box / 2 if below else box / 2) + .7 * size), text, (12, 16, 24, 255) if dark else (255, 255, 255, 255), font, "ms")      # capitals are 1.4 x size high
            card = card.resize((max(1, round(card.width / 2 * pop)), max(1, round(card.height / 2 * pop))), Image.LANCZOS)
            if opacity < 1:
                card.putalpha(card.getchannel("A").point(lambda v, k=opacity: int(v * k)))
            x = np.clip(x, card.width / 2 + 24, W - card.width / 2 - 24)
            top = np.clip(y if below else y - card.height, 24, H - card.height - 24)
            picture.paste(card, (round(x - card.width / 2), round(top)), card)
        self.picture = np.asarray(picture).copy()

    # ---- the five annotations. u: how far it has appeared (0 to 1). o: opacity. age: seconds since the start.
    def path(self, a):
        if "path" in a:                                                          # where the ball or a player really goes
            first, last = a["path"]["between"]
            return np.array([self.tracks.at(a["path"]["of"], t) for t in np.linspace(first, last, 60)])
        start, end = self.place(a["from"]), self.place(a["to"])
        bend = a.get("curve", 0) * np.array([start[1] - end[1], end[0] - start[0]])
        u = np.linspace(0, 1, 60)[:, None]
        return (1 - u) ** 2 * start + 2 * u * (1 - u) * ((start + end) / 2 + bend) + u ** 2 * end

    def arrow(self, a, u, o, age):
        line = self.path(a)
        along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]
        gaps = [.9 if isinstance(a.get(k), str) else 0 for k in ("from", "to")]  # do not start under the player's feet
        first, last = gaps[0], along[-1] - gaps[1]
        if last - first < .5:
            return
        point = lambda s: np.stack([np.interp(s, along, line[:, 0]), np.interp(s, along, line[:, 1])], -1)
        width = a.get("width") or self.thickness(line.mean(0))
        head = min(3.2 * width, .5 * (last - first))
        reach = first + max(head, u * (last - first))
        rise = lambda s: 4 * a.get("height", 0) * (s - first) * (last - s) / (last - first) ** 2
        s = np.linspace(first, reach - .9 * head, max(8, int((reach - first) / (.4 * width))))
        body, tip = self.ground(point(s), rise(s)), self.ground(point(np.array([reach - head, reach])), rise(np.array([reach - head, reach])))
        flying = a.get("height", 0) > 0
        if flying:                                                               # its shadow tells how high it is
            shade = self.layer()
            self.ribbon(shade, body * [1, 1, 0], width)
            self.paint(shade, "#000000", .35 * o, shadow=0)
        side = np.cross(tip[1] - tip[0], self.camera.eye - tip[0] if flying else [0, 0, 1.])
        side *= 1.35 * width / np.linalg.norm(side)
        shape = self.layer()
        self.ribbon(shape, body, width, a.get("dashed", False), fade=.75)
        self.fill(shape, [tip[0] - side, tip[1], tip[0] + side])
        self.paint(shape, a.get("color", DEFAULT[a["draw"]]), o, on_grass=not flying)
        if a.get("label"):
            self.label(a, a["label"], self.ground(point(np.array((first + last) / 2)), rise((first + last) / 2) + .3), age - APPEAR, o)

    def line(self, a, u, o, age):
        """Through several players, from the near side to the far side."""
        points = np.array(sorted((self.seen(w) for w in a["players"]), key=lambda p: p[1]))
        shape, width = self.layer(), self.thickness(points.mean(0))
        along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))]
        s = np.linspace(0, max(.01, u) * along[-1], 80)
        self.ribbon(shape, self.ground(np.stack([np.interp(s, along, points[:, 0]), np.interp(s, along, points[:, 1])], -1)), .8 * width, a.get("dashed", False))
        for p, d in zip(points, along):
            if d <= s[-1] + .01:
                self.disc(shape, p, 1.5 * width)
        self.paint(shape, a.get("color", DEFAULT[a["draw"]]), o)

    def measure(self, a, u, o, age):
        """A distance in metres. Between groups, or to the goal line, it is measured along the pitch."""
        ends, values = [], []
        along_pitch = a["to"] == "goal" or any(isinstance(a[k], list) and isinstance(a[k][0], str) for k in ("from", "to"))
        for measured in (False, True):
            start = self.place(a["from"], measured)
            if a["to"] == "goal":
                end = np.array([self.length if start[0] > self.length / 2 else 0., start[1]])
            else:
                end = self.place(a["to"], measured)
            if along_pitch:
                start, end = np.array([start[0], a.get("y", start[1])]), np.array([end[0], a.get("y", start[1])])
            ends.append((start, end))
            values.append(np.linalg.norm(end - start))
        (start, end), value = ends[0], values[1]
        now, width = start + (end - start) * u, .7 * self.thickness(start, end)
        shape, colour = self.layer(), a.get("color", DEFAULT[a["draw"]])
        if np.linalg.norm(now - start) > .05:
            self.ribbon(shape, self.ground(np.linspace(start, now, 40)), width, a.get("dashed", False))
            across = np.array([start[1] - end[1], end[0] - start[0]]) / max(np.linalg.norm(end - start), 1e-6)
            across *= 2. if along_pitch else min(2.2 * width, .2 * np.linalg.norm(now - start))      # wide for a group: its average level
            for p in (start, now):
                self.ribbon(shape, self.ground(np.array([p - across, p + across])), width)
        self.paint(shape, colour, o)
        text = a.get("label", "{distance} m").format(distance=round(value * u))
        self.label(a, text, self.ground((start + end) / 2, -.25 if a.get("below") else .25), age - .1, o)

    def zone(self, a, u, o, age):
        if "center" in a:
            t = np.linspace(0, 2 * np.pi, 73)[:-1]
            corners = np.asarray(a["center"]) + a["radius"] * np.column_stack([np.cos(t), np.sin(t)])
        elif "players" in a:                                                     # a rubber band around the players
            around = np.array([[np.cos(t), np.sin(t)] for t in np.linspace(0, 2 * np.pi, 13)[:-1]]) * a.get("margin", 1.)
            cloud = np.concatenate([self.seen(w) + around for w in a["players"]]).astype("f4")
            corners = cv2.convexHull(cloud)[:, 0].astype(float)
        else:
            corners = np.asarray(a["points"], float)
        colour, inside, edge = a.get("color", DEFAULT[a["draw"]]), self.layer(), self.layer()
        self.fill(inside, self.ground(corners))
        self.paint(inside, colour, .30 * u * o, shadow=0)
        closed = np.vstack([corners, corners[:1]])
        along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(closed, axis=0), axis=1))]
        s = np.linspace(0, along[-1] * max(.01, u), max(40, int(along[-1] / .25)))
        width = .55 * self.thickness(corners.mean(0))
        self.ribbon(edge, self.ground(np.stack([np.interp(s, along, closed[:, 0]), np.interp(s, along, closed[:, 1])], -1)), width, dashed=True, period=7 * width)
        self.paint(edge, colour, o)
        if a.get("label"):
            self.label(a, a["label"], self.ground(corners.mean(0), .2), age - APPEAR, o)

    def ring(self, a, u, o, age):
        who, colour = a["player"], a.get("color", DEFAULT[a["draw"]])
        centre, width = self.seen(who), self.thickness(self.seen(who))
        radius = (.62 + .9 * width) * (.6 + .4 * u) * (1 + .03 * np.sin(5 * age))
        shape, inside = self.layer(), self.layer()
        self.disc(inside, centre, radius)
        self.disc(shape, centre, radius, hole=radius - .55 * width)
        self.paint(inside, colour, .25 * u * o, shadow=0)
        self.paint(shape, colour, u * o)
        if a.get("label"):
            text = a["label"].format(speed=round(self.tracks.speed(who, self.frame["t"])))
            self.label(a, text, self.ground(centre, -.3 if a.get("below") else 2.05), age - .2, o)

    # ---- one picture
    def draw(self, picture, i, source):
        """picture: finished, 1080x1920. i: its place in the clip. source: the computed picture it shows."""
        clock, self.frame = i / self.fps, self.dump.frames[source]
        active = [a for a in self.annotations if a.get("start", 0) <= clock < a.get("end", 1e9)]
        if not active:
            return picture
        if self.known[0] != source:
            self.known = (source, np.asarray(Image.open(self.masks / f"{source:05d}.png")))
        self.mask, self.camera, self.labels = self.known[1], Camera(self.frame), []
        self.picture = np.asarray(picture).copy()
        for a in sorted(active, key=lambda a: (a.get("height", 0) > 0, [*DEFAULT].index(a["draw"]))):
            age = clock - a.get("start", 0)
            opacity = min(1., (a.get("end", 1e9) - clock) / VANISH)
            getattr(self, a["draw"])(a, ease((age + 1 / self.fps) / a.get("appear", APPEAR)), opacity, age)
        self.write_labels()
        return Image.fromarray(self.picture)


def save_masks(folder, wanted):
    """Outline of the players for the given pictures, computed once."""
    dump, masks = Dump(folder), Path(folder) / "masks"
    masks.mkdir(exist_ok=True)
    for i in wanted:
        if not (masks / f"{i:05d}.png").exists():
            Image.fromarray(silhouettes(dump, i)).save(masks / f"{i:05d}.png")


def read_replay(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))
