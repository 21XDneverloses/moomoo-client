"""Tiny vector drawing helpers for the MooMoo Client texture pack (PIL, 4x supersampled)."""
import math
from PIL import Image, ImageDraw

SS = 4
OL = (0x23, 0x27, 0x2f, 255)        # the pack's outline: near-black blue-grey (the game uses #525252)
ACC = '#7ee559'                       # MooMoo Client green

def rgb(c, a=255):
    if isinstance(c, tuple): return c if len(c) == 4 else c + (a,)
    c = c.lstrip('#'); return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), a)

def mix(c, d, t):
    a, b = rgb(c), rgb(d)
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (a[3],)

def lt(c, t=.25): return mix(c, '#ffffff', t)
def dk(c, t=.25): return mix(c, '#000000', t)

def reg(cx, cy, r, n, rot=0.0):
    """regular polygon, first vertex straight up (rot in radians, clockwise)"""
    return [(cx + r * math.sin(rot + i * 2 * math.pi / n), cy - r * math.cos(rot + i * 2 * math.pi / n)) for i in range(n)]

def star(cx, cy, ro, ri, n, rot=0.0):
    pts = []
    for i in range(n * 2):
        r = ro if i % 2 == 0 else ri
        a = rot + i * math.pi / n
        pts.append((cx + r * math.sin(a), cy - r * math.cos(a)))
    return pts

def rot_pts(pts, cx, cy, a):
    ca, sa = math.cos(a), math.sin(a)
    return [(cx + (x - cx) * ca - (y - cy) * sa, cy + (x - cx) * sa + (y - cy) * ca) for x, y in pts]

def chamfer(x0, y0, x1, y1, c):
    """rectangle with cut corners"""
    return [(x0 + c, y0), (x1 - c, y0), (x1, y0 + c), (x1, y1 - c), (x1 - c, y1), (x0 + c, y1), (x0, y1 - c), (x0, y0 + c)]

class Canvas:
    def __init__(self, w, h, lw=6.0):
        self.w, self.h, self.lw = w, h, lw
        self.im = Image.new('RGBA', (int(w * SS), int(h * SS)), (0, 0, 0, 0))
        self.d = ImageDraw.Draw(self.im)

    def _p(self, pts): return [(x * SS, y * SS) for x, y in pts]

    def poly(self, pts, fill, lw=None, ol=OL):
        lw = self.lw if lw is None else lw
        p = self._p(pts)
        if lw > 0:
            self.d.polygon(p, fill=rgb(ol))
            # shrink: draw the fill inset by redrawing with a wide outline in the fill colour, then the outline ring
            self.d.polygon(p, fill=rgb(fill), outline=rgb(ol), width=max(1, round(lw * SS)))
        else:
            self.d.polygon(p, fill=rgb(fill))

    def stroke(self, pts, lw=None, ol=OL):
        """outline only (closed)"""
        lw = self.lw if lw is None else lw
        self.d.polygon(self._p(pts), fill=None, outline=rgb(ol), width=max(1, round(lw * SS)))

    def circ(self, cx, cy, r, fill, lw=None, ol=OL):
        lw = self.lw if lw is None else lw
        b = [(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS]
        if lw > 0: self.d.ellipse(b, fill=rgb(fill), outline=rgb(ol), width=max(1, round(lw * SS)))
        else: self.d.ellipse(b, fill=rgb(fill))

    def ell(self, cx, cy, rx, ry, fill, lw=None, ol=OL):
        lw = self.lw if lw is None else lw
        b = [(cx - rx) * SS, (cy - ry) * SS, (cx + rx) * SS, (cy + ry) * SS]
        self.d.ellipse(b, fill=rgb(fill), outline=rgb(ol) if lw > 0 else None, width=max(1, round(lw * SS)) if lw > 0 else 0)

    def line(self, pts, w, fill, lw=None, ol=OL, cap=True):
        """thick stroke with an outline and round ends"""
        lw = self.lw if lw is None else lw
        p = self._p(pts)
        for width, col in ((w + 2 * lw, ol), (w, fill)):
            if width <= 0: continue
            self.d.line(p, fill=rgb(col), width=max(1, round(width * SS)), joint='curve')
            if cap:
                for x, y in (p[0], p[-1]):
                    r = width * SS / 2
                    self.d.ellipse([x - r, y - r, x + r, y + r], fill=rgb(col))

    def bar(self, x0, y0, x1, y1, fill, lw=None, c=0):
        self.poly(chamfer(x0, y0, x1, y1, c) if c else [(x0, y0), (x1, y0), (x1, y1), (x0, y1)], fill, lw)

    def arc(self, cx, cy, r, a0, a1, w, fill):
        """thin arc (degrees, 0 = right, clockwise) without outline"""
        b = [(cx - r) * SS, (cy - r) * SS, (cx + r) * SS, (cy + r) * SS]
        self.d.arc(b, a0, a1, fill=rgb(fill), width=max(1, round(w * SS)))

    def save(self, path, size=None):
        out = self.im.resize((round(self.w), round(self.h)) if size is None else size, Image.LANCZOS)
        out.save(path, optimize=True)
        return out
