"""Put the computed shots together: voice, subtitles, figures, score, small map, sound.

    python render/montage.py render/videos/porro-montage.json --shots videos/porro --voice videos/porro/voice
    python render/montage.py render/videos/porro-montage.json --at 12.5 40       (stills, to check)

The file says which shot is seen when. It starts from the MP4 files made by
render/video.py, so changing a text or the rhythm takes a minute or two, not a
new computation. Writes two videos: with the voice, and "-sans-voix" without
it, to record another one on top.
The format is described in render/README.md.
"""
import argparse
from bisect import bisect_right
from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess

import cv2
import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from annotate import FONT, H, W, read_replay, rgb
import sound

FPS = 25
SUBTITLE_Y, DARK = 1400, (12, 16, 24)
KITS = {"home": (52, 112, 255), "away": (250, 244, 232)}


# ---- text ------------------------------------------------------------------

@lru_cache(maxsize=512)
def lettering(text, size, colour="white", card=None, outline=True):
    """Words as a small transparent picture. *word* is written in yellow; card: colour of a box behind."""
    font = ImageFont.truetype(FONT, size)
    pieces = [(p.strip("*"), rgb("yellow") if p.startswith("*") else rgb(colour)) for p in re.findall(r"\*[^*]+\*|[^*]+", text)]
    edge = max(2, size // 11) if outline and not card else 0
    width, pad = round(sum(font.getlength(p) for p, _ in pieces)), size // 3 if card else edge + 4
    rise, fall = font.getmetrics()
    picture = Image.new("RGBA", (width + 2 * pad, rise + fall + (0 if card else 2 * edge)), (0, 0, 0, 0))
    pen, x = ImageDraw.Draw(picture), pad
    if card:
        pen.rounded_rectangle((0, 0, picture.width - 1, picture.height - 1), size // 5, (*rgb(card), 255))
    for part, fill in pieces:
        pen.text((x, rise + edge), part, (*fill, 255), font, "ls", stroke_width=edge, stroke_fill=(*DARK, 255))
        x += font.getlength(part)
    return np.asarray(picture)


def paste(frame, picture, x, y, scale=1., opacity=1.):
    """Lay a transparent picture on the frame, centred on x, y."""
    if scale < .02:        # nothing to see yet: the first picture of a "pop"
        return
    if scale != 1:
        picture = cv2.resize(picture, None, fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR)
    h, w = picture.shape[:2]
    x0, y0 = round(x - w / 2), round(y - h / 2)
    a, b, c, d = max(0, -x0), max(0, -y0), min(w, W - x0), min(h, H - y0)
    if c <= a or d <= b:
        return
    part, under = picture[b:d, a:c], frame[y0 + b:y0 + d, x0 + a:x0 + c]
    alpha = part[..., 3:].astype("u2") if opacity >= 1 else (part[..., 3:] * opacity).astype("u2")
    under[:] = (part[..., :3] * alpha + under * (255 - alpha) + 127) // 255


def pop(age, seconds=.24):
    """Size of something that appears: it grows a little too much, then settles."""
    u = min(1, max(0, age / seconds))
    return 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2


# ---- subtitles -------------------------------------------------------------

def reading_time(text):
    return sum(4 if c.isdigit() else 1 for c in text if c.isalnum()) + .1


def cut_evenly(phrase, longest=20):
    """As few groups of words as possible, none too long, all about the same length."""
    words = re.findall(r"\*[^*]+\*\S*|\S+", phrase)
    size = [len(w.replace("*", "")) + 1 for w in words]
    best = [(0, 0, 0)] + [(1e9, 0, 0)] * len(words)              # (groups, unevenness, where the last group starts)
    for end in range(1, len(words) + 1):
        for start in range(end):
            total = sum(size[start:end]) - 1
            if total <= longest or end - start == 1:
                best[end] = min(best[end], (best[start][0] + 1, best[start][1] + total ** 2, start))
    groups, end = [], len(words)
    while end:
        start = best[end][2]
        groups.insert(0, " ".join(words[start:end]))
        end = start
    return groups


def subtitles(text, voice, cues=None):
    """A few words at a time: [(seconds, words)]. The pauses of the voice tell where each phrase starts, or cues do."""
    phrases = [p.strip() for p in re.findall(r"[^.,…!?:]+[.,…!?:]*", text) if re.search(r"\w", p)]
    weights = np.array([reading_time(p) for p in phrases])
    level = sound.loudness(voice, .05)
    quiet = level < .08 * np.percentile(level, 95)
    first, last = np.flatnonzero(~quiet)[[0, -1]] / sound.RATE
    edges = np.flatnonzero(np.diff(np.concatenate([[0], quiet.astype("i1"), [0]]))) / sound.RATE
    pauses = []
    for a, b in zip(edges[::2], edges[1::2]):
        if a > first and b < last:
            if pauses and a - pauses[-1][1] < .14:               # a breath or a last consonant does not cut a pause in two
                a = pauses.pop()[0]
            pauses.append((a, b, 0))
    pauses = [p for p in pauses if p[1] - p[0] > .035]
    # Which pauses are the ends of phrases? The ones that agree best with the
    # length of the text, counting only the time spent speaking. If there was no
    # pause there, the text alone decides.
    silent = np.zeros(len(voice), bool)
    for a, b, _ in pauses:
        silent[int(a * sound.RATE):int(b * sound.RATE)] = True
    silent[:int(first * sound.RATE)] = silent[int(last * sound.RATE):] = True
    spoken = np.cumsum(~silent) / sound.RATE
    guess = np.cumsum(weights)[:-1] / weights.sum() * spoken[-1]
    moments = np.searchsorted(spoken, guess) / sound.RATE
    pauses = sorted(pauses + [(m, m, .4) for m in moments])
    when = [0.] + [spoken[min(len(spoken) - 1, int(a * sound.RATE))] for a, _, _ in pauses] + [spoken[-1]]
    expected = weights / weights.sum() * spoken[-1]
    best = {0: (0., [])}                                         # pause where the phrases so far end: (cost, pauses chosen)
    for i, length in enumerate(expected):
        last_one, after = i == len(expected) - 1, {}
        for k, (cost, chosen) in best.items():
            for j in [len(when) - 1] if last_one else range(k + 1, len(when) - 1):
                here = cost + 5 * max(0, .5 * length - (when[j] - when[k]))      # nobody says a phrase twice as fast as the others
                if not last_one:
                    start, end, doubt = pauses[j - 1]
                    here += abs(when[j] - guess[i]) - .5 * (end - start) + doubt
                if here < after.get(j, (np.inf,))[0]:
                    after[j] = here, chosen + [j - 1]
        best = after
    chosen = [pauses[j] for j in min(best.values())[1][:-1]]
    if cues:
        chosen = [(c, c) for c in cues[1:]]
    out = []
    for phrase, start, end in zip(phrases, [first] + [p[1] for p in chosen], [p[0] for p in chosen] + [last]):
        groups = cut_evenly(phrase)
        share = np.concatenate([[0], np.cumsum([reading_time(g) for g in groups])])
        out += [(start + s / share[-1] * (end - start), g.rstrip(".,…: ")) for s, g in zip(share, groups)]
    return out, last


# ---- the shots -------------------------------------------------------------

class Shot:
    """An MP4, read picture by picture, in any order."""
    def __init__(self, path):
        if not path.exists():
            raise SystemExit(f"{path} is missing: compute it with render/video.py")
        self.film, self.next, self.picture = cv2.VideoCapture(str(path)), 0, None
        self.length = int(self.film.get(cv2.CAP_PROP_FRAME_COUNT))

    def at(self, seconds):
        i = min(self.length - 1, max(0, round(seconds * FPS)))
        if i == self.next - 1:
            return self.picture
        if not self.next <= i < self.next + 12:
            self.film.set(cv2.CAP_PROP_POS_FRAMES, i)
            self.next = i
        while self.next <= i:
            ok, picture = self.film.read()
            if ok:
                self.picture = cv2.cvtColor(picture, cv2.COLOR_BGR2RGB)
            self.next += 1
        return self.picture


def frame_at(shot, clip, t):
    """The picture of the shot, with the zoom."""
    speed = clip.get("speed", 1)
    picture = shot.at(clip.get("from", 0) + t * speed)
    a, b = clip.get("zoom", (1, 1))
    u = min(1, t / clip["length"])
    zoom = a + (b - a) * (u if a != 1 and b != 1 else u * u * (3 - 2 * u))
    if clip.get("punch") and t < .2:
        zoom *= 1 + .14 * (1 - t / .2) ** 2
    if zoom <= 1.0005:
        return picture.copy()
    x, y = clip.get("focus", (.5, .5))
    return cv2.warpAffine(picture, np.float32([[zoom, 0, (1 - zoom) * x * W], [0, zoom, (1 - zoom) * y * H]]), (W, H), flags=cv2.INTER_LINEAR)


def look(frame, clip, t):
    kind = clip.get("look")
    if kind == "dark":
        small = cv2.resize(frame, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
        small = cv2.GaussianBlur(small, (0, 0), 1 + 4 * min(1, t / .5))
        frame = cv2.convertScaleAbs(cv2.resize(small, (W, H), interpolation=cv2.INTER_LINEAR), alpha=1 - .62 * min(1, t / .5))
    if kind == "rewind":                                          # like an old tape: stripes, and colours that slip
        frame[..., 0] = np.roll(frame[..., 0], 9, 1)
        frame[..., 2] = np.roll(frame[..., 2], -9, 1)
        frame[::6] = frame[::6] // 2
        top = int((t * 1.7 % 1) * H)
        frame[top:top + 90] = cv2.add(np.roll(frame[top:top + 90], 60, 1), 35)
    for flash in clip.get("flash", []):
        if 0 <= t - flash < .2:
            frame = cv2.addWeighted(frame, 1, np.full_like(frame, 255), .85 * (1 - (t - flash) / .2) ** 2, 0)
    return frame


# ---- information on the screen ---------------------------------------------

class SmallMap:
    """The 22 players seen from above, attack upwards, like the camera behind the team."""
    WIDTH, MARGIN = 236, 12

    def __init__(self, replay):
        self.frames, self.k = replay["frames"], (self.WIDTH - 2 * self.MARGIN) / 68
        self.times = [f["t"] for f in self.frames]
        height = round(105 * self.k) + 2 * self.MARGIN
        base = np.zeros((height, self.WIDTH, 4), "u1")
        base[..., :3], base[..., 3] = (16, 48, 30), 225
        for a, b in (((0, 0), (105, 68)), ((0, 13.84), (16.5, 54.16)), ((88.5, 13.84), (105, 54.16)), ((52.5, 0), (52.5, 68))):
            cv2.rectangle(base, self.place(*a), self.place(*b), (200, 220, 208, 255), 1, cv2.LINE_AA)
        cv2.circle(base, self.place(52.5, 34), round(9.15 * self.k), (200, 220, 208, 255), 1, cv2.LINE_AA)
        self.base = base

    def place(self, x, y):
        return round(self.MARGIN + (68 - y) * self.k), round(self.MARGIN + (105 - x) * self.k)

    def draw(self, t):
        i = min(max(bisect_right(self.times, t) - 1, 0), len(self.frames) - 2)
        a, b = self.frames[i], self.frames[i + 1]
        u, picture = min(1, max(0, (t - a["t"]) / (b["t"] - a["t"]))), self.base.copy()
        after = {p["id"]: p for p in b["players"]}
        for p in a["players"]:
            q = after.get(p["id"], p)
            spot = self.place(p["x"] + u * (q["x"] - p["x"]), p["y"] + u * (q["y"] - p["y"]))
            cv2.circle(picture, spot, 7, (*DARK, 255), -1, cv2.LINE_AA)
            cv2.circle(picture, spot, 5, (*KITS[p["team"]], 255), -1, cv2.LINE_AA)
        cv2.circle(picture, self.place(*(np.array(a["ball"][:2]) * (1 - u) + np.array(b["ball"][:2]) * u)), 5, (255, 138, 31, 255), -1, cv2.LINE_AA)
        return picture


@lru_cache(maxsize=8)
def scoreboard(teams, score, minute):
    size, tall = 50, 74
    font = ImageFont.truetype(FONT, size)
    boxes = [(teams[0], (24, 58, 158), 112), (score, (12, 16, 24), 128), (teams[1], (178, 24, 44), 112), (minute, (255, 255, 255), 92)]
    picture = Image.new("RGBA", (sum(b[2] for b in boxes), tall), (0, 0, 0, 0))
    pen, x = ImageDraw.Draw(picture), 0
    for text, fill, width in boxes:
        pen.rectangle((x, 0, x + width - 1, tall), (*fill, 240))
        pen.text((x + width / 2, tall / 2 + 1), text, (*DARK, 255) if fill[0] == 255 else (255, 255, 255, 255), font, "mm")
        x += width
    return np.asarray(picture)


def information(frame, clip, t, video, small_map):
    age = t if clip.get("score_appears") else 1
    if clip.get("score"):
        score = [s for at, s in clip["score"] if at <= t][-1]
        changed = max(at for at, _ in clip["score"] if at <= t)
        paste(frame, scoreboard(tuple(video["teams"]), score, video["minute"]), W / 2, 200, pop(t - changed) if changed else pop(age))
    if clip.get("map") and small_map:
        m = clip["map"]
        paste(frame, small_map.draw(min(m["from"] + t * m.get("speed", 1), m.get("to", 1e9))), W - 40 - SmallMap.WIDTH / 2, 470)
    if clip.get("chrono"):
        c = clip["chrono"]
        now = min(c["from"] + t * c.get("speed", 1), c["to"])
        paste(frame, lettering(f"{now:.0f} s", 92, "white"), 170, 570)
    if clip.get("counter"):
        c = clip["counter"]
        n = sum(at <= t for at in c["times"])
        if n:
            paste(frame, lettering(str(n), 210, "orange"), 170, 330, pop(t - sorted(c["times"])[n - 1], .2))
            paste(frame, lettering(c["label"] if n > 1 else c["label"].rstrip("S"), 58, "white"), 170, 455)
    if clip.get("badge"):
        paste(frame, lettering(clip["badge"], 74, "white", card="#0c1018"), 130, 320)
    for a in clip.get("texts", []):
        since = t - a["at"]
        if since < 0 or t > a.get("until", 1e9):
            continue
        text = a["text"]
        if "count" in a:                                          # a number that runs up to its value
            u = min(1, since / a.get("runs", .9))
            text = text.replace("#", str(round(a["count"] * (1 - (1 - u) ** 3))))
        paste(frame, lettering(text, a.get("size", 90), a.get("color", "white"), a.get("card")), a.get("x", W / 2), a["y"], max(.05, pop(since)), min(1, since / .1 + .2))


# ---- assembly --------------------------------------------------------------

def track(video, clips, voices, total):
    """The whole sound: (with the voice, without it)."""
    n = int((total + .1) * sound.RATE)
    voice, effects, band = np.zeros(n), np.zeros(n), np.ones(n)

    def add(where, what, at, strength=1.):
        a = int(at * sound.RATE)
        what = what[:max(0, n - a)]
        where[a:a + len(what)] += strength * what
    for clip in clips:
        for name, at in clip.get("voice", []):
            add(voice, voices[name], clip["start"] + at)
        for name, at, *strength in clip.get("sounds", []):
            add(effects, sound.EFFECTS[name](), clip["start"] + at, *strength)
        if clip.get("music") is False:
            band[int(clip["start"] * sound.RATE):int((clip["start"] + clip["length"]) * sound.RATE)] = 0
    smooth = int(.25 * sound.RATE)
    band = np.convolve(band[::100], np.ones(smooth // 100) / (smooth // 100), "same").repeat(100)[:n]
    seconds = n / sound.RATE + .1
    background = sound.music(seconds)[:n] * band + sound.crowd(seconds)[:n]
    fade = np.clip((n - np.arange(n)) / (.8 * sound.RATE), 0, 1)
    lower = 1 - .62 * np.clip(sound.loudness(voice, .3) / .05, 0, 1)      # quieter while someone speaks
    return [(np.tanh(1.1 * (v + .8 * effects + g * background)) * fade).astype("f4") for v, g in ((voice, lower), (0 * voice, 1.))]


def main(args):
    video = json.loads(args.montage.read_text(encoding="utf-8"))
    name = args.montage.stem
    folder = args.shots or Path("videos") / name.replace("-montage", "")
    voice_folder = args.voice or folder / "voice"
    small_map = SmallMap(read_replay((args.montage.parent / video["replay"]).resolve())) if "replay" in video else None
    clips, now, words, voices = video["clips"], 0., [], {}
    cues = voice_folder / "cues.json"                            # when the pauses are not enough: {"06a": [seconds where each phrase starts]}
    cues = json.loads(cues.read_text(encoding="utf-8")) if cues.exists() else {}
    for clip in clips:
        clip["length"] = round(clip["length"] * FPS) / FPS
        clip["start"], now = now, now + clip["length"]
        for line, at in clip.get("voice", []):
            file = next(voice_folder.glob(f"{line}.*"), None)
            if not file:
                raise SystemExit(f"No recording {line}.* in {voice_folder}")
            voices[line] = sound.read(file)
            groups, end = subtitles(video["lines"][line], voices[line], cues.get(line))
            times = [clip["start"] + at + s for s, _ in groups] + [clip["start"] + at + end + .15]
            words += [(times[i], times[i + 1], text) for i, (_, text) in enumerate(groups)]
            if clip["start"] + at + end > now + .02 and not args.at:
                print(f"  line {line} ends {clip['start'] + at + end - now:.2f} s after its picture")
    words.sort()
    print(f"{len(clips)} clips, {now:.1f} s")
    shots = {s: Shot(folder / f"{s}.mp4") for s in {c["shot"] for c in clips}}

    def picture(i):
        time = i / FPS
        clip = next(c for c in reversed(clips) if c["start"] <= time + 1e-6)
        t = max(0., time - clip["start"])        # the sum of the lengths is not exact
        frame = look(frame_at(shots[clip["shot"]], clip, t), clip, t)
        information(frame, clip, t, video, small_map)
        for start, end, text in words:
            if start <= time < end:
                paste(frame, lettering(text, 104), W / 2, clip.get("subtitles", SUBTITLE_Y), max(.8, pop(time - start, .14)))
        return frame

    args.output.mkdir(parents=True, exist_ok=True)
    if args.at:
        for t in args.at:
            Image.fromarray(picture(round(t * FPS))).save(args.output / f"{name}-{t:g}.jpg", quality=92)
        return
    ffmpeg, silent = imageio_ffmpeg.get_ffmpeg_exe(), args.output / f"{name}.silent.mp4"
    writer = subprocess.Popen([ffmpeg, "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-framerate", str(FPS), "-i", "-",
                               "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", str(silent)], stdin=subprocess.PIPE)
    for i in range(round(now * FPS)):
        writer.stdin.write(picture(i).tobytes())
    writer.stdin.close()
    if writer.wait() != 0:
        raise RuntimeError("ffmpeg could not encode the video")
    for mix, suffix in zip(track(video, clips, voices, now), ("", "-sans-voix")):
        output = args.output / f"{name}{suffix}.mp4"
        subprocess.run([ffmpeg, "-y", "-loglevel", "error", "-i", str(silent), "-f", "f32le", "-ar", str(sound.RATE), "-ac", "1", "-i", "-", "-map", "0:v", "-map", "1:a", "-c:v", "copy",
                        "-af", "loudnorm=I=-15:TP=-1.5:LRA=11", "-ar", str(sound.RATE), "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", str(output)], input=mix.tobytes(), check=True)
        print(f"{output} written")
    silent.unlink()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("montage", type=Path, help="The list of clips (JSON)")
    parser.add_argument("--shots", type=Path, help="Folder with the MP4 files of render/video.py (default: videos/<name>)")
    parser.add_argument("--voice", type=Path, help="Folder with one recording per line: 01.wav, 02.m4a... (default: <shots>/voice)")
    parser.add_argument("--at", type=float, nargs="+", help="Only stills, at these seconds of the video")
    parser.add_argument("-o", "--output", type=Path, default=Path("videos"), help="Folder of the result")
    main(parser.parse_args())
