"""Weapons, in every skin, MooMoo Client style. Same canvas and the same layout as the game's
files (handle at the top, head at the bottom; guns and arrows point right) so they sit in the hand."""
import math, os
from lib import Canvas, reg, star, rot_pts, chamfer, lt, dk, mix, ACC

SKINS = {
    '':   dict(m='#aeb8c4', md='#7d8896', gem=ACC, wrap='#2f343c', wood='#6b4a2e'),
    '_g': dict(m='#ffd34d', md='#d99a1e', gem='#ffffff', wrap='#7a4c12', wood='#6b4a2e'),
    '_d': dict(m='#8fe3ff', md='#45a9d9', gem='#ffffff', wrap='#1f4f6b', wood='#3e5266'),
    '_r': dict(m='#ff5a6e', md='#bf2a44', gem='#ffd34d', wrap='#5a1420', wood='#4a2a2a'),
    '_e': dict(m='#4fe38f', md='#1f9e5c', gem='#c9fff0', wrap='#124a2e', wood='#2f4a3a'),
}
LW = 6.5

def handle(c, x, y0, y1, w, p, wraps=3):
    c.bar(x - w / 2, y0, x + w / 2, y1, p['wood'], c=w * .3)
    step = (y1 - y0) / (wraps + 1)
    for i in range(wraps):
        yy = y0 + step * (i + .7)
        c.bar(x - w / 2 - 2, yy, x + w / 2 + 2, yy + w * .35, p['wrap'], lw=LW * .6)

def gem(c, x, y, r, p):
    c.poly(reg(x, y, r, 6), p['gem'], lw=LW * .6)
    c.poly(reg(x - r * .25, y - r * .25, r * .35, 6), '#ffffff', lw=0)

def facet(c, pts, p):
    c.poly(pts, p['m'])

def axe(c, p):
    handle(c, 107, 3, 248, 34, p)
    head = [(78, 168), (120, 160), (176, 150), (186, 200), (176, 248), (120, 240), (78, 232)]
    c.poly(head, p['m'])
    c.poly([(120, 160), (176, 150), (186, 200), (150, 200), (128, 190)], lt(p['m'], .35), lw=0)
    c.stroke(head, lw=LW)
    gem(c, 100, 200, 11, p)

def great_axe(c, p):
    handle(c, 128, 1, 248, 36, p)
    for s in (-1, 1):
        b = [(128 + s * 14, 150), (128 + s * 50, 140), (128 + s * 64, 196), (128 + s * 50, 249), (128 + s * 14, 240)]
        c.poly(b, p['m'])
        c.poly([(128 + s * 50, 140), (128 + s * 64, 196), (128 + s * 38, 196)], lt(p['m'], .35), lw=0)
        c.stroke(b, lw=LW)
    c.poly(reg(128, 196, 26, 6), p['md'])
    gem(c, 128, 196, 12, p)

def hammer(c, p, big=False):
    if big:
        handle(c, 126, 2, 250, 36, p)
        x0, x1, y0, y1 = 61, 193, 162, 252
    else:
        handle(c, 115, 10, 242, 34, p)
        x0, x1, y0, y1 = 80, 176, 172, 244
    c.bar(x0, y0, x1, y1, p['m'], c=12)
    c.bar(x0 + 10, y0 + 8, x1 - 10, y0 + 22, lt(p['m'], .35), lw=0)
    for x in (x0 + 18, x1 - 18):
        c.poly(reg(x, (y0 + y1) / 2 + 8, 9, 6), p['md'], lw=LW * .5)
    gem(c, (x0 + x1) / 2, (y0 + y1) / 2 + 6, 13 if big else 10, p)

def stick(c, p):
    handle(c, 107, 4, 252, 34, p, wraps=4)
    c.poly(reg(107, 22, 22, 6), p['m'])
    c.poly(reg(107, 236, 22, 6), p['m'])
    gem(c, 107, 236, 9, p)

def bat(c, p):
    pts = [(108, 2), (140, 2), (150, 240), (166, 330), (150, 368), (98, 368), (82, 330), (98, 240)]
    c.poly(pts, p['wood'])
    for y in (40, 80):
        c.bar(102, y, 146, y + 12, p['wrap'], lw=LW * .6)
    c.bar(74, 252, 174, 290, p['m'], c=10)
    for x in (88, 124, 160):
        c.poly(star(x, 271, 15, 7, 4), lt(p['m'], .3), lw=LW * .5)
    gem(c, 124, 330, 12, p)

