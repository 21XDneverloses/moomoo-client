"""World resources and everything you can place or eat, in the MooMoo Client style:
hexagon geometry, a dark blue-grey outline, flat two-tone fills, client green accents."""
import math, os
from lib import Canvas, reg, star, rot_pts, chamfer, lt, dk, mix, ACC

PX = 256

def world_canvas():
    S = 100.0
    k = PX / (2.1 * S + 5.5)          # the game's resource canvas: scale*2.1 + outline
    return Canvas(PX, PX, 5.5 * k), S * k

# ---------- world ----------
def tree(path, leaf, leaf2, leaf3, trunk='#6b4a2e'):
    c, R = world_canvas(); m = PX / 2
    c.poly(reg(m, m, R * .99, 6), leaf)                       # canopy: three stacked hexagons, turned
    c.poly(reg(m, m, R * .70, 6, math.pi / 6), leaf2)
    c.poly(reg(m, m, R * .40, 6), leaf3)
    for i in range(6):                                          # facet lines
        a = i * math.pi / 3
        c.line([(m + R * .42 * math.sin(a), m - R * .42 * math.cos(a)), (m + R * .9 * math.sin(a), m - R * .9 * math.cos(a))], 0, leaf, lw=c.lw * .45, cap=False)
    c.poly(reg(m, m, R * .14, 6, math.pi / 6), trunk)
    c.save(path)

def bush(path, leaf, leaf2, berry):
    c, R = world_canvas(); m = PX / 2
    pts = []
    for i in range(12):                                         # chunky 6-lobed outline
        a = i * math.pi / 6
        r = R * (.98 if i % 2 == 0 else .78)
        pts.append((m + r * math.sin(a), m - r * math.cos(a)))
    c.poly(pts, leaf)
    c.poly(reg(m, m, R * .55, 6, math.pi / 6), leaf2, lw=0)
    for i in range(5):
        a = i * 2 * math.pi / 5 + .3
        x, y = m + R * .5 * math.sin(a), m - R * .5 * math.cos(a)
        c.poly(reg(x, y, R * .15, 6), berry, lw=c.lw * .7)
        c.poly(reg(x - R * .04, y - R * .04, R * .05, 6), lt(berry, .55), lw=0)
    c.save(path)

def cactus(path):
    c, R = world_canvas(); m = PX / 2
    c.poly(star(m, m, R * .98, R * .62, 6), '#4f9e55')
    c.poly(reg(m, m, R * .55, 6, math.pi / 6), '#6cc36f')
    c.poly(reg(m, m, R * .26, 6), '#8fdc7a')
    for i in range(6):
        a = i * math.pi / 3
        for d in (.70, .86):
            x, y = m + R * d * math.sin(a), m - R * d * math.cos(a)
            c.circ(x, y, R * .035, '#f4f0d0', lw=0)
    c.circ(m, m, R * .09, '#ff8fb1', lw=c.lw * .6)
    c.save(path)

def rock(path, base, light, shadow):
    c, R = world_canvas(); m = PX / 2
    pts = [(m - R * .2, m - R * .97), (m + R * .62, m - R * .74), (m + R * .98, m - R * .05), (m + R * .66, m + R * .74),
           (m - R * .1, m + R * .98), (m - R * .8, m + R * .6), (m - R * .97, m - R * .2), (m - R * .6, m - R * .78)]
    c.poly(pts, base)
    c.poly([(m - R * .2, m - R * .97), (m + R * .62, m - R * .74), (m + R * .25, m - R * .1), (m - R * .45, m - R * .25), (m - R * .6, m - R * .78)], light, lw=0)
    c.poly([(m + R * .25, m - R * .1), (m + R * .98, m - R * .05), (m + R * .66, m + R * .74), (m + R * .05, m + R * .35)], shadow, lw=0)
    for a, b in (((m - R * .45, m - R * .25), (m + R * .25, m - R * .1)), ((m + R * .25, m - R * .1), (m + R * .05, m + R * .35)), ((m + R * .05, m + R * .35), (m - R * .1, m + R * .98)), ((m - R * .45, m - R * .25), (m - R * .97, m - R * .2))):
        c.line([a, b], 0, base, lw=c.lw * .4, cap=False)
    c.stroke(pts)                          # re-stroke the rim on top
    c.save(path)

