"""Hats (256 px, the player's front is up) and accessories (200 px, worn on the back),
MooMoo Client style. The player's head is a circle of radius ~75 px in the middle."""
import math, os
from lib import Canvas, reg, star, rot_pts, chamfer, lt, dk, mix, ACC, OL

M = 128
LW = 6.5

def C(): return Canvas(256, 256, LW)

# ---------- building blocks ----------
def dome(c, col, r=86, n=6, rot=0.0, inner=True):
    c.poly(reg(M, M, r, n, rot), col)
    if inner: c.poly(reg(M - r * .12, M - r * .12, r * .55, n, rot), lt(col, .22), lw=0)

def brim(c, col, r=112, n=6, rot=0.0):
    c.poly(reg(M, M, r, n, rot), col)

def bill(c, col, w=70, y=40):
    c.poly([(M - w, M - y), (M - w * .6, M - y - 46), (M + w * .6, M - y - 46), (M + w, M - y)], col)

def band(c, col, r):
    c.poly(reg(M, M, r, 6), col, lw=LW * .7)

def gemc(c, x, y, r, col=ACC):
    c.poly(reg(x, y, r, 6), col, lw=LW * .6)
    c.poly(reg(x - r * .25, y - r * .25, r * .35, 6), '#ffffff', lw=0)

def eyes(c, y, dx, r, col='#1d2026', glow=None):
    for s in (-1, 1):
        c.poly(reg(M + s * dx, y, r, 6), col, lw=0)
        if glow: c.poly(reg(M + s * dx, y, r * .5, 6), glow, lw=0)

def horns(c, col, y=70, dx=62, length=48, curve=1):
    for s in (-1, 1):
        base = (M + s * dx, y)
        pts = [(base[0] - s * 10, base[1] + 14), (base[0] + s * 18, base[1] - length * .55), (base[0] + s * 4 * curve, base[1] - length), (base[0] - s * 2, base[1] - length * .5), (base[0] + s * 10, base[1] + 6)]
        c.poly(pts, col, lw=LW * .8)

def ears(c, col, inner, y=58, dx=58, r=22, n=6):
    for s in (-1, 1):
        c.poly(reg(M + s * dx, y, r, n), col)
        if inner: c.poly(reg(M + s * dx, y, r * .5, n), inner, lw=0)

def face(c, col, r=82):
    c.poly(reg(M, M, r, 8, math.pi / 8), col)

# ---------- hats ----------
def h_shame(c):
    dome(c, '#ff8fb1', 84, 6)
    c.bar(M - 9, M - 46, M + 9, M + 12, '#1d2026', lw=0, c=4)
    c.poly(reg(M, M + 34, 11, 6), '#1d2026', lw=0)

def h_cap(c, col, mark):
    bill(c, dk(col, .15), 66, 52)
    dome(c, col, 84, 8, math.pi / 8)
    c.poly(reg(M, M, 14, 6), dk(col, .2), lw=LW * .6)
    mark(c)

def moo_spots(c):
    for x, y, r in ((-40, -10, 18), (30, 30, 22), (10, -45, 12), (-20, 45, 13)):
        c.poly(reg(M + x, M + y, r, 6, x), '#1d2026', lw=0)

def apple_mark(c):
    c.poly(reg(M, M + 10, 30, 8, math.pi / 8), '#e0434f', lw=LW * .7)
    c.poly([(M + 4, M - 18), (M + 26, M - 36), (M + 34, M - 20)], '#5dbf53', lw=LW * .6)

