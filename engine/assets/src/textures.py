import paths
from PIL import Image, ImageFilter
import numpy as np, os, cv2

A = str(paths.SOURCES / "makehuman/textures") + "/"
O = str(paths.WORK / "tex") + "/"
os.makedirs(O, exist_ok=True)
for n, o in (("skin_young_caucasian_male", "skin_light"), ("skin_young_african_male", "skin_dark")):
    im = Image.open(A + n + ".jpg").convert("RGB")
    a = np.asarray(im).copy()
    a[1530:, 1985:] = a[1000, 20]  # drop the public-domain banner
    im = Image.fromarray(a)
    im.save(O + o + ".jpg", quality=80, subsampling=1, optimize=False)
    print(o, im.size)


def bleed(im, n=12):
    """Spread hair colour into the transparent area so mipmaps don't pick up a halo."""
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    rgb, al = a[..., :3] * (a[..., 3:] / 255), a[..., 3:] / 255
    for r in (4, 16, 64):
        k = lambda x: cv2.GaussianBlur(x.astype(np.float32), (0, 0), r).reshape(x.shape)
        b, w = k(rgb), k(al)
        f = np.where(w > 1e-3, b / np.maximum(w, 1e-3), 0)
        m = (al < 0.5) & (w > 1e-3)
        rgb = np.where(m, f * 1.0, rgb)
        al = np.where(m, np.maximum(al, 0.51), al)
    return Image.fromarray(
        np.dstack([np.clip(rgb / np.maximum(al, 1e-3), 0, 255), a[..., 3]]).astype(np.uint8), "RGBA"
    )


for k, n in dict(
    short01="short01",
    short02="short02",
    slick="short04",
    sweep="culturalibre_hair_02",
    afro="afro01",
    bun="rehmanpolanski_hair_bun_brown",
    long="culturalibre_hair_01",
).items():
    im = Image.open(A + f"hair_{n}_dye.png").convert("RGBA")
    im = im.resize((768, 768), Image.LANCZOS)
    print(k, np.asarray(im)[..., :3][np.asarray(im)[..., 3] > 128].mean().round())
    bleed(im).save(O + f"hair_{k}.webp", quality=78, method=4, exact=True)
W = Image.new("RGBA", (1024, 512))
for i, n in enumerate(("eyebrows_eyebrow001", "eyelashes_eyelashes02")):
    W.paste(Image.open(A + n + ".png").convert("RGBA").resize((512, 512), Image.LANCZOS), (512 * i, 0))
W.save(O + "cards.webp", quality=80, exact=True)
for o, n in (("eye_brown", "eyes_darkbrown"), ("eye_hazel", "eyes_brownlight"), ("eye_blue", "eyes_blue")):
    Image.open(A + n + ".png").convert("RGB").resize((512, 512), Image.LANCZOS).save(O + o + ".jpg", quality=82)

for n in ("skin_light", "skin_dark"):
    a = np.asarray(Image.open(O + n + ".jpg")).astype(float) / 255
    f = a[900:1200, 1700:1800].reshape(-1, 3)
    print(
        n,
        "face mean linear",
        (np.where(f < 0.04045, f / 12.92, ((f + 0.055) / 1.055) ** 2.4)).mean(0).round(4).tolist(),
    )