def gold(path):
    c, R = world_canvas(); m = PX / 2
    pts = reg(m, m, R * .98, 8, math.pi / 8)
    c.poly(pts, '#e9b42c')
    c.poly(reg(m, m, R * .62, 8, math.pi / 8), '#ffd75a', lw=c.lw * .6)
    c.poly(reg(m, m, R * .30, 4), '#fff3b0', lw=0)
    for i in range(8):
        a = math.pi / 8 + i * math.pi / 4
        c.line([(m + R * .62 * math.sin(a), m - R * .62 * math.cos(a)), (m + R * .95 * math.sin(a), m - R * .95 * math.cos(a))], 0, '#e9b42c', lw=c.lw * .4, cap=False)
    c.poly([(m - R * .45, m - R * .2), (m - R * .25, m - R * .45), (m - R * .15, m - R * .35), (m - R * .35, m - R * .1)], '#ffffff', lw=0)
    c.stroke(pts)
    c.save(path)

# ---------- buildings and food ----------
def item_canvas(scale, pad=0):
    k = PX / (scale * 2.5 + 5.5 + pad)
    return Canvas(PX, PX, 5.5 * k), scale * k

def apple(path):
    c, S = item_canvas(22); m = PX / 2
    c.poly(reg(m, m + S * .05, S * 1.0, 8, math.pi / 8), '#e0434f')
    c.poly(reg(m - S * .3, m - S * .25, S * .28, 6), '#ff7b84', lw=0)
    c.line([(m, m - S * .75), (m + S * .1, m - S * 1.15)], S * .14, '#6b4a2e')
    c.poly([(m + S * .08, m - S * .9), (m + S * .45, m - S * 1.3), (m + S * .95, m - S * 1.15), (m + S * .6, m - S * .78)], '#5dbf53', lw=c.lw * .7)
    c.save(path)

def cookie(path):
    c, S = item_canvas(27); m = PX / 2
    c.poly(reg(m, m, S, 6, math.pi / 6), '#d9a35e')
    c.poly(reg(m, m, S * .72, 6, math.pi / 6), '#e8bb78', lw=0)
    for x, y in ((-.35, -.3), (.3, -.35), (.05, .1), (-.3, .38), (.38, .3)):
        c.poly(reg(m + S * x, m + S * y, S * .14, 4, math.pi / 4 + x), '#5a3a22', lw=0)
    c.save(path)

def cheese(path):
    c, S = item_canvas(27); m = PX / 2
    tri = [(m - S * .95, m + S * .65), (m + S * .95, m + S * .65), (m + S * .7, m - S * .8)]
    c.poly(tri, '#ffd34d')
    c.poly([(m - S * .95, m + S * .65), (m + S * .7, m - S * .8), (m + S * .5, m - S * .45), (m - S * .55, m + S * .45)], '#ffe58a', lw=0)
    for x, y, r in ((.2, .2, .16), (.55, -.15, .11), (-.25, .45, .09)):
        c.circ(m + S * x, m + S * y, S * r, '#e0a92c', lw=0)
    c.stroke(tri)
    c.save(path)