def h_animal(c, col, accent, kind):
    if kind == 'cow':
        horns(c, '#f3e6c4', 70, 56, 40)
        ears(c, '#f4f4f4', '#ff9eb5', 92, 80, 20)
    elif kind == 'pig':
        for s in (-1, 1): c.poly([(M + s * 40, 66), (M + s * 80, 40), (M + s * 74, 88)], '#ff9eb5')
    elif kind in ('bear', 'polar', 'panda', 'monkey'):
        ears(c, accent if kind == 'panda' else col, lt(col, .3) if kind != 'panda' else None, 64, 60, 24)
    elif kind == 'sheep':
        for i in range(10):
            a = i * math.pi / 5
            c.poly(reg(M + 74 * math.sin(a), M - 74 * math.cos(a), 26, 6, a), '#f4f4f4')
    face(c, col, 78)
    if kind == 'cow':
        moo_spots(c)
        c.poly(reg(M, M - 40, 30, 6, math.pi / 6), '#ff9eb5'); eyes(c, M - 44, 10, 5)
        eyes(c, M - 4, 30, 8)
    elif kind == 'pig':
        c.poly(reg(M, M - 38, 30, 8, math.pi / 8), '#ff7fa0'); eyes(c, M - 38, 11, 6, '#b04a6a')
        eyes(c, M - 2, 30, 8)
    elif kind == 'sheep':
        c.poly(reg(M, M - 10, 50, 6, math.pi / 6), '#e8c99a'); eyes(c, M - 20, 20, 7); c.poly(reg(M, M - 44, 10, 6), '#b07a5a', lw=0)
    elif kind == 'panda':
        for s in (-1, 1): c.poly(reg(M + s * 28, M - 10, 20, 6, .3 * s), '#1d2026', lw=0)
        eyes(c, M - 10, 28, 6, '#ffffff'); c.poly(reg(M, M - 40, 12, 6), '#1d2026', lw=0)
    else:
        c.poly(reg(M, M - 34, 30, 6, math.pi / 6), accent); c.poly(reg(M, M - 46, 10, 6), '#1d2026', lw=0)
        eyes(c, M - 2, 30, 8)

def h_fez(c):
    c.poly(reg(M, M, 52, 6), '#c8343f')
    c.poly(reg(M, M, 34, 6), '#e04a55', lw=LW * .6)
    c.line([(M, M), (M + 34, M + 46)], 4, '#1d2026', lw=2)
    c.poly(reg(M + 36, M + 50, 10, 6), '#ffd34d', lw=LW * .5)

def h_hood(c, col, eye):
    c.poly([(M, 28), (M + 70, 60), (M + 88, 130), (M + 64, 206), (M - 64, 206), (M - 88, 130), (M - 70, 60)], col)
    c.poly([(M, 52), (M + 50, 84), (M + 58, 140), (M - 58, 140), (M - 50, 84)], dk(col, .35), lw=0)
    eyes(c, 100, 22, 9, eye, '#ffffff')

def h_helmet(c, col, mark=None, rivets=True, n=6):
    dome(c, col, 88, n, math.pi / n if n == 8 else 0)
    band(c, dk(col, .18), 56) if n == 6 else c.poly(reg(M, M, 56, 8, math.pi / 8), dk(col, .18), lw=LW * .7)
    if rivets:
        for i in range(6):
            a = i * math.pi / 3 + math.pi / 6
            c.circ(M + 72 * math.sin(a), M - 72 * math.cos(a), 5, lt(col, .4), lw=LW * .4)
    if mark: mark(c)

def bolt(col):
    def f(c): c.poly([(M + 6, M - 44), (M - 24, M + 6), (M - 2, M + 6), (M - 10, M + 44), (M + 24, M - 8), (M + 2, M - 8)], col, lw=LW * .6)
    return f

def roman13(c):
    for i, x in enumerate((-30, -14, 2)):
        c.bar(M + x, M - 22, M + x + 9, M + 22, '#ffffff', lw=0)
    c.line([(M + 16, M - 20), (M + 36, M + 20)], 6, '#ffffff', lw=0)
    c.line([(M + 36, M - 20), (M + 16, M + 20)], 6, '#ffffff', lw=0)

