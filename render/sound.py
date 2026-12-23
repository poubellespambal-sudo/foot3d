"""Sound effects and music of an edited video, made of sine waves and noise.

Everything is computed here, so there is no recording to credit and no licence
to check. Voices are read from files (any format ffmpeg knows: wav, m4a, mp3).
"""
import subprocess

import imageio_ffmpeg
import numpy as np

RATE = 48000


def read(path):
    """A mono recording, as numbers between -1 and 1, brought to the same loudness as the others."""
    raw = subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-loglevel", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(RATE), "-"], stdout=subprocess.PIPE, check=True).stdout
    sound = np.frombuffer(raw, "f4").copy()
    loud = loudness(sound, .03)
    speaking = sound[loud > .1 * loud.max()] if len(sound) else sound
    return sound * min(.16 / (np.sqrt(np.mean(speaking ** 2)) + 1e-9), .97 / (np.abs(sound).max() + 1e-9))


def loudness(sound, seconds):
    """Average level around each sample."""
    n = max(1, int(seconds * RATE))
    total = np.concatenate([[0.], np.cumsum(sound.astype("f8") ** 2)])
    ends = np.clip(np.arange(len(sound)) + n // 2, 0, len(sound))
    starts = np.clip(ends - n, 0, len(sound))
    return np.sqrt((total[ends] - total[starts]) / n)


def noise(seconds, low, high, seed=0):
    """Hiss between two frequencies: the raw material of wind, whooshes and crowds."""
    n = int(seconds * RATE)
    spectrum = np.fft.rfft(np.random.default_rng(seed).standard_normal(n))
    f = np.fft.rfftfreq(n, 1 / RATE)
    spectrum *= 1 / (1 + (low / np.maximum(f, 1)) ** 4) / (1 + (f / high) ** 4)
    out = np.fft.irfft(spectrum, n)
    return out / np.abs(out).max()


def clock(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def whoosh(seconds=.45):
    """Something passes quickly: used for a change of place, or going back in time."""
    t = clock(seconds) / seconds
    dull, bright = noise(seconds, 200, 900, 1), noise(seconds, 900, 5000, 2)
    return .5 * np.sin(np.pi * t) ** 2 * (dull * (1 - t) + bright * t)


def click():
    """An arrow or a number appears."""
    t = clock(.09)
    return .30 * np.exp(-t * 70) * (np.sin(2 * np.pi * 1250 * t) + .5 * np.sin(2 * np.pi * 2500 * t))


def boom():
    """A deep hit: a freeze-frame, a figure that matters."""
    t = clock(.9)
    fall = 2 * np.pi * np.cumsum(42 + 90 * np.exp(-t * 22)) / RATE
    return .75 * np.exp(-t * 5.5) * np.sin(fall) + .10 * np.exp(-t * 60) * noise(.9, 300, 3000, 3)


def kick():
    """A foot hits a ball."""
    t = clock(.22)
    fall = 2 * np.pi * np.cumsum(70 + 190 * np.exp(-t * 45)) / RATE
    return .8 * np.exp(-t * 26) * np.sin(fall) + .3 * np.exp(-t * 130) * noise(.22, 500, 4000, 4)


def roar(seconds=4.):
    """The stadium after a goal."""
    t = clock(seconds)
    swell = np.minimum(1, t / .35) * np.exp(-np.maximum(0, t - 1.2) / (seconds / 3))
    return .55 * swell * (noise(seconds, 350, 1500, 5) + .5 * noise(seconds, 1200, 3500, 6)) * (1 + .15 * np.sin(2 * np.pi * 5.3 * t))


def crowd(seconds):
    """The stadium in the background, never quite steady."""
    t = clock(seconds)
    waves = .75 + .15 * np.sin(2 * np.pi * t / 7.3) + .10 * np.sin(2 * np.pi * t / 3.1 + 1)
    return .06 * waves * noise(seconds, 250, 1300, 7)


def music(seconds, tempo=96):
    """A heartbeat, a low note on each bar and a quiet chord: tension, without a tune."""
    t, beat = clock(seconds), 60 / tempo
    out = np.zeros(len(t))
    for i, start in enumerate(np.arange(0, seconds, 4 * beat)):
        root = (55., 55., 43.65, 49.)[i % 4]                     # A, A, F, G
        n0, n1 = int(start * RATE), min(len(t), int((start + 4 * beat) * RATE))
        s = t[n0:n1] - start
        edge = np.minimum(1, s / .05) * np.minimum(1, (4 * beat - s) / .05).clip(0, 1)
        pulse = .35 + .65 * np.exp(-(s % (beat / 2)) * 9)
        out[n0:n1] += edge * pulse * .16 * (np.sin(2 * np.pi * root * s) + .45 * np.sin(4 * np.pi * root * s) + .2 * np.sin(6 * np.pi * root * s))
        for ratio in (4, 4 * 1.1892, 6):                         # minor chord, two octaves up
            out[n0:n1] += edge * .018 * np.sin(2 * np.pi * root * ratio * s + .8 * np.sin(2 * np.pi * .2 * s))
    for start in np.arange(0, seconds, beat):
        for delay, strength in ((0, 1.), (.17, .55)) if round(start / beat) % 2 == 0 else ():
            n0 = int((start + delay) * RATE)
            s = clock(.2)[:max(0, len(t) - n0)]
            out[n0:n0 + len(s)] += .26 * strength * np.exp(-s * 24) * np.sin(2 * np.pi * np.cumsum(48 + 60 * np.exp(-s * 40)) / RATE)
    return out


EFFECTS = {"whoosh": whoosh, "click": click, "boom": boom, "kick": kick, "roar": roar}
