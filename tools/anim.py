"""Joins PNG frames into one looping animated WebP, each frame shown for its own time, optionally
cropped to a box given in CSS pixels of a viewport VW pixels wide.
usage: python anim.py OUT.webp frames.txt [x,y,w,h,VW] [fps] [corner radius in CSS px]
frames.txt: one "path<TAB>milliseconds" per line"""
import sys
from PIL import Image, ImageDraw

out, listing = sys.argv[1:3]
crop = [float(v) for v in sys.argv[3].split(",")] if len(sys.argv) > 3 and sys.argv[3] else None
fps = float(sys.argv[4]) if len(sys.argv) > 4 else 0
radius = float(sys.argv[5]) if len(sys.argv) > 5 else 0
rows = [line.rstrip("\n").split("\t") for line in open(listing, encoding="utf-8") if line.strip()]

frames, durations = [], []
step = 1000 / fps if fps else 0
carry = 0.0
for p, ms in rows:
    ms = float(ms)
    # drop frames that come sooner than the target rate, giving their time to the last kept frame
    if step and frames and carry + ms < step and p != rows[-1][0]:
        durations[-1] += ms
        carry += ms
        continue
    carry = 0.0
    im = Image.open(p).convert("RGBA")
    if crop:
        x, y, w, h, vw = crop
        k = im.width / vw
        im = im.crop((round(x * k), round(y * k), round((x + w) * k), round((y + h) * k)))
    if radius:
        mask = Image.new("L", im.size, 0)
        r = round(radius * (im.width / crop[2] if crop else 1))
        ImageDraw.Draw(mask).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r, fill=255)
        im.putalpha(mask)
    if im.width > 1400:
        im = im.resize((1400, round(im.height * 1400 / im.width)), Image.LANCZOS)
    frames.append(im)
    durations.append(ms)
durations = [max(20, int(d)) for d in durations]
frames[0].save(out, save_all=True, append_images=frames[1:], duration=durations, loop=0,
               quality=72, method=3)
print(f"{out}: {len(frames)} frames, {sum(durations) / 1000:.1f}s")