def h_pumpkin(c):
    for i in range(6):
        a = i * math.pi / 3
        c.poly(reg(M + 34 * math.sin(a), M - 34 * math.cos(a), 56, 6, a), '#f08a24')
    c.poly(reg(M, M, 60, 6), '#ff9f3a', lw=0)
    for s in (-1, 1): c.poly([(M + s * 30, M - 30), (M + s * 12, M - 6), (M + s * 46, M - 6)], '#3a1d08', lw=0)
    c.poly([(M - 40, M + 16), (M - 20, M + 30), (M, M + 18), (M + 20, M + 30), (M + 40, M + 16), (M + 24, M + 44), (M - 24, M + 44)], '#3a1d08', lw=0)
    c.bar(M - 8, M - 100, M + 8, M - 70, '#5d7a2c', c=3)

def h_bee(c):
    dome(c, '#ffd34d', 84, 8, math.pi / 8, inner=False)
    for y in (-40, 0, 40):
        c.bar(M - 76 + abs(y) * .45, M + y - 10, M + 76 - abs(y) * .45, M + y + 10, '#1d2026', lw=0)
    for s in (-1, 1):
        c.line([(M + s * 16, M - 70), (M + s * 34, M - 112)], 4, '#1d2026', lw=2)
        c.poly(reg(M + s * 34, M - 112, 9, 6), '#1d2026', lw=0)

def h_wide(c, b, top, bandc, rb=110, rt=58, n=8, feather=None):
    brim(c, b, rb, n, math.pi / n)
    c.poly(reg(M, M, rb * .72, n, math.pi / n), lt(b, .12), lw=0)
    c.poly(reg(M, M, rt + 8, n, math.pi / n), bandc)
    c.poly(reg(M, M, rt, n, math.pi / n), top, lw=LW * .7)
    if feather:
        c.poly([(M + 30, M + 20), (M + 96, M - 70), (M + 70, M - 20), (M + 44, M + 30)], feather, lw=LW * .6)

def h_beanie(c, col, pom):
    dome(c, col, 84, 8, math.pi / 8)
    for i in range(8):
        a = i * math.pi / 4
        c.line([(M + 30 * math.sin(a), M - 30 * math.cos(a)), (M + 76 * math.sin(a), M - 76 * math.cos(a))], 0, dk(col, .2), lw=LW * .4, cap=False)
    c.poly(reg(M, M, 26, 6), pom)

def h_flipper(c):
    for s in (-1, 1): c.poly([(M + s * 50, M + 10), (M + s * 112, M - 30), (M + s * 100, M + 40), (M + s * 60, M + 60)], '#4aa8ff')
    dome(c, '#2fc4b2', 80, 8, math.pi / 8)
    c.bar(M - 56, M - 60, M + 56, M - 24, '#bfefff', c=12)
    c.line([(M + 50, M - 30), (M + 70, M - 90)], 8, '#ffd34d')

def h_marksman(c):
    dome(c, '#5d7a2c', 82, 8, math.pi / 8)
    c.circ(M, M - 10, 34, '#1d2026', lw=LW * .7)
    c.circ(M, M - 10, 24, '#ff5a5a', lw=0)
    c.line([(M - 30, M - 10), (M + 30, M - 10)], 3, '#ffffff', lw=0, cap=False)
    c.line([(M, M - 40), (M, M + 20)], 3, '#ffffff', lw=0, cap=False)

def h_bush(c):
    for i in range(9):
        a = i * 2 * math.pi / 9
        c.poly(reg(M + 78 * math.sin(a), M - 78 * math.cos(a), 40, 6, a), '#4a9a45' if i % 2 else '#5dbf53')
    c.poly(reg(M, M, 70, 6, math.pi / 6), '#6cc860')
    for x, y in ((-30, -20), (24, 26), (30, -34), (-22, 38)):
        c.poly(reg(M + x, M + y, 11, 6), '#e0434f', lw=LW * .6)

