"""Generate an invented 9-second counter-attack in the foot3d replay.json format.

Each player follows a few hand-placed waypoints (t, x, y). The ball is either
at a player's feet or flying between two points. We sample everything every
0.2 s so the engine only has to interpolate linearly between frames.
"""
import json

STEP = 0.2
DURATION = 9.0

# Home attacks towards x = 105. Away attacks towards x = 0.
WAYPOINTS = {
    # --- home (blue) ---
    "H1":  [(0, 4, 34), (3, 9, 34), (9, 14, 34)],
    "H2":  [(0, 22, 12), (2, 24, 13), (6, 42, 14), (9, 46, 15)],
    "H3":  [(0, 24, 56), (2, 26, 55), (6, 46, 54), (9, 50, 52)],
    "H4":  [(0, 24, 37), (0.8, 27.2, 39.3), (1.4, 28.5, 39), (6, 40, 37), (9, 44, 36)],
    "H5":  [(0, 20, 28), (2, 23, 29), (9, 38, 31)],
    "H6":  [(0, 32, 32), (1, 33, 31), (6.4, 58, 34), (9, 63, 34)],
    "H8":  [(0, 38, 24), (1.6, 37, 28), (2.2, 38.2, 29.3), (6.4, 62, 32), (9, 70, 33)],
    "H10": [(0, 36, 46), (1, 38, 45), (6.4, 79, 43), (7.2, 84, 41), (9, 93, 28)],
    "H7":  [(0, 45, 10), (1, 47, 11), (6.4, 85, 19), (7.2, 89, 21), (9, 96, 20)],
    "H9":  [(0, 50, 30), (2.2, 56, 32), (4.6, 75, 36), (6.4, 89, 37), (7.0, 91.5, 35), (9, 97, 18)],
    "H11": [(0, 48, 58), (0.8, 49, 58.5), (2.2, 54, 59), (3.6, 65.6, 57.2), (5.8, 83.6, 50.4), (7.0, 88, 46), (9, 95, 24)],
    # --- away (red) ---
    "A1":  [(0, 100, 34), (5.8, 101.5, 35), (6.4, 102.6, 35.6), (7.0, 104.2, 32.6), (9, 104.4, 32.4)],
    "A2":  [(0, 40, 62), (1.5, 46, 61), (4.0, 61, 57), (5.8, 79.5, 51.5), (7.0, 86, 46), (9, 89, 42)],
    "A3":  [(0, 52, 10), (1.5, 56, 11), (6.4, 80, 22), (7.2, 84, 26), (9, 86, 28)],
    "A4":  [(0, 58, 26), (1.2, 60, 27), (4.6, 76, 33), (6.4, 87.6, 34.6), (7.0, 90, 35), (9, 92, 34)],
    "A5":  [(0, 60, 38), (1.2, 62, 39), (6.4, 85, 42), (7.0, 88, 41), (9, 90, 40)],
    "A6":  [(0, 45, 34), (1.0, 44, 35), (6.4, 70, 37), (9, 77, 37)],
    "A8":  [(0, 35, 50), (1.0, 34, 49), (6.4, 58, 46), (9, 63, 45)],
    "A10": [(0, 31, 41), (0.8, 28.4, 40.2), (1.2, 28.6, 40.4), (6.4, 50, 40), (9, 54, 40)],
    "A7":  [(0, 30, 60), (1.0, 31, 59), (6.4, 52, 56), (9, 56, 55)],
    "A11": [(0, 30, 14), (1.0, 31, 15), (6.4, 50, 20), (9, 55, 21)],
    "A9":  [(0, 26, 30), (1.0, 27, 31), (6.4, 46, 32), (9, 50, 32)],
}

# Ball phases, in order. "carry": the ball stays just ahead of a player.
# "fly": the ball goes from a to b, with a parabolic height peaking at `peak`.
BALL = [
    ("carry", 0.0, 0.8, "A10"),
    ("fly",   0.8, 1.6, (27.7, 39.5, 0), (37.2, 28.4, 0), 0.0),   # H4 wins it, pass to H8
    ("carry", 1.6, 2.2, "H8"),
    ("fly",   2.2, 3.6, (38.6, 29.6, 0), (65.9, 57.0, 0), 7.0),   # long diagonal to H11
    ("carry", 3.6, 5.8, "H11"),
    ("fly",   5.8, 6.4, (84.0, 50.2, 0), (89.4, 37.0, 0), 0.0),   # low ball across to H9
    ("fly",   6.4, 7.0, (89.4, 37.0, 0), (105.0, 31.6, 1.1), 0.6),  # first-time shot
    ("fly",   7.0, 7.3, (105.0, 31.6, 1.1), (106.7, 31.3, 0.5), 0.0),  # into the net
    ("fly",   7.3, 7.8, (106.7, 31.3, 0.5), (106.5, 31.4, 0.0), 0.2),  # drops
    ("rest",  7.8, 9.01, (106.5, 31.4, 0.0)),
]


