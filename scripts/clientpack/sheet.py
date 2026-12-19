import os, sys
from PIL import Image, ImageDraw, ImageFont
def sheet(files, out, T=128, cols=8, bg=(0x78, 0x8f, 0x4d), title=None):
    rows = (len(files) + cols - 1) // cols
    top = 40 if title else 0
    im = Image.new('RGBA', (cols * T, rows * (T + 18) + top), (0x1b, 0x1f, 0x24, 255))
    d = ImageDraw.Draw(im)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 11)
    if title: d.text((10, 8), title, font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22), fill=(0x7e, 0xe5, 0x59))
    for n, (p, label) in enumerate(files):
        x, y = (n % cols) * T, top + (n // cols) * (T + 18)
        d.rectangle([x + 2, y + 2, x + T - 3, y + T - 3], fill=bg)
        s = Image.open(p).convert('RGBA'); s.thumbnail((T - 8, T - 8), Image.LANCZOS)
        im.alpha_composite(s, (x + (T - s.width) // 2, y + (T - s.height) // 2))
        d.text((x + T // 2, y + T + 2), label[:20], font=f, fill=(0xe8, 0xee, 0xe2), anchor='ma')
    im.convert('RGB').save(out)
if __name__ == '__main__':
    root = sys.argv[1]; out = sys.argv[2]
    fs = []
    for sub in sys.argv[3:]:
        for n in sorted(os.listdir(os.path.join(root, sub))): fs.append((os.path.join(root, sub, n), n[:-4]))
    sheet(fs, out)