def h_halo(c):
    c.poly(reg(M, M, 46, 6), '#ffd34d')
    c.poly(reg(M, M, 30, 6), (0, 0, 0, 0), lw=0)
    c.stroke(reg(M, M, 30, 6))
    c.poly(reg(M - 30, M - 18, 6, 6), '#ffffff', lw=0)

def h_soldier(c):
    h_helmet(c, '#5d7a2c', lambda c: c.poly(star(M, M - 6, 22, 9, 5), '#ffd34d', lw=LW * .5))

def h_scout(c):
    h_hood(c, '#c9b48a', '#2f343c')
    c.poly([(M + 40, M + 40), (M + 104, M - 50), (M + 88, M + 10), (M + 56, M + 56)], '#e0434f', lw=LW * .6)

def h_gasmask(c):
    dome(c, '#4a525e', 82, 8, math.pi / 8)
    eyes(c, M - 26, 30, 20, '#9fe8ff')
    c.poly(reg(M, M - 66, 26, 6), '#6fa84a'); c.poly(reg(M, M - 66, 12, 6), ACC, lw=LW * .5)

def h_medic(c):
    h_helmet(c, '#f4f4f4', lambda c: (c.bar(M - 14, M - 40, M + 14, M + 40, '#e0434f', lw=0), c.bar(M - 40, M - 14, M + 40, M + 14, '#e0434f', lw=0)), rivets=False)

def h_miner(c):
    h_helmet(c, '#ffc63a', None, rivets=False)
    c.poly(reg(M, M - 66, 24, 6), '#4a525e')
    c.poly(reg(M, M - 66, 14, 6), '#fff6b0', lw=0)

def h_bull_helmet(c):
    horns(c, '#f3e6c4', 70, 60, 58)
    h_helmet(c, '#3b424d', lambda c: eyes(c, M - 20, 26, 10, '#ff5a5a', '#ffd0d0'))

def h_emp(c):
    h_helmet(c, '#8d98a8', bolt('#4aa8ff'))
    c.line([(M + 40, M - 60), (M + 60, M - 108)], 4, '#4a525e', lw=2)
    c.poly(reg(M + 60, M - 108, 9, 6), '#4aa8ff', lw=LW * .5)

def h_booster(c):
    for s in (-1, 1): c.poly([(M + s * 60, M + 40), (M + s * 96, M + 90), (M + s * 54, M + 80)], '#ff8a3a')
    h_helmet(c, '#e0434f', lambda c: c.poly([(M, M - 50), (M + 34, M - 4), (M + 14, M - 4), (M + 14, M + 34), (M - 14, M + 34), (M - 14, M - 4), (M - 34, M - 4)], '#ffffff', lw=LW * .6), rivets=False)

def h_barbarian(c):
    for i in range(12):
        a = i * math.pi / 6
        c.poly(reg(M + 84 * math.sin(a), M - 84 * math.cos(a), 18, 6, a), '#8a6a3c', lw=LW * .6)
    horns(c, '#f3e6c4', 66, 64, 62)
    h_helmet(c, '#b07a42', lambda c: c.poly(reg(M, M, 26, 6), '#d9a35e', lw=LW * .6))

def h_frost(c):
    for i in range(6):
        a = i * math.pi / 3
        c.poly([(M + 60 * math.sin(a - .3), M - 60 * math.cos(a - .3)), (M + 112 * math.sin(a), M - 112 * math.cos(a)), (M + 60 * math.sin(a + .3), M - 60 * math.cos(a + .3))], '#bfefff')
    h_helmet(c, '#7fd3ff', lambda c: gemc(c, M, M, 22, '#e8fbff'))