def lerp(a, b, u):
    return a + (b - a) * u


def player_at(pid, t):
    """Linear interpolation along the player's waypoints."""
    pts = WAYPOINTS[pid]
    if t <= pts[0][0]:
        return pts[0][1], pts[0][2]
    for (t0, x0, y0), (t1, x1, y1) in zip(pts, pts[1:]):
        if t0 <= t <= t1:
            u = (t - t0) / (t1 - t0)
            return lerp(x0, x1, u), lerp(y0, y1, u)
    return pts[-1][1], pts[-1][2]


def ball_at(t):
    for phase in BALL:
        kind, t0, t1 = phase[0], phase[1], phase[2]
        if not (t0 <= t <= t1):
            continue
        if kind == "carry":
            pid = phase[3]
            x, y = player_at(pid, t)
            nx, ny = player_at(pid, min(t + 0.1, DURATION))
            dx, dy = nx - x, ny - y
            d = (dx * dx + dy * dy) ** 0.5 or 1.0
            # ball 0.6 m in front of the player, in the running direction
            return x + 0.6 * dx / d, y + 0.6 * dy / d, 0.0
        if kind == "fly":
            a, b, peak = phase[3], phase[4], phase[5]
            u = (t - t0) / (t1 - t0)
            z = lerp(a[2], b[2], u) + peak * 4 * u * (1 - u)
            return lerp(a[0], b[0], u), lerp(a[1], b[1], u), z
        if kind == "rest":
            return phase[3]
    raise ValueError(f"no ball phase at t={t}")


def main():
    frames = []
    n = round(DURATION / STEP)
    for i in range(n + 1):
        t = round(i * STEP, 2)
        bx, by, bz = ball_at(t)
        players = []
        for pid in WAYPOINTS:
            x, y = player_at(pid, t)
            team = "home" if pid.startswith("H") else "away"
            players.append({"id": pid, "team": team, "x": round(x, 2), "y": round(y, 2)})
        frames.append({"t": t, "ball": [round(bx, 2), round(by, 2), round(bz, 2)], "players": players})

    replay = {
        "meta": {
            "title": "Contre-attaque express (action inventée)",
            "fps": 25,
            "pitch": {"length": 105, "width": 68},
        },
        "teams": {
            "home": {"name": "Bleus", "color": "#1f4ed8"},
            "away": {"name": "Rouges", "color": "#dc2626"},
        },
        "frames": frames,
        # Annotations tell the story of the action. Times are in replay seconds.
        "annotations": [
            # 1. H4 wins the ball back
            {"type": "text", "text": "H4 récupère le ballon", "start": 0.4, "end": 1.9},
            {"type": "highlight", "player": "H4", "label": "Récupération", "start": 0.4, "end": 1.9},
            # 2. The switch of play to H11, frozen at the moment of the pass
            {"type": "text", "text": "Le renversement vers l'espace libre", "start": 2.0, "end": 3.8},
            {"type": "zone", "shape": "circle", "center": [66, 56], "radius": 7, "label": "Espace libre", "start": 1.8, "end": 3.8},
            {"type": "lane", "from": "H8", "to": "H11", "start": 1.6, "end": 2.6},
            {"type": "freeze", "t": 2.2, "duration": 1.6},
            {"type": "arrow", "style": "pass", "from": [38.6, 29.6], "to": [65.9, 57.0], "curve": -0.12, "start": 1.8, "end": 3.8},
            # 3. H11 carries, H9 attacks the space, low cross and first-time finish
            {"type": "arrow", "style": "run", "from": [56.0, 32.0], "to": [89.0, 37.0], "start": 3.6, "end": 6.4},
            {"type": "arrow", "style": "run", "from": [65.9, 57.0], "to": [84.0, 50.4], "curve": 0.1, "start": 3.6, "end": 5.9},
            {"type": "text", "text": "Appel de H9, frappe en une touche", "start": 4.2, "end": 7.6},
            {"type": "highlight", "player": "H9", "label": "Finition", "start": 5.4, "end": 7.6},
            {"type": "slowmo", "start": 5.6, "end": 7.2, "rate": 0.4},
        ],
    }
    # One frame per line keeps the file readable and diff-friendly.
    body = ",\n    ".join(json.dumps(f, separators=(",", ":")) for f in frames)
    head = json.dumps({k: v for k, v in replay.items() if k not in ("frames", "annotations")}, ensure_ascii=False)[:-1]
    ann = ",\n    ".join(json.dumps(a, ensure_ascii=False) for a in replay["annotations"])
    print(head + ',\n  "frames": [\n    ' + body + '\n  ],\n  "annotations": [\n    ' + ann + "\n  ]\n}")


if __name__ == "__main__":
    main()