def wall(path, kind):
    sc = 52 if kind == 'castle' else 50
    c, S = item_canvas(sc); m = PX / 2
    if kind == 'wood':
        c.poly(reg(m, m, S * 1.1, 6), '#a8703c')
        c.poly(reg(m, m, S * .66, 6), '#c98d4f', lw=c.lw * .8)
        for dx in (-.33, 0, .33):                           # planks
            c.line([(m + S * dx, m - S * .5), (m + S * dx, m + S * .5)], 0, '#7a4c25', lw=c.lw * .45, cap=False)
        for x, y in ((-.66, -.38), (.66, -.38), (-.66, .38), (.66, .38), (0, -.76), (0, .76)):
            c.circ(m + S * x, m + S * y, S * .07, '#3b3f47', lw=0)
    elif kind == 'stone':
        c.poly(reg(m, m, S * 1.1, 6), '#8f9aa6')
        c.poly(reg(m, m, S * .66, 6), '#b4bec8', lw=c.lw * .8)
        for y in (-.22, .22):
            c.line([(m - S * .55, m + S * y), (m + S * .55, m + S * y)], 0, '#8f9aa6', lw=c.lw * .45, cap=False)
        for x, y in ((-.18, -.44), (.2, 0), (-.2, .44)):
            c.line([(m + S * x, m + S * (y - .2)), (m + S * x, m + S * (y + .2))], 0, '#8f9aa6', lw=c.lw * .45, cap=False)
    else:
        oct_ = reg(m, m, S * 1.1, 8, math.pi / 8)
        c.poly(oct_, '#6c7686')
        for i in range(8):                                     # battlements
            a = i * math.pi / 4
            x, y = m + S * .92 * math.sin(a), m - S * .92 * math.cos(a)
            c.poly(rot_pts(chamfer(x - S * .13, y - S * .13, x + S * .13, y + S * .13, 0), x, y, a), '#8d98a8', lw=c.lw * .6)
        c.poly(reg(m, m, S * .62, 8, math.pi / 8), '#a9b3c1', lw=c.lw * .8)
        c.poly(reg(m, m, S * .26, 6), ACC, lw=c.lw * .6)
    c.save(path)

def spikes(path, sc, outer, inner, core, kind):
    c, S = item_canvas(sc, -23); m = PX / 2
    R = S - 2.75 * c.lw / 5.5 * 1.0
    c.poly(reg(m, m, R * .97, 6), outer)
    for i in range(6):                                          # blades, inside the hitbox
        a = i * math.pi / 3 + math.pi / 6
        tip = (m + R * .8 * math.sin(a), m - R * .8 * math.cos(a))
        l = (m + R * .45 * math.sin(a - .35), m - R * .45 * math.cos(a - .35))
        r = (m + R * .45 * math.sin(a + .35), m - R * .45 * math.cos(a + .35))
        if kind == 'spin':
            l = (m + R * .45 * math.sin(a - .6), m - R * .45 * math.cos(a - .6)); r = (m + R * .3 * math.sin(a + .2), m - R * .3 * math.cos(a + .2))
        c.poly([tip, l, r], lt(outer, .35), lw=c.lw * .6)
    c.poly(reg(m, m, R * .42, 6, math.pi / 6), inner, lw=c.lw * .8)
    if kind == 'greater':
        c.poly(reg(m, m, R * .2, 6), core, lw=0)
    elif kind == 'poison':
        c.poly([(m, m - R * .28), (m + R * .17, m + R * .02), (m, m + R * .2), (m - R * .17, m + R * .02)], core, lw=c.lw * .5)
    elif kind == 'spin':
        c.circ(m, m, R * .16, core, lw=c.lw * .5)
    c.save(path)

def windmill(path, sc, blades, sail, hub, accent=None):
    c, S = item_canvas(sc, 25); m = PX / 2
    for i in range(blades):
        a = i * 2 * math.pi / blades
        q = [(m - S * .12, m - S * .45), (m - S * .32, m - S * 1.5), (m + S * .42, m - S * 1.42), (m + S * .18, m - S * .45)]
        c.poly(rot_pts(q, m, m, a), sail)
        c.line(rot_pts([(m - S * .02, m - S * .5), (m - S * .02, m - S * 1.42)], m, m, a), 0, sail, lw=c.lw * .5, cap=False)
    c.poly(reg(m, m, S * .62, 6), '#a8703c')
    c.poly(reg(m, m, S * .38, 6, math.pi / 6), hub, lw=c.lw * .8)
    if accent: c.poly(reg(m, m, S * .16, 6), accent, lw=c.lw * .5)
    c.save(path)

def mine(path):
    c, S = item_canvas(65); m = PX / 2
    c.poly(reg(m, m, S, 6), '#7d8792')
    c.poly(reg(m, m, S * .62, 6, math.pi / 6), '#a7b1bc', lw=c.lw * .8)
    for x, y in ((-.3, -.2), (.25, -.3), (.1, .3)):
        c.poly(reg(m + S * x, m + S * y, S * .12, 6), '#ffd75a', lw=c.lw * .5)
    c.line([(m - S * .45, m + S * .45), (m + S * .45, m - S * .45)], S * .08, '#6b4a2e')
    c.poly([(m + S * .2, m - S * .62), (m + S * .62, m - S * .2), (m + S * .55, m - S * .55)], '#c8d0d8', lw=c.lw * .6)
    c.save(path)

