"""Animals (top-down, head at the bottom), crowns, skulls and the HUD icons, MooMoo Client style."""
import math, os
from lib import Canvas, reg, star, rot_pts, chamfer, lt, dk, ACC

def creature(c, cx, body, head, rb=80, rh=50, by=128, hy=236, nb=8, nh=8):
    c.poly(reg(cx, by, rb, nb, math.pi / nb), body)
    c.poly(reg(cx - rb * .15, by - rb * .2, rb * .55, nb, math.pi / nb), lt(body, .12), lw=0)
    c.poly(reg(cx, hy, rh, nh, math.pi / nh), head)

def eyes(c, cx, y, dx, r, col='#1d2026', shine=True):
    for s in (-1, 1):
        c.poly(reg(cx + s * dx, y, r, 6), col, lw=0)
        if shine: c.poly(reg(cx + s * dx - r * .3, y - r * .3, r * .35, 6), '#ffffff', lw=0)

def horns(c, cx, y, dx, col, ln=40):
    for s in (-1, 1):
        c.poly([(cx + s * dx, y + 8), (cx + s * (dx + ln), y - 16), (cx + s * (dx + ln * .8), y + 4), (cx + s * (dx + 6), y + 18)], col, lw=5)

def cow(c):
    horns(c, 134, 222, 34, '#f3e6c4')
    creature(c, 134, '#f4f4f4', '#f4f4f4')
    for x, y, r in ((-36, -20, 24), (30, 40, 26), (24, -50, 16), (-30, 60, 14)):
        c.poly(reg(134 + x, 128 + y, r, 6, x), '#1d2026', lw=0)
    c.poly(reg(134, 262, 26, 6, math.pi / 6), '#ff9eb5', lw=5); eyes(c, 134, 262, 9, 4, '#b04a6a', False)
    eyes(c, 134, 226, 22, 7)

def pig(c):
    c.line([(134, 46), (150, 26), (140, 14), (128, 26)], 5, '#ff9eb5')
    creature(c, 134, '#ffb3c8', '#ffb3c8')
    for s in (-1, 1): c.poly([(134 + s * 26, 206), (134 + s * 56, 196), (134 + s * 46, 224)], '#ff8fb1', lw=5)
    c.poly(reg(134, 262, 24, 8, math.pi / 8), '#ff7fa0', lw=5); eyes(c, 134, 262, 9, 5, '#b04a6a', False)
    eyes(c, 134, 230, 22, 7)

def sheep(c):
    for i in range(10):
        a = i * math.pi / 5
        c.poly(reg(134 + 64 * math.sin(a), 128 - 64 * math.cos(a), 34, 6, a), '#f4f4f4')
    c.poly(reg(134, 128, 64, 6, math.pi / 6), '#ffffff', lw=0)
    c.poly(reg(134, 236, 46, 6, math.pi / 6), '#e8c99a')
    eyes(c, 134, 236, 18, 7); c.poly(reg(134, 262, 9, 6), '#b07a5a', lw=0)

def bull(c, body, angry=False):
    horns(c, 134, 222, 36, '#f3e6c4', 46)
    creature(c, 134, body, dk(body, .15), 84, 52)
    c.poly(reg(134, 262, 26, 6, math.pi / 6), lt(body, .3), lw=5)
    c.circ(134, 282, 10, '#ffd34d', lw=4)
    eyes(c, 134, 228, 22, 8, '#ff3b4a' if angry else '#1d2026')