def h_crab(c):
    for i in range(8):
        a = i * math.pi / 4 + math.pi / 8
        c.poly([(M + 70 * math.sin(a - .2), M - 70 * math.cos(a - .2)), (M + 102 * math.sin(a), M - 102 * math.cos(a)), (M + 70 * math.sin(a + .2), M - 70 * math.cos(a + .2))], '#c8343f', lw=LW * .7)
    dome(c, '#e0434f', 84, 6, math.pi / 6)
    for x, y in ((-24, -20), (20, 24), (26, -28)): c.circ(M + x, M + y, 8, '#ff9a8a', lw=0)

def h_plague(c):
    dome(c, '#2f343c', 84, 8, math.pi / 8)
    c.poly([(M - 30, M - 30), (M, M - 118), (M + 30, M - 30)], '#d9c8a0')
    eyes(c, M - 20, 34, 15, '#1d2026', '#7ee559')

def h_bull_mask(c):
    horns(c, '#f3e6c4', 74, 66, 56)
    face(c, '#8a5a3c', 78)
    c.poly(reg(M, M - 38, 30, 6, math.pi / 6), '#d9a37e'); eyes(c, M - 40, 12, 6)
    c.circ(M, M - 66, 10, '#ffd34d', lw=LW * .6)
    eyes(c, M, 32, 8)

def h_spiketop(c):
    c.poly(star(M, M, 118, 62, 6), '#8f9aa6')
    c.poly(reg(M, M, 40, 6, math.pi / 6), '#4a525e', lw=LW * .7)
    gemc(c, M, M, 14)

def h_millbase(c):
    h_helmet(c, '#c98d4f', None, rivets=False)

def h_milltop(c):
    for i in range(3):
        a = i * 2 * math.pi / 3
        c.poly(rot_pts([(M - 14, M - 24), (M - 30, M - 120), (M + 34, M - 112), (M + 18, M - 24)], M, M, a), '#e8dcc0')
    c.poly(reg(M, M, 28, 6), '#a8703c')
    gemc(c, M, M, 11, '#ffd34d')

def h_turretbase(c):
    h_helmet(c, '#6c7686', None, rivets=True)

def h_turrettop(c):
    c.bar(M - 16, M - 122, M + 16, M, '#4a525e', c=5)
    c.bar(M - 22, M - 126, M + 22, M - 104, ACC, lw=LW * .6)
    c.circ(M, M, 40, '#8d98a8')
    gemc(c, M, M, 14)

def h_samurai(c):
    h_helmet(c, '#2f343c', lambda c: None, rivets=False)
    for s in (-1, 1): c.poly([(M + s * 10, M - 40), (M + s * 74, M - 104), (M + s * 40, M - 30)], '#ffd34d', lw=LW * .7)
    c.poly(reg(M, M - 34, 16, 6), '#e0434f', lw=LW * .6)
    for i in range(5):
        a = math.pi * .75 + i * math.pi / 8
        c.poly(reg(M + 70 * math.sin(a), M - 70 * math.cos(a), 16, 6, a), '#c8343f', lw=LW * .5)

def h_dark_knight(c):
    for i in range(6):
        a = i * math.pi / 3
        c.poly([(M + 70 * math.sin(a - .25), M - 70 * math.cos(a - .25)), (M + 108 * math.sin(a), M - 108 * math.cos(a)), (M + 70 * math.sin(a + .25), M - 70 * math.cos(a + .25))], '#3b424d')
    h_helmet(c, '#1d2026', None, rivets=False)
    c.bar(M - 50, M - 34, M + 50, M - 18, '#ff3b4a', lw=0, c=6)

def h_scavenger(c):
    dome(c, '#8a6a3c', 84, 8, math.pi / 8)
    c.bar(M - 82, M - 30, M + 82, M - 10, '#4a525e', lw=0)
    for s in (-1, 1):
        c.circ(M + s * 32, M - 20, 22, '#4a525e'); c.circ(M + s * 32, M - 20, 14, '#ffd34d', lw=0)
    c.poly([(M + 40, M + 40), (M + 94, M + 70), (M + 60, M + 84)], '#c9b48a')