def sapling(path):
    c, S = item_canvas(110); m = PX / 2
    for i in range(6):
        a = i * math.pi / 3
        x, y = m + S * .55 * math.sin(a), m - S * .55 * math.cos(a)
        c.poly(reg(x, y, S * .42, 6, a), '#58b34e' if i % 2 else '#6cc860')
    c.poly(reg(m, m, S * .45, 6, math.pi / 6), '#8fdc7a')
    c.poly(reg(m, m, S * .18, 6), ACC, lw=c.lw * .5)
    c.save(path)

def pit(path):
    c, S = item_canvas(50); m = PX / 2
    c.poly(reg(m, m, S * 1.08, 6), '#8a6a3c')
    c.poly(reg(m, m, S * .7, 6), '#1a1d22', lw=c.lw * .8)
    for i in range(6):
        a = i * math.pi / 3
        tip = (m + S * .32 * math.sin(a), m - S * .32 * math.cos(a))
        b1 = (m + S * .72 * math.sin(a - .28), m - S * .72 * math.cos(a - .28))
        b2 = (m + S * .72 * math.sin(a + .28), m - S * .72 * math.cos(a + .28))
        c.poly([tip, b1, b2], '#c8d0d8', lw=c.lw * .5)
    c.save(path)

def pad(path, sc, base, mark):
    c, S = item_canvas(sc); m = PX / 2
    c.bar(m - S, m - S, m + S, m + S, base, c=S * .22)
    c.bar(m - S * .78, m - S * .78, m + S * .78, m + S * .78, lt(base, .12), lw=c.lw * .6, c=S * .16)
    mark(c, m, S)
    c.save(path)

def boost_mark(c, m, S):
    for dy in (.28, -.12, -.52):
        c.poly([(m - S * .5, m + S * (dy + .25)), (m, m + S * (dy - .2)), (m + S * .5, m + S * (dy + .25)), (m + S * .5, m + S * (dy + .45)), (m, m + S * dy), (m - S * .5, m + S * (dy + .45))], ACC, lw=c.lw * .5)

def heal_mark(c, m, S):
    c.poly(reg(m, m, S * .55, 6), '#ff6b8a', lw=c.lw * .6)
    c.bar(m - S * .12, m - S * .35, m + S * .12, m + S * .35, '#ffffff', lw=0)
    c.bar(m - S * .35, m - S * .12, m + S * .35, m + S * .12, '#ffffff', lw=0)

def spawn_mark(c, m, S):
    c.poly(reg(m, m, S * .6, 6), '#4aa8ff', lw=c.lw * .6)
    c.poly(reg(m, m, S * .36, 6, math.pi / 6), '#9fd3ff', lw=c.lw * .5)
    c.poly(reg(m, m, S * .14, 6), '#ffffff', lw=0)

def platform(path):
    c, S = item_canvas(43); m = PX / 2
    c.bar(m - S, m - S, m + S, m + S, '#b07a42', c=S * .12)
    for dx in (-.5, 0, .5):
        c.line([(m + S * dx, m - S * .92), (m + S * dx, m + S * .92)], 0, '#7a4c25', lw=c.lw * .5, cap=False)
    for y in (-.7, .7):
        c.bar(m - S * .95, m + S * (y - .08), m + S * .95, m + S * (y + .08), '#4a525e', lw=c.lw * .4)
    c.save(path)

def turret(path):
    c, S = item_canvas(43); m = PX / 2
    c.poly(reg(m, m, S, 6), '#6c7686')
    c.poly(reg(m, m, S * .7, 6, math.pi / 6), '#8d98a8', lw=c.lw * .7)
    c.bar(m - S * .2, m - S * 1.35, m + S * .2, m - S * .1, '#4a525e', c=S * .06)
    c.bar(m - S * .26, m - S * 1.42, m + S * .26, m - S * 1.18, ACC, lw=c.lw * .6)
    c.circ(m, m, S * .42, '#a9b3c1')
    c.poly(reg(m, m, S * .18, 6), ACC, lw=c.lw * .5)
    c.save(path)