def wolf(c, body, mane=None, w=300):
    cx = w / 2
    if mane:
        for i in range(8):
            a = i * math.pi / 4
            c.poly([(cx + 60 * math.sin(a - .3), 128 - 60 * math.cos(a - .3)), (cx + 100 * math.sin(a), 128 - 100 * math.cos(a)), (cx + 60 * math.sin(a + .3), 128 - 60 * math.cos(a + .3))], mane)
    c.poly(reg(cx, 128, 72, 6), body)
    c.poly(reg(cx, 128, 40, 6, math.pi / 6), lt(body, .15), lw=0)
    for s in (-1, 1): c.poly([(cx + s * 18, 200), (cx + s * 48, 178), (cx + s * 44, 216)], dk(body, .2), lw=5)
    c.poly([(cx - 44, 210), (cx + 44, 210), (cx + 20, 262), (cx, 278), (cx - 20, 262)], body)
    c.poly(reg(cx, 270, 9, 6), '#1d2026', lw=0)
    eyes(c, cx, 228, 18, 7, '#ffd34d')

def bird(c, body, head, beak, comb=None):
    creature(c, 134, body, head, 54, 34, 140, 214, 6, 6)
    c.poly([(124, 238), (144, 238), (134, 262)], beak, lw=5)
    if comb: c.poly(reg(134, 186, 10, 6), comb, lw=4)
    eyes(c, 134, 212, 14, 5)
    for s in (-1, 1): c.poly([(134 + s * 40, 120), (134 + s * 62, 150), (134 + s * 40, 170)], dk(body, .15), lw=5)

def fish(c):
    c.poly([(134, 120), (154, 156), (134, 180), (114, 156)], '#ff8a3a')
    c.poly([(134, 120), (148, 100), (120, 100)], '#ff6a2a', lw=5)
    c.poly(reg(134, 162, 4, 6), '#1d2026', lw=0)

def crab(c):
    cx, cy = 320, 300
    for s in (-1, 1):
        for i in range(4):
            y = cy - 120 + i * 70
            c.line([(cx + s * 150, y), (cx + s * 250, y - 30), (cx + s * 290, y + 20)], 26, '#c8343f', lw=8)
        c.line([(cx + s * 110, cy + 160), (cx + s * 170, cy + 250)], 40, '#c8343f', lw=8)
        c.poly([(cx + s * 120, cy + 230), (cx + s * 230, cy + 260), (cx + s * 200, cy + 330), (cx + s * 150, cy + 290), (cx + s * 110, cy + 330)], '#e0434f', lw=8)
    c.poly(reg(cx, cy, 200, 6, math.pi / 6), '#e0434f', lw=8)
    c.poly(reg(cx, cy, 130, 6), '#ff6a72', lw=6)
    for x, y in ((-70, -40), (60, -70), (40, 60), (-50, 80), (0, 0)):
        c.poly(reg(cx + x, cy + y, 22, 6), '#ffb0a8', lw=0)
    # crown
    c.poly([(cx - 70, cy - 150), (cx - 50, cy - 210), (cx - 20, cy - 170), (cx, cy - 230), (cx + 20, cy - 170), (cx + 50, cy - 210), (cx + 70, cy - 150)], '#ffd34d', lw=7)
    eyes(c, cx, cy + 150, 40, 18)

def boar(c):
    creature(c, 134, '#7a5038', '#6a4430', 80, 50)
    for y in range(62, 196, 26): c.poly(reg(134, y, 14, 6), '#3a2418', lw=0)
    for s in (-1, 1): c.poly([(134 + s * 26, 262), (134 + s * 44, 284), (134 + s * 32, 258)], '#f3e6c4', lw=4)
    c.poly(reg(134, 266, 20, 6, math.pi / 6), '#a87a5a', lw=5)
    eyes(c, 134, 228, 22, 7, '#ff3b4a')

def yeti(c):
    for i in range(12):
        a = i * math.pi / 6
        c.poly(reg(134 + 84 * math.sin(a), 136 - 84 * math.cos(a), 30, 6, a), '#f4f8ff')
    c.poly(reg(134, 136, 86, 8, math.pi / 8), '#ffffff', lw=0)
    c.poly(reg(134, 236, 46, 6, math.pi / 6), '#9fd3ff')
    eyes(c, 134, 230, 18, 8, '#ff3b4a')
    c.bar(114, 252, 154, 262, '#1d2026', lw=0)