def grab(c, p):
    handle(c, 129, 8, 300, 36, p, wraps=4)
    c.poly([(90, 280), (168, 280), (198, 318), (178, 354), (84, 354), (82, 318)], '#f1c9a0')
    for x in (104, 128, 152):
        c.bar(x - 9, 334, x + 9, 356, '#f1c9a0', lw=LW * .6, c=4)
    c.bar(86, 272, 172, 292, p['m'], c=6)
    gem(c, 129, 282, 9, p)

def samurai(c, p):
    handle(c, 127, 0, 120, 36, p, wraps=3)
    c.poly(reg(127, 128, 26, 8, math.pi / 8), p['md'])
    blade = [(112, 140), (142, 140), (146, 300), (130, 386), (106, 320)]
    c.poly(blade, p['m'])
    c.poly([(127, 140), (142, 140), (146, 300), (130, 386)], lt(p['m'], .4), lw=0)
    c.stroke(blade, lw=LW)
    gem(c, 127, 128, 10, p)

def spear(c, p):
    handle(c, 129, 6, 300, 32, p, wraps=4)
    head = [(129, 382), (96, 320), (110, 286), (148, 286), (162, 320)]
    c.poly(head, p['m'])
    c.poly([(129, 382), (129, 286), (148, 286), (162, 320)], lt(p['m'], .35), lw=0)
    c.stroke(head, lw=LW)
    gem(c, 129, 300, 9, p)

def sword(c, p):
    handle(c, 128, 26, 184, 34, p, wraps=3)
    c.poly(reg(128, 26, 18, 6), p['md'])
    c.bar(76, 186, 180, 212, p['md'], c=10)
    blade = [(108, 214), (148, 214), (150, 336), (128, 376), (106, 336)]
    c.poly(blade, p['m'])
    c.poly([(128, 214), (148, 214), (150, 336), (128, 376)], lt(p['m'], .4), lw=0)
    c.stroke(blade, lw=LW)
    gem(c, 128, 199, 11, p)

def morningstar(c, p):
    handle(c, 127, 62, 262, 34, p, wraps=3)
    c.line([(127, 262), (127, 280)], 6, '#59606b')
    c.poly(star(127, 300, 50, 32, 8), p['md'])
    c.poly(reg(127, 300, 30, 8, math.pi / 8), p['m'], lw=LW * .7)
    gem(c, 127, 300, 12, p)

def bow(c, p, cross=False):
    # D-shaped limb on the right, straight string on the left
    pts = []
    for i in range(21):
        t = i / 20
        y = 12 + t * 232
        x = 108 + 92 * math.sin(math.pi * t) ** 0.8
        pts.append((x, y))
    c.line(pts, 15, p['wood'] if p is SKINS[''] else p['m'])
    c.line([(106, 14), (106, 242)], 1.5, '#e8e2d0', lw=LW * .5)
    for y in (12, 244):
        c.poly(reg(110, y, 10, 6), p['m'], lw=LW * .6)
    c.bar(186, 108, 206, 148, p['wrap'], lw=LW * .7, c=4)
    gem(c, 196, 128, 8, p)

def crossbow(c, p, big=False):
    x0, x1 = (39, 216) if big else (42, 211)
    pts = []
    for i in range(21):
        t = i / 20
        y = 12 + t * 232
        x = 98 + 86 * math.sin(math.pi * t) ** 0.8
        pts.append((x, y))
    c.line(pts, 16, p['m'])
    c.line([(96, 14), (96, 242)], 1.5, '#e8e2d0', lw=LW * .5)
    c.bar(x0, 110, x1, 146, p['wood'], c=8)
    c.bar(x1 - 40, 104, x1, 152, p['md'], c=8)
    if big:
        c.bar(120, 146, 160, 196, p['wrap'], c=6)
        c.bar(126, 152, 154, 160, ACC, lw=0)
    gem(c, x1 - 20, 128, 9, p)

def shield(c, p, spiked=False):
    c.bar(81, 60, 122, 196, p['wood'], c=8)
    c.bar(92, 76, 112, 180, (0, 0, 0, 0), lw=0)
    body = reg(140, 128, 1, 6)
    body = [(124, 18), (160, 40), (176, 90), (176, 166), (160, 216), (124, 238)]
    c.poly(body, p['m'])
    c.poly([(124, 18), (160, 40), (176, 90), (140, 128), (124, 128)], lt(p['m'], .35), lw=0)
    c.stroke(body, lw=LW)
    if spiked:
        for y in (40, 216):
            c.poly([(158, y - 12), (186, y), (158, y + 12)], p['md'], lw=LW * .6)
    gem(c, 150, 128, 12, p)

