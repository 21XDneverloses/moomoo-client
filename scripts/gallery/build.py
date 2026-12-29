#!/usr/bin/env python3
"""Builds a gallery folder (index.json, packs/, covers/) from pack folders.

  python3 scripts/gallery/build.py <folder with packs> <output folder>

Each pack is a folder with pack.json (id, name, author, license, about, version,
date) and textures under the game's folders and names (hats/hat_7.png ...).
The layout and the rules are in docs/gallery.md. Refuses a pack that breaks them.
"""
import hashlib, io, json, re, sys, zipfile
from pathlib import Path
from PIL import Image

CATS = ['hats', 'accessories', 'weapons', 'items', 'animals', 'icons', 'resources']
W, H = 640, 360
GRASS, LINE = (118, 143, 90), (110, 134, 83)
sha = lambda b: hashlib.sha256(b).hexdigest()


def cover(d, keys):
    """the pack's own pictures on the game's grass, a few of each kind"""
    S = 2
    im = Image.new('RGB', (W * S, H * S), GRASS)
    for x in range(0, W * S, 60 * S):
        im.paste(LINE, (x, 0, x + 2 * S, H * S))
    for y in range(0, H * S, 60 * S):
        im.paste(LINE, (0, y, W * S, y + 2 * S))
    fav = ['items/spinning_spikes.png', 'weapons/great_axe_1.png', 'hats/hat_7.png', 'items/poison_spikes.png', 'weapons/samurai_1_g.png', 'accessories/access_13.png',
           'items/castle_wall.png', 'weapons/great_hammer_1_e.png', 'hats/hat_6.png', 'items/power_mill.png', 'weapons/sword_1_d.png', 'accessories/access_11.png',
           'hats/hat_40.png', 'items/turret.png', 'weapons/great_axe_1_r.png', 'hats/hat_53_p.png', 'hats/hat_22.png', 'accessories/access_18.png', 'hats/hat_56.png',
           'items/greater_spikes.png', 'weapons/bow_1_d.png', 'weapons/shield_1.png', 'items/teleporter.png', 'items/wood_wall.png', 'hats/hat_57.png', 'hats/hat_45.png']
    pick = [k for k in fav if k in keys]
    pick += [k for k in keys if k not in pick and not re.search(r'_top|_[gdre]\.png$', k)]
    pick = pick[:8]
    cols = 4 if len(pick) > 3 else max(1, len(pick))
    rows = -(-len(pick) // cols)
    cw, ch = W * S // cols, H * S // rows
    for i, k in enumerate(pick):
        a = Image.open(d / k).convert('RGBA')
        a = a.crop(a.getbbox() or (0, 0, 1, 1))
        f = min(cw * .72 / a.width, ch * .72 / a.height)
        a = a.resize((max(1, round(a.width * f)), max(1, round(a.height * f))), Image.LANCZOS)
        im.paste(a, ((i % cols) * cw + (cw - a.width) // 2, (i // cols) * ch + (ch - a.height) // 2), a)
    b = io.BytesIO()
    im.resize((W, H), Image.LANCZOS).save(b, 'PNG', optimize=True)
    return b.getvalue()


def main(src, out):
    src, out = Path(src), Path(out)
    for c in ('packs', 'covers'):
        (out / c).mkdir(parents=True, exist_ok=True)
        for f in (out / c).iterdir():
            f.unlink()
    order = ['pvp-buildings', 'pvp-weapons', 'hats-and-capes', 'frost', 'ember', 'colour-safe']
    dirs = sorted((p.parent for p in src.glob('*/pack.json')), key=lambda p: (order.index(p.name) if p.name in order else 99, p.name))
    packs, ids = [], set()
    for d in dirs:
        m = json.loads((d / 'pack.json').read_text('utf-8'))
        bad = lambda why: sys.exit(f'{d.name}: {why}')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,39}', m['id']) or m['id'] in ids:
            bad('id: small letters, numbers and -, and not used twice')
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 _()'&+-]{0,33}", m['name']):
            bad('name: 1-34 letters, numbers, spaces')
        if not m.get('author') or not m.get('license'):
            bad('author and license are needed (who made it, and that it may be shared)')
        if not isinstance(m['version'], int) or m['version'] < 1:
            bad('version: 1, 2, 3 ...')
        ids.add(m['id'])
        keys = sorted((p.relative_to(d).as_posix() for p in d.glob('*/*') if p.is_file()), key=lambda k: (CATS.index(k.split('/')[0]) if k.split('/')[0] in CATS else 99, k))
        if any(k.startswith('world/') for k in keys):
            bad('no world/ textures: trees, bushes and rocks stay the game\'s, they decide who you can see')
        for k in keys:
            if k.split('/')[0] not in CATS or not re.fullmatch(r'[a-z]+/[a-z0-9_]+\.png', k):
                bad(f'{k}: not a texture name of the game\'s')
            with Image.open(d / k) as i:
                if i.format != 'PNG' or max(i.size) > 2048:
                    bad(f'{k}: PNG, 2048 pixels at most')
                i.load()
        if not keys or len(keys) > 400:
            bad('1 to 400 textures')
        z = io.BytesIO()
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as f:
            for k in keys:   # fixed times: the same pack always gives the same file
                f.writestr(zipfile.ZipInfo(k, (2026, 1, 1, 0, 0, 0)), (d / k).read_bytes(), zipfile.ZIP_DEFLATED)
        zb, cb = z.getvalue(), cover(d, keys)
        if len(zb) > 40 * 1024 * 1024:
            bad('40 MB at most')
        fz, fc = f"packs/{m['id']}-{m['version']}.zip", f"covers/{m['id']}-{m['version']}.png"
        (out / fz).write_bytes(zb)
        (out / fc).write_bytes(cb)
        counts = {c: n for c in CATS if (n := sum(k.startswith(c + '/') for k in keys))}
        packs.append(dict(id=m['id'], name=m['name'], author=m['author'], license=m['license'], about=m.get('about', ''), version=m['version'], date=m.get('date', ''),
                          file=fz, bytes=len(zb), sha256=sha(zb), cover=fc, coverSha256=sha(cb), counts=counts))
        print(f"{m['name']}: {len(keys)} textures, {len(zb) // 1024} KB")
    (out / 'index.json').write_text(json.dumps(dict(v=1, packs=packs), indent=1, ensure_ascii=False) + '\n', 'utf-8')


main(*sys.argv[1:3])