def npc(c, body, mark, weapon):
    weapon(c)
    for s in (-1, 1): c.circ(128 + s * 64, 150, 20, body)
    c.circ(128, 128, 60, body)
    mark(c)

def mace(c):
    c.line([(186, 150), (240, 150)], 10, '#6b4a2e')
    c.poly(star(236, 150, 22, 13, 8), '#8f9aa6', lw=5)

def wrench(c):
    c.line([(186, 150), (238, 150)], 12, '#8f9aa6')
    c.poly(reg(240, 150, 16, 6), '#8f9aa6', lw=5)

def clover(c):
    c.line([(186, 150), (230, 150)], 8, '#6b4a2e')
    for i in range(4):
        a = i * math.pi / 2
        c.circ(236 + 12 * math.cos(a), 150 + 12 * math.sin(a), 10, '#5dbf53', lw=4)

def crate(c):
    c.bar(4, 32, 124, 102, '#6b4a2e', lw=5, c=8)
    c.bar(4, 32, 124, 52, '#8a6a3c', lw=5, c=6)
    for x in (30, 98): c.bar(x - 6, 32, x + 6, 102, '#ffd34d', lw=4)
    c.poly(reg(64, 66, 12, 6), ACC, lw=4)

def crown(c, col, y=0, skull=False):
    if skull:
        c.poly([(70, 60), (186, 60), (206, 120), (186, 186), (150, 210), (106, 210), (70, 186), (50, 120)], '#f4f4f4')
        for s in (-1, 1): c.poly(reg(128 + s * 36, 132, 22, 6), '#1d2026', lw=0)
        c.poly([(128, 158), (138, 178), (118, 178)], '#1d2026', lw=0)
        for x in (-24, -8, 8, 24): c.bar(128 + x - 5, 196, 128 + x + 5, 214, '#1d2026', lw=0)
        if not col: return
        y = -46
    pts = [(48, 190 + y), (32, 82 + y), (84, 126 + y), (128, 62 + y), (172, 126 + y), (224, 82 + y), (208, 190 + y)]
    sc = .7 if skull else 1
    if skull: pts = [(128 + (x - 128) * sc, 96 + (yy - 120) * sc) for x, yy in pts]
    c.poly(pts, col, lw=8)
    if not skull:
        c.bar(48, 170, 208, 196, dk(col, .18), lw=0)
        for x in (32, 128, 224): c.poly(reg(x, (82 if x != 128 else 62), 13, 6), '#ffffff', lw=5)
        c.poly(reg(128, 150, 16, 6), ACC, lw=5)

def sword_icon(c):
    c.poly([(196, 40), (220, 36), (216, 60), (100, 176), (80, 156)], '#c8d0d8', lw=8)
    c.line([(70, 146), (110, 186)], 14, '#59606b', lw=8)
    c.line([(84, 172), (46, 210)], 14, '#6b4a2e', lw=8)

def hud(c, kind):
    m = 128
    if kind == 'food':
        c.poly(reg(m, m + 8, 104, 8, math.pi / 8), '#e0434f', lw=12)
        c.poly([(m + 8, m - 80), (m + 70, m - 118), (m + 96, m - 70)], '#5dbf53', lw=10)
    elif kind == 'wood':
        c.poly(reg(m, m, 112, 6), '#a8703c', lw=12)
        c.poly(reg(m, m, 70, 6), '#c98d4f', lw=10)
        c.poly(reg(m, m, 30, 6), '#7a4c25', lw=8)
    elif kind == 'stone':
        c.poly(reg(m, m, 112, 6, math.pi / 6), '#8f9aa6', lw=12)
        c.poly([(m - 50, m - 70), (m + 30, m - 90), (m + 40, m - 10), (m - 20, m + 10)], '#b4bec8', lw=0)
    else:
        c.poly(reg(m, m, 112, 8, math.pi / 8), '#ffd34d', lw=12)
        c.poly(reg(m, m, 66, 8, math.pi / 8), '#ffe58a', lw=8)
        c.poly(reg(m, m, 24, 4), '#ffffff', lw=0)