def h_tank(c):
    c.bar(M - 92, M - 70, M + 92, M + 70, '#5d7a2c', c=26)
    for y in (-58, 58): c.bar(M - 96, M + y - 10, M + 96, M + y + 10, '#3b424d', lw=LW * .6)
    c.circ(M, M, 48, '#6f8f3a')
    c.bar(M - 10, M - 118, M + 10, M - 40, '#3b424d', c=3)

def h_thief(c):
    dome(c, '#2f343c', 84, 8, math.pi / 8)
    c.bar(M - 84, M - 34, M + 84, M - 8, '#1d2026', lw=0)
    eyes(c, M - 21, 28, 10, '#ffffff')
    c.poly([(M + 50, M + 50), (M + 100, M + 92), (M + 70, M + 100)], '#e0434f')

def h_blood(c):
    h_helmet(c, '#7a1a2a', lambda c: eyes(c, M - 24, 28, 11, '#ff3b4a', '#ffd0d0'), rivets=False)
    for s in (-1, 1): c.poly([(M + s * 14, M - 6), (M + s * 22, M + 30), (M + s * 30, M - 6)], '#ffffff', lw=LW * .5)

def h_assassin(c):
    h_hood(c, '#1d2026', '#7b4fd1')

def h_generic(col, mark):
    def f(c): h_helmet(c, col, mark)
    return f

def hex_mark(col): return lambda c: gemc(c, M, M, 20, col)

HATS = {
    45: h_shame, 51: lambda c: h_cap(c, '#f4f4f4', moo_spots), 50: lambda c: h_cap(c, '#e0434f', apple_mark),
    28: lambda c: h_animal(c, '#f4f4f4', '#ff9eb5', 'cow'), 29: lambda c: h_animal(c, '#ffb3c8', '#ff7fa0', 'pig'),
    30: lambda c: h_animal(c, '#f4f4f4', '#e8c99a', 'sheep'), 36: lambda c: h_animal(c, '#f4f4f4', '#1d2026', 'panda'),
    37: lambda c: h_animal(c, '#8a5a3c', '#d9a37e', 'bear'), 38: lambda c: h_animal(c, '#9a6a44', '#f1c9a0', 'monkey'),
    44: lambda c: h_animal(c, '#eef4f8', '#c8d8e4', 'polar'), 35: h_fez,
    42: lambda c: h_hood(c, '#4a2a7a', ACC), 43: lambda c: h_helmet(c, '#3b6fd1', bolt('#ffd34d')),
    49: lambda c: h_helmet(c, '#3d7a4a', roman13), 57: h_pumpkin, 8: h_bee,
    2: lambda c: h_wide(c, '#e8cf7a', '#f2dc94', '#c8343f'), 15: lambda c: h_beanie(c, '#4aa8ff', '#ffffff'),
    5: lambda c: h_wide(c, '#9a6a3c', '#b07a42', '#4a2a1a', 112, 54, 6), 4: lambda c: h_wide(c, '#5d7a2c', '#6f8f3a', '#3b424d', 108, 56, 6),
    18: lambda c: h_wide(c, '#d9c08a', '#e8d4a4', '#8a6a3c', 104, 66, 8), 31: h_flipper, 1: h_marksman, 10: h_bush,
    48: h_halo, 6: h_soldier, 59: h_scout, 23: h_gasmask, 13: h_medic, 9: h_miner,
    32: lambda c: h_wide(c, '#5a3a8a', '#7b4fd1', '#ffd34d', 112, 50, 6, '#f4f4f4'), 7: h_bull_helmet, 22: h_emp, 12: h_booster,
    26: h_barbarian, 60: h_frost, 61: h_crab, 21: h_plague, 46: h_bull_mask,
    14: h_millbase, '14_top': h_milltop, 11: lambda c: h_helmet(c, '#4a525e', hex_mark('#8f9aa6')), '11_top': h_spiketop,
    53: h_turretbase, '53_top': h_turrettop, 20: h_samurai, 58: h_dark_knight, 27: h_scavenger, 40: h_tank, 52: h_thief,
    55: h_blood, 56: h_assassin,
    0: lambda c: h_helmet(c, '#c8343f', hex_mark('#ffd34d')), 16: lambda c: h_helmet(c, '#3b424d', hex_mark('#ff5a5a')),
    17: lambda c: h_helmet(c, '#ffd34d', hex_mark('#ffffff')), 19: lambda c: h_helmet(c, '#f4f4f4', hex_mark('#4aa8ff')),
    24: lambda c: h_helmet(c, '#7b6ee0', hex_mark('#c9c0ff')), 33: lambda c: h_helmet(c, '#e8e8e8', hex_mark('#8f9aa6')),
    34: lambda c: h_helmet(c, '#8a5a3c', hex_mark('#ffd34d')), 39: lambda c: h_helmet(c, '#b02a3a', hex_mark('#ffd34d')),
    41: lambda c: h_helmet(c, '#8f9aa6', hex_mark('#ffffff')), 47: lambda c: h_helmet(c, '#9a6a3c', hex_mark('#ff8a3a')),
    54: lambda c: h_helmet(c, '#3d7a4a', hex_mark('#7ee559')),
}

