"""Generates the gym's abstract imagery (no stock photos). Run: python3 design/make_images.py"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
rng = np.random.default_rng(7)
LIME = (200, 255, 46)

def grain(im, amt=10):
    a = np.asarray(im).astype(np.int16)
    a += rng.integers(-amt, amt + 1, a.shape[:2])[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))

def vgrad(w, h, top, bottom):
    t = np.linspace(0, 1, h)[:, None, None]
    a = np.array(top)[None, None] * (1 - t) + np.array(bottom)[None, None] * t
    return Image.fromarray(np.repeat(a, w, axis=1).astype(np.uint8))

def glow_line(base, pts, width, color, blur):
    layer = Image.new('RGB', base.size, (0, 0, 0)); d = ImageDraw.Draw(layer)
    d.line(pts, fill=color, width=width)
    g = layer.filter(ImageFilter.GaussianBlur(blur))
    return Image.fromarray(np.clip(np.asarray(base).astype(np.int16) + np.asarray(g) + np.asarray(layer) // 2, 0, 255).astype(np.uint8))

# ---- hero: barbell silhouette with lime light beams
W, H = 1800, 1000
im = vgrad(W, H, (16, 18, 20), (6, 7, 8))
for x in (980, 1180, 1380):
    im = glow_line(im, [(x, -50), (x - 420, H + 50)], 6, (120, 160, 20), 40)
d = ImageDraw.Draw(im)
y = 690
d.rectangle([700, y - 9, 1700, y + 9], fill=(40, 43, 46))
for x0, w, h in [(820, 70, 300), (895, 50, 250), (1510, 70, 300), (1460, 50, 250)]:
    d.rounded_rectangle([x0, y - h // 2, x0 + w, y + h // 2], 10, fill=(22, 24, 26), outline=(55, 60, 64), width=3)
d.rectangle([0, 860, W, H], fill=(10, 11, 12))
im = glow_line(im, [(0, 860), (W, 860)], 3, (80, 110, 10), 12)
im = grain(im.filter(ImageFilter.GaussianBlur(0.6)), 9)
im.save('public/img/hero.jpg', quality=84)

# ---- platform: bumper plates from above
W, H = 1200, 900
im = vgrad(W, H, (24, 22, 20), (12, 12, 12))
d = ImageDraw.Draw(im)
for i in range(9):
    d.line([(0, 100 * i), (W, 100 * i)], fill=(30, 28, 25), width=2)
for cx, cy, r in [(430, 470, 300), (840, 420, 230)]:
    for k, col in enumerate([(26, 28, 30), (36, 39, 42), (20, 21, 23), (52, 56, 60)]):
        rr = r - k * r // 4
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], fill=col)
    d.ellipse([cx - 22, cy - 22, cx + 22, cy + 22], fill=(150, 150, 150))
im = glow_line(im, [(0, 60), (W, 60)], 8, LIME, 30)
im = grain(im, 8); im.save('public/img/platform.jpg', quality=84)

# ---- turf: lanes in perspective with a sled
im = vgrad(W, H, (8, 10, 9), (18, 26, 18))
d = ImageDraw.Draw(im)
vx, vy = 600, 120
for x in range(-600, 1900, 300):
    d.line([(vx, vy), (x, H)], fill=(60, 80, 30), width=3)
for i in range(1, 12):
    yy = vy + (H - vy) * (i / 11) ** 1.8
    d.line([(0, yy), (W, yy)], fill=(22, 32, 20), width=2)
im = glow_line(im, [(vx, vy), (300, H)], 5, LIME, 18)
im = glow_line(im, [(vx, vy), (900, H)], 5, LIME, 18)
d = ImageDraw.Draw(im)
d.polygon([(470, 640), (730, 640), (790, 780), (410, 780)], fill=(28, 30, 32), outline=(70, 75, 80))
d.rectangle([560, 520, 640, 640], fill=(40, 43, 46))
d.ellipse([0, -400, W, 200], fill=(12, 14, 13))
im = grain(im.filter(ImageFilter.GaussianBlur(0.5)), 8); im.save('public/img/turf.jpg', quality=84)
print('images ok')