def build(out):
    an = os.path.join(out, 'animals'); ic = os.path.join(out, 'icons'); rs = os.path.join(out, 'resources')
    for d in (an, ic, rs): os.makedirs(d, exist_ok=True)
    def mk(path, w, h, fn, lw=6):
        c = Canvas(w, h, lw); fn(c); c.save(path)
    mk(f'{an}/cow_1.png', 263, 300, cow); mk(f'{an}/pig_1.png', 263, 300, pig); mk(f'{an}/sheep_1.png', 263, 300, sheep)
    mk(f'{an}/bull_1.png', 263, 300, lambda c: bull(c, '#59606b')); mk(f'{an}/bull_2.png', 263, 300, lambda c: bull(c, '#7a5038', True))
    mk(f'{an}/wolf_1.png', 300, 300, lambda c: wolf(c, '#8f9aa6')); mk(f'{an}/wolf_2.png', 263, 300, lambda c: wolf(c, '#3f5a4a', '#2a3a30', 263))
    mk(f'{an}/chicken_1.png', 263, 300, lambda c: bird(c, '#ffe58a', '#ffe58a', '#ff8a3a', '#e0434f'))
    mk(f'{an}/duck_1.png', 263, 300, lambda c: bird(c, '#a8805a', '#3d9a5a', '#ffb03a'))
    mk(f'{an}/fish_1.png', 263, 300, fish, 5); mk(f'{an}/crab_1.png', 640, 640, crab, 8)
    mk(f'{an}/boar_1.png', 263, 300, boar); mk(f'{an}/yeti_1.png', 263, 300, yeti)
    mk(f'{an}/enemy.png', 256, 256, lambda c: npc(c, '#4a525e', lambda c: (c.poly(reg(128, 128, 36, 6), '#2f343c', lw=5), c.poly(reg(128, 128, 14, 6), '#ff3b4a', lw=0)), mace))
    mk(f'{an}/sid.png', 256, 256, lambda c: npc(c, '#3d9a5a', lambda c: c.poly(reg(128, 128, 30, 6), '#ffd34d', lw=5), clover))
    mk(f'{an}/vince.png', 256, 256, lambda c: npc(c, '#f1c9a0', lambda c: c.bar(88, 104, 168, 124, '#2f343c', lw=0, c=6), wrench))
    mk(f'{an}/crate_1.png', 128, 128, crate, 5)
    mk(f'{ic}/crown.png', 256, 256, lambda c: crown(c, '#ffd34d'), 8)
    mk(f'{ic}/crown_gold.png', 256, 256, lambda c: crown(c, '#ffd34d'), 8)
    mk(f'{ic}/crown_silver.png', 256, 256, lambda c: crown(c, '#cfd8e0'), 8)
    mk(f'{ic}/crown_bronze.png', 256, 256, lambda c: crown(c, '#d9894a'), 8)
    mk(f'{ic}/skull.png', 256, 256, lambda c: crown(c, None, skull=True), 8)
    for n, col in (('gold', '#ffd34d'), ('silver', '#cfd8e0'), ('bronze', '#d9894a')):
        mk(f'{ic}/skull_crown_{n}.png', 256, 256, lambda c, col=col: crown(c, col, skull=True), 8)
    mk(f'{ic}/sword.png', 256, 256, sword_icon, 8)
    for k in ('food', 'wood', 'stone', 'gold'):
        mk(f'{rs}/{k}_ico.png', 256, 256, lambda c, k=k: hud(c, k), 12)

if __name__ == '__main__':
    import sys
    build(sys.argv[1] if len(sys.argv) > 1 else '/tmp/cp')
