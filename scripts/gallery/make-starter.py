#!/usr/bin/env python3
"""Makes the gallery packs that come with the client, from the client's own art
(src/packs/MooMoo Client, drawn by scripts/texgen). Writes one folder per pack
to scripts/gallery/out/<id>/ with a pack.json; build.py turns those into the
zips, covers and index.json.

  python3 scripts/gallery/make-starter.py && python3 scripts/gallery/build.py scripts/gallery/out src/gallery
"""
import colorsys, json, shutil
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
SRC = HERE.parents[1] / 'src/packs/MooMoo Client'
OUT = HERE / 'out'
DATE = '2026-12-29'
BASE = dict(author='21xd', license='Made for MooMoo Client', version=1, date=DATE)


def recolour(im, fn):
    """fn(h 0-360, s, v) -> (h, s, v), once per colour; the shape and its see-through edge stay exactly the same."""
    im = im.convert('RGBA')
    memo, px = {}, []
    for r, g, b, a in im.get_flattened_data():
        k = (r, g, b)
        if k not in memo:
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            h, s, v = fn(h * 360, s, v)
            memo[k] = tuple(round(c * 255) for c in colorsys.hsv_to_rgb((h % 360) / 360, min(1, max(0, s)), min(1, max(0, v))))
        px.append(memo[k] + (a,))
    im.putdata(px)
    return im


def two_tone(dark, metal, wood):
    """outline stays dark, greys become `metal`, browns become `wood` (hue, saturation, brightness gain)"""
    def fn(h, s, v):
        if v < 0.26:
            return dark[0], dark[1], v
        if s < 0.2:
            return metal[0], metal[1], v * metal[2]
        if 14 <= h <= 42 and s < 0.75 and v < 0.85:
            return wood[0], wood[1], v * wood[2]
        return h, s, v
    return fn


def pack(pid, name, about, keys, fn=None, only=None):
    d = OUT / pid
    for k in keys:
        f = d / k
        f.parent.mkdir(parents=True, exist_ok=True)
        if fn and (only is None or only(k)):
            recolour(Image.open(SRC / k), fn(k) if only else fn).save(f, optimize=True)
        else:
            shutil.copy(SRC / k, f)
    (d / 'pack.json').write_text(json.dumps(dict(BASE, id=pid, name=name, about=about), indent=2))


def main():
    shutil.rmtree(OUT, ignore_errors=True)
    allk = sorted(p.relative_to(SRC).as_posix() for p in SRC.glob('*/*.png'))
    of = lambda *c: [k for k in allk if k.split('/')[0] in c]
    pack('pvp-buildings', 'PvP Buildings', 'Only the buildings and food of the MooMoo Client pack: every building fills its hitbox. Hats, weapons and animals stay the game\'s.', of('items'))
    pack('pvp-weapons', 'PvP Weapons', 'Only the weapons of the MooMoo Client pack, with a clear colour for gold, diamond, ruby and emerald.', of('weapons'))
    pack('hats-and-capes', 'Hats and Capes', 'Only the hats and accessories of the MooMoo Client pack.', of('hats', 'accessories'))

    # red-green colour blindness: greens that sit next to reds or greys move to blue (buildings) or violet (emerald)
    def safe(k):
        to = 212 if k.startswith('items/') else 278
        return lambda h, s, v: ((to, min(1, s * 1.05), v) if 75 <= h <= 170 and s > 0.25 else (h, s, v))
    pack('colour-safe', 'Colour Safe', 'For red-green colour blindness: poison spikes turn blue and emerald weapons violet, so they stand out from red and grey.',
         of('items', 'weapons'), safe, lambda k: k in ('items/poison_spikes.png', 'items/sapling.png') or k.endswith('_e.png'))
    frost = two_tone((215, .45), (203, .30, 1.12), (212, .48, 1.05))
    pack('frost', 'Frost', 'Icy steel and frozen wood for weapons and buildings. Gold, diamond, ruby and emerald keep their colours.', of('items', 'weapons'), frost)
    ember = two_tone((12, .35), (18, .30, .62), (14, .80, 1.0))
    pack('ember', 'Ember', 'Charred steel and glowing wood for weapons and buildings. Gold, diamond, ruby and emerald keep their colours.', of('items', 'weapons'), ember)


main()
