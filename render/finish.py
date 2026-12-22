"""Step 3 of the final render: from Blender's raw pictures to the video.

Each picture is enlarged to 1080x1920, sharpened, and gets what a real camera
would add: a halo around the floodlights and slightly darker corners.
"""
import subprocess

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageChops, ImageEnhance, ImageFilter

W, H = 1080, 1920
SMALL = (W // 4, H // 4)                  # wide blurs look the same at a quarter of the size, and are 16 times faster


def corners():
    y, x = np.mgrid[0:SMALL[1], 0:SMALL[0]]
    r = np.hypot((x / SMALL[0] - .5) * .9, y / SMALL[1] - .5)
    shade = np.clip(1 - .88 * np.clip(r - .32, 0, 1) ** 1.4, 0, 1)
    return Image.merge("RGB", [Image.fromarray((255 * shade).astype("u1")).resize((W, H), Image.BILINEAR)] * 3)


def grade(path, shade):
    picture = Image.open(path).convert("RGB").resize((W, H), Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.6, 55, 2))
    bright = picture.resize(SMALL, Image.BILINEAR).point(lambda v: max(0, v - 205) * 5)
    halo = Image.new("RGB", SMALL)
    for radius, strength in ((3, .35), (11, .30), (34, .38)):
        halo = ImageChops.add(halo, bright.filter(ImageFilter.GaussianBlur(radius)).point(lambda v, k=strength: int(v * k)))
    halo = ImageChops.multiply(halo, Image.new("RGB", SMALL, (215, 232, 255))).resize((W, H), Image.BICUBIC)
    picture = ImageChops.multiply(ImageChops.screen(picture, halo), shade)
    return ImageEnhance.Color(ImageEnhance.Contrast(picture).enhance(1.05)).enhance(1.07)


def encode(frames, pictures, output, fps, annotator=None):
    """H.264 video. A picture marked "repeat" (freeze-frame) is the previous one again."""
    ffmpeg = subprocess.Popen(
        [imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}",
         "-framerate", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
         "-movflags", "+faststart", str(output)], stdin=subprocess.PIPE)
    shade, current, source = corners(), None, 0
    for i, frame in enumerate(frames):
        if not frame.get("repeat"):
            current, source = grade(pictures / f"{i:05d}.png", shade), i
        ffmpeg.stdin.write((annotator.draw(current, i, source) if annotator else current).tobytes())
    ffmpeg.stdin.close()
    if ffmpeg.wait() != 0:
        raise RuntimeError("ffmpeg could not encode the video")
