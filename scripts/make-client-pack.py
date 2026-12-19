#!/usr/bin/env python3
"""Draws the built-in "MooMoo Client" texture pack (src/packs/MooMoo Client).

Clean, flat buildings: the spikes become hexagons that stay inside their own
hitbox (the game's spikes are 5/6-point stars whose tips reach the hitbox edge).
Each PNG covers the game's whole sprite canvas for that building
(scale * 2.5 + 5.5 outline + spritePadding), drawn upright like the hotbar icon;
the client fits it into that canvas and turns it in the world like the game.
Run: python3 scripts/make-client-pack.py
"""
import math, os
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'packs', 'MooMoo Client', 'items')
PX = 256          # output size
SS = 4            # supersampling
LINE = 5.5        # the game's outline width
OUTLINE = (0x52, 0x52, 0x52, 255)

def hexagon(cx, cy, r, rot=0.0):
    return [(cx + r * math.sin(rot + i * math.pi / 3), cy - r * math.cos(rot + i * math.pi / 3)) for i in range(6)]

def rgb(h, a=255):
    h = h.lstrip('#'); return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)

def spike(name, scale, pad, outer, inner, rot_inner=0.0, dot=None):
    canvas = scale * 2.5 + LINE + pad
    k = PX * SS / canvas
    im = Image.new('RGBA', (PX * SS, PX * SS), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    c = PX * SS / 2
    lw = round(LINE * k)
    r = (scale - LINE / 2) * k            # the outline's outer edge = the hitbox
    d.polygon(hexagon(c, c, r - lw / 2), fill=rgb(outer), outline=OUTLINE, width=lw)
    d.polygon(hexagon(c, c, scale * 0.55 * k, rot_inner), fill=rgb(inner), outline=OUTLINE, width=lw)
    if dot:
        rr = scale * 0.18 * k
        d.ellipse([c - rr, c - rr, c + rr, c + rr], fill=rgb(dot))
    im = im.resize((PX, PX), Image.LANCZOS)
    os.makedirs(OUT, exist_ok=True)
    im.save(os.path.join(OUT, name + '.png'), optimize=True)

# name, game scale, spritePadding
spike('spikes', 49, -23, '#939393', '#5c5c5c')
spike('greater_spikes', 52, -23, '#939393', '#5c5c5c', dot='#a5a5a5')
spike('poison_spikes', 52, -23, '#7b935d', '#4f5e3c', dot='#9ebf57')
spike('spinning_spikes', 52, -23, '#939393', '#5c5c5c', rot_inner=math.pi / 6, dot='#c9b758')
print('wrote', sorted(os.listdir(OUT)))