def blocker(path):
    c, S = item_canvas(45); m = PX / 2
    c.poly(reg(m, m, S, 8, math.pi / 8), '#4a525e')
    c.poly(reg(m, m, S * .7, 8, math.pi / 8), '#5c6573', lw=c.lw * .6)
    for a in (math.pi / 4, -math.pi / 4):
        c.poly(rot_pts([(m - S * .55, m - S * .13), (m + S * .55, m - S * .13), (m + S * .55, m + S * .13), (m - S * .55, m + S * .13)], m, m, a), '#ff5a5a', lw=c.lw * .5)
    c.save(path)

def teleporter(path):
    c, S = item_canvas(45); m = PX / 2
    c.poly(reg(m, m, S, 6), '#4a525e')
    c.poly(reg(m, m, S * .76, 6, math.pi / 6), '#7b4fd1', lw=c.lw * .6)
    c.poly(reg(m, m, S * .52, 6), '#a77bff', lw=0)
    c.poly(reg(m, m, S * .3, 6, math.pi / 6), '#e3d1ff', lw=0)
    for i in range(3):
        a = i * 2 * math.pi / 3
        c.arc(m, m, S * .64, math.degrees(a) - 20, math.degrees(a) + 40, c.lw * .6, '#ffffff')
    c.save(path)

def build(out):
    w = os.path.join(out, 'world'); i = os.path.join(out, 'items')
    os.makedirs(w, exist_ok=True); os.makedirs(i, exist_ok=True)
    tree(f'{w}/tree.png', '#3f9e4a', '#5dbf53', '#8ad66a')
    tree(f'{w}/tree_snow.png', '#9fc9d9', '#d3ecf4', '#ffffff', trunk='#5a6b7a')
    tree(f'{w}/tree_desert.png', '#8a9a3c', '#a9b64e', '#cbd16e')
    bush(f'{w}/bush.png', '#4a9a45', '#6cbd5c', '#e0434f')
    bush(f'{w}/bush_snow.png', '#bcdbe6', '#e6f4f8', '#7b6ee0')
    cactus(f'{w}/cactus.png')
    rock(f'{w}/rock.png', '#8f9aa6', '#b4bec8', '#6f7a86')
    rock(f'{w}/rock_snow.png', '#a9c3d3', '#eef7fb', '#7f9aab')
    rock(f'{w}/rock_desert.png', '#b39a6e', '#d6c191', '#8c7550')
    gold(f'{w}/gold.png')
    apple(f'{i}/apple.png'); cookie(f'{i}/cookie.png'); cheese(f'{i}/cheese.png')
    wall(f'{i}/wood_wall.png', 'wood'); wall(f'{i}/stone_wall.png', 'stone'); wall(f'{i}/castle_wall.png', 'castle')
    spikes(f'{i}/spikes.png', 49, '#8f9aa6', '#4a525e', None, 'plain')
    spikes(f'{i}/greater_spikes.png', 52, '#9aa6b2', '#4a525e', ACC, 'greater')
    spikes(f'{i}/poison_spikes.png', 52, '#6fa84a', '#3d5a2c', '#b8ff6a', 'poison')
    spikes(f'{i}/spinning_spikes.png', 52, '#8f9aa6', '#4a525e', '#ffd75a', 'spin')
    windmill(f'{i}/windmill.png', 45, 3, '#e8dcc0', '#c98d4f')
    windmill(f'{i}/faster_windmill.png', 47, 4, '#d9e6f0', '#c98d4f', '#ffd75a')
    windmill(f'{i}/power_mill.png', 47, 6, '#cfe8ff', '#6c7686', ACC)
    mine(f'{i}/mine.png'); sapling(f'{i}/sapling.png'); pit(f'{i}/pit_trap.png')
    pad(f'{i}/boost_pad.png', 45, '#3b424d', boost_mark)
    pad(f'{i}/healing_pad.png', 45, '#3b424d', heal_mark)
    pad(f'{i}/spawn_pad.png', 45, '#3b424d', spawn_mark)
    platform(f'{i}/platform.png'); turret(f'{i}/turret.png'); blocker(f'{i}/blocker.png'); teleporter(f'{i}/teleporter.png')

if __name__ == '__main__':
    import sys
    build(sys.argv[1] if len(sys.argv) > 1 else '/tmp/cp')