def musket(c, p):
    c.poly([(16, 182), (120, 186), (150, 178), (150, 218), (120, 214), (16, 220)], p['wood'])
    c.bar(140, 188, 384, 210, p['m'], c=4)
    c.bar(140, 186, 230, 212, p['md'], c=4)
    c.bar(372, 184, 384, 214, p['md'], lw=LW * .6)
    c.bar(150, 210, 176, 222, p['wrap'], lw=LW * .6)
    gem(c, 190, 199, 8, p)

def shotgun(c, p):
    c.poly([(38, 108), (130, 114), (160, 106), (160, 150), (130, 142), (38, 148)], p['wood'])
    c.bar(150, 112, 362, 128, p['m'], c=3)
    c.bar(150, 128, 362, 144, p['md'], c=3)
    c.bar(150, 108, 230, 148, p['wrap'], c=6)
    gem(c, 190, 128, 9, p)

def daggers(c, p):
    for y in (62, 196):
        c.bar(6, y - 11, 96, y + 11, p['wood'], c=6)
        c.bar(96, y - 22, 114, y + 22, p['md'], c=5)
        blade = [(114, y - 13), (200, y - 10), (230, y), (200, y + 10), (114, y + 13)]
        c.poly(blade, p['m'])
        c.poly([(114, y - 13), (200, y - 10), (230, y), (114, y)], lt(p['m'], .4), lw=0)
        c.stroke(blade, lw=LW)
        gem(c, 105, y, 7, p)

def arrow(c, col):
    c.line([(26, 128), (214, 128)], 8, '#8a6a3c')
    c.poly([(204, 112), (252, 128), (204, 144), (214, 128)], '#c8d0d8')
    for s in (-1, 1):
        c.poly([(4, 128 + s * 4), (20, 128 + s * 22), (56, 128 + s * 22), (44, 128 + s * 4)], col, lw=LW * .7)

def bullet(c):
    c.poly(reg(128, 128, 18, 6), '#59606b')
    c.poly(reg(124, 124, 7, 6), '#c8d0d8', lw=0)

SIZES = {'bat_1': (256, 400), 'grab_1': (256, 400), 'samurai_1': (256, 400), 'spear_1': (256, 400), 'sword_1': (256, 400),
         'morningstar_1': (256, 400), 'musket_1': (400, 400), 'shotgun_1': (400, 256)}
DRAW = {'axe_1': axe, 'bat_1': bat, 'bow_1': bow, 'crossbow_1': crossbow, 'crossbow_2': lambda c, p: crossbow(c, p, True),
        'dagger_1': daggers, 'grab_1': grab, 'great_axe_1': great_axe, 'great_hammer_1': lambda c, p: hammer(c, p, True),
        'hammer_1': hammer, 'musket_1': musket, 'samurai_1': samurai, 'shield_1': shield, 'spear_1': spear, 'stick_1': stick,
        'sword_1': sword}
EXTRA = {'morningstar_1': morningstar, 'shield_2': lambda c, p: shield(c, p, True), 'shotgun_1': shotgun}

def build(out):
    d = os.path.join(out, 'weapons'); os.makedirs(d, exist_ok=True)
    for name, fn in DRAW.items():
        for sk, p in SKINS.items():
            w, h = SIZES.get(name, (256, 256))
            c = Canvas(w, h, LW); fn(c, p); c.save(f'{d}/{name}{sk}.png')
    for name, fn in EXTRA.items():
        w, h = SIZES.get(name, (256, 256))
        c = Canvas(w, h, LW); fn(c, SKINS['']); c.save(f'{d}/{name}.png')
    for n, col in (('arrow_1', ACC), ('arrow_2', '#ff5a6e'), ('arrow_3', '#4aa8ff')):
        c = Canvas(256, 256, LW); arrow(c, col); c.save(f'{d}/{n}.png')
    c = Canvas(256, 256, LW); bullet(c); c.save(f'{d}/bullet_1.png')

if __name__ == '__main__':
    import sys
    build(sys.argv[1] if len(sys.argv) > 1 else '/tmp/cp')