# ---------- accessories (200 px) ----------
A = 100
def AC(): return Canvas(200, 200, 5.5)

def cape(c, col, mark, n=8):
    c.poly(reg(A, A, 82, n, math.pi / n), col)
    c.poly(reg(A, A, 60, n, math.pi / n), lt(col, .12), lw=0)
    mark(c)

def wing(c, col, feather):
    for s in (-1, 1):
        sx, sy = A - 14, A + s * 14                     # shoulder
        for i, (ang, ln, w) in enumerate(((10, 92, 26), (32, 80, 26), (54, 64, 24), (76, 46, 22))):
            a = math.radians(ang)
            # a feather pointing away from the player (down the image for s=1, up for s=-1), fanned to the right
            pts = [(sx - w / 2, sy), (sx + w / 2, sy), (sx + w / 2, sy + s * (ln - w * .6)), (sx, sy + s * ln), (sx - w / 2, sy + s * (ln - w * .6))]
            pts = rot_pts(pts, sx, sy, -s * a)
            c.poly(pts, col if i % 2 == 0 else lt(col, .18), lw=4)
        c.poly(reg(sx, sy, 16, 6), feather, lw=4)

def acc_draw():
    d = {}
    d[12] = lambda c: (c.poly(reg(A, A, 48, 6), '#f4fbff'), c.poly(reg(A - 12, A - 12, 16, 6), '#ffffff', lw=0))
    d[9] = lambda c: cape(c, '#3d7a4a', lambda c: c.poly(star(A, A, 44, 24, 6), '#5dbf53', lw=4))
    d[10] = lambda c: cape(c, '#4a525e', lambda c: c.poly(reg(A, A, 40, 6), '#8f9aa6', lw=4))
    d[3] = lambda c: cape(c, '#c98d4f', lambda c: [c.poly(reg(A + x, A + y, 10, 4, .7), '#5a3a22', lw=0) for x, y in ((-30, -20), (24, -30), (0, 10), (-24, 34), (30, 26))])
    d[8] = lambda c: cape(c, '#f4f4f4', lambda c: [c.poly(reg(A + x, A + y, r, 6, x), '#1d2026', lw=0) for x, y, r in ((-30, -24, 18), (28, 8, 22), (-10, 40, 14))])
    d[11] = lambda c: (c.line([(A + 80, A), (A + 20, A), (A - 10, A + 24), (A + 6, A + 50), (A + 30, A + 34)], 10, '#9a6a44'))
    d[17] = lambda c: (c.bar(A - 76, A - 76, A + 76, A + 76, '#a8703c', c=20), [c.poly(reg(A + x, A + y, 22, 8, math.pi / 8), '#e0434f', lw=4) for x, y in ((-28, -24), (28, -20), (0, 26))])
    d[6] = lambda c: cape(c, '#4aa8ff', lambda c: [c.line([(A + 40 * math.sin(i * math.pi / 3), A - 40 * math.cos(i * math.pi / 3)), (A - 40 * math.sin(i * math.pi / 3), A + 40 * math.cos(i * math.pi / 3))], 4, '#ffffff', lw=0) for i in range(3)])
    d[4] = lambda c: cape(c, '#f4f4f4', lambda c: (c.poly(reg(A, A - 6, 36, 8, math.pi / 8), '#1d2026', lw=0), [c.poly(reg(A + s * 14, A - 10, 10, 6), '#ff3b4a', lw=0) for s in (-1, 1)]))
    d[5] = lambda c: cape(c, '#e0434f', lambda c: [c.poly([(A + x - 14, A - 26), (A + x + 18, A), (A + x - 14, A + 26)], '#ffffff', lw=4) for x in (-16, 22)])
    d[2] = lambda c: cape(c, '#2f8a3a', lambda c: [c.poly(reg(A + x, A + y, 18, 6), '#7ee559', lw=4) for x, y in ((-26, -20), (26, -20), (0, 26))])
    d[1] = lambda c: cape(c, '#c8343f', lambda c: c.poly([(A, A - 46), (A + 40, A), (A, A + 46), (A - 40, A)], '#ffd34d', lw=4))
    d[7] = lambda c: cape(c, '#3b424d', lambda c: (c.poly(reg(A, A, 34, 6), '#7ee559', lw=4), c.poly(reg(A, A, 14, 6), '#1d2026', lw=0)))
    d[14] = lambda c: [c.poly(rot_pts([(A - 10, A - 20), (A, A - 92), (A + 10, A - 20)], A, A, i * math.pi / 2 + math.pi / 4), '#f3e6c4', lw=4) for i in range(4)] and None
    d[15] = lambda c: [c.poly(rot_pts(chamfer(A - 20, A - 92, A + 20, A - 30, 8), A, A, i * math.pi / 2), '#8f9aa6', lw=4) for i in range(4)] and None
    d[20] = lambda c: (c.line([(A + 90, A), (A + 30, A), (A - 10, A - 30), (A - 40, A - 10)], 10, '#c8343f'), c.poly([(A - 40, A - 30), (A - 70, A - 10), (A - 40, A + 10)], '#c8343f', lw=4))
    d[16] = lambda c: (c.poly(star(A, A, 96, 76, 16), '#8f9aa6', lw=4), c.poly(reg(A, A, 50, 6), '#4a525e', lw=4), c.poly(reg(A, A, 14, 6), ACC, lw=3))
    d[13] = lambda c: wing(c, '#f4f8ff', '#c8d8e4')
    d[19] = lambda c: wing(c, '#2f343c', '#5c6573')
    d[18] = lambda c: wing(c, '#c8343f', '#ff8a8a')
    d[21] = lambda c: wing(c, '#7b4fd1', '#c9b0ff')
    return d

def build(out):
    hd = os.path.join(out, 'hats'); ad = os.path.join(out, 'accessories')
    os.makedirs(hd, exist_ok=True); os.makedirs(ad, exist_ok=True)
    for k, fn in HATS.items():
        c = C(); fn(c); c.save(f'{hd}/hat_{k}.png')
    # the shop pictures of the hats with a spinning top: both parts together
    for k in (14, 11, 53):
        c = C(); HATS[k](c); HATS[f'{k}_top'](c); c.save(f'{hd}/hat_{k}_p.png')
    for k, fn in acc_draw().items():
        c = AC(); fn(c); c.save(f'{ad}/access_{k}.png')

if __name__ == '__main__':
    import sys
    build(sys.argv[1] if len(sys.argv) > 1 else '/tmp/cp')
