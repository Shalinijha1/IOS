"""Make every Nexora logo file from the original artwork, with Python's standard library only.

  python assets/make-logo.py

Source: assets/source/nexora-logo.png, the Nexora logo as designed (the N mark, the wordmark and
"Beyond the Ordinary."), 1536 x 1024 with a transparent background. Every PNG and the ICO are cut
and scaled from its own pixels; nothing is redrawn.

Writes, in assets/:
  logo-256.png, logo-512.png    the N mark, square, transparent (app icon, README, QEMU window icon)
  logo.ico                      the N mark at 16-256 px (shortcut, launcher window and tray)
  logo-lockup-light.png         the whole logo for light backgrounds (as designed: dark text)
  logo-lockup-dark.png          the whole logo for dark backgrounds (the text in white)
  logo.svg                      the N mark as vectors: its three planes traced from the artwork,
                                each with the gradient sampled from it
and copies logo-256.png and logo.ico to launcher/Assets/; writes the Android app's adaptive icon
(android/app/src/main/res/drawable/ic_launcher_*.xml) from the same vector mark.
"""
import math
import os
import shutil
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
SOURCE = os.path.join(HERE, 'source', 'nexora-logo.png')

MARK = (77, 322, 454, 701)       # the N's box in the source (x0, y0, x1, y1), exclusive ends
LOCKUP = (77, 322, 1458, 701)    # the N, the wordmark and the slogan
TEXT_X = 500                     # the wordmark starts right of this column
DARK_TEXT = (245, 246, 250)      # the wordmark's colour on dark backgrounds


# --- PNG in and out -------------------------------------------------------------------------------
def read_png(path):
    d = open(path, 'rb').read()
    assert d[:8] == b'\x89PNG\r\n\x1a\n', 'not a PNG'
    i, idat = 8, b''
    while i < len(d):
        n, t = struct.unpack('>I4s', d[i:i + 8])
        c = d[i + 8:i + 8 + n]
        if t == b'IHDR':
            w, h, depth, ctype, _, _, interlace = struct.unpack('>IIBBBBB', c)
            assert depth == 8 and ctype == 6 and interlace == 0, 'need 8-bit RGBA, not interlaced'
        elif t == b'IDAT':
            idat += c
        i += 12 + n
    raw, stride = zlib.decompress(idat), w * 4
    px, prev, p = [], bytearray(stride), 0
    for _ in range(h):
        f, line = raw[p], bytearray(raw[p + 1:p + 1 + stride])
        p += 1 + stride
        for x in range(stride):
            a = line[x - 4] if x >= 4 else 0
            b = prev[x]
            c = prev[x - 4] if x >= 4 else 0
            if f == 1:
                line[x] = (line[x] + a) & 255
            elif f == 2:
                line[x] = (line[x] + b) & 255
            elif f == 3:
                line[x] = (line[x] + ((a + b) >> 1)) & 255
            elif f == 4:
                pa, pb, pc = abs(b - c), abs(a - c), abs(a + b - 2 * c)
                line[x] = (line[x] + (a if pa <= pb and pa <= pc else b if pb <= pc else c)) & 255
        px.append(line)
        prev = line
    return w, h, px


def write_png(path, w, h, rows):
    raw = b''.join(b'\0' + bytes(r) for r in rows)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    data = (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))
    if path:
        open(path, 'wb').write(data)
    return data


def write_ico(path, images):
    """images: [(size, png bytes)]: an ICO with PNG frames (Windows Vista and later)."""
    head = struct.pack('<HHH', 0, 1, len(images))
    off = 6 + 16 * len(images)
    entries, data = b'', b''
    for size, blob in images:
        d = 0 if size >= 256 else size
        entries += struct.pack('<BBBBHHII', d, d, 0, 0, 1, 32, len(blob), off + len(data))
        data += blob
    open(path, 'wb').write(head + entries + data)


# --- pixels ---------------------------------------------------------------------------------------
def crop(px, box):
    x0, y0, x1, y1 = box
    out = []
    for y in range(y0, y1):
        line = bytearray(px[y][x0 * 4:x1 * 4])
        for i in range(3, len(line), 4):  # the source's lossy alpha: 250-253 is opaque, 1-4 is empty
            a = line[i]
            line[i] = 255 if a >= 246 else 0 if a <= 4 else a
        out.append(line)
    return out


def pad(rows, w, h, W, H):
    """Centre a w x h image on a transparent W x H canvas."""
    ox, oy = (W - w) // 2, (H - h) // 2
    out = [bytearray(W * 4) for _ in range(H)]
    for y in range(h):
        out[y + oy][ox * 4:(ox + w) * 4] = rows[y]
    return out


def resize(rows, w, h, W, H):
    """Scale with premultiplied alpha: area averaging down, bilinear up."""
    if W >= w:
        out = []
        for Y in range(H):
            sy = min(h - 1.0, max(0.0, (Y + 0.5) * h / H - 0.5))
            y0 = int(sy); y1 = min(h - 1, y0 + 1); fy = sy - y0
            line = bytearray(W * 4)
            for X in range(W):
                sx = min(w - 1.0, max(0.0, (X + 0.5) * w / W - 0.5))
                x0 = int(sx); x1 = min(w - 1, x0 + 1); fx = sx - x0
                acc = [0.0] * 4
                for yy, wy in ((y0, 1 - fy), (y1, fy)):
                    for xx, wx in ((x0, 1 - fx), (x1, fx)):
                        k = wx * wy
                        if not k:
                            continue
                        p = rows[yy][xx * 4:xx * 4 + 4]
                        a = p[3] / 255
                        acc[0] += p[0] * a * k; acc[1] += p[1] * a * k; acc[2] += p[2] * a * k; acc[3] += a * k
                set_px(line, X, acc)
            out.append(line)
        return out
    sx, sy = w / W, h / H
    out = []
    for Y in range(H):
        ya, yb = Y * sy, (Y + 1) * sy
        line = bytearray(W * 4)
        for X in range(W):
            xa, xb = X * sx, (X + 1) * sx
            acc = [0.0] * 4
            for yy in range(int(ya), min(h, int(math.ceil(yb)))):
                wy = min(yb, yy + 1) - max(ya, yy)
                r = rows[yy]
                for xx in range(int(xa), min(w, int(math.ceil(xb)))):
                    k = (min(xb, xx + 1) - max(xa, xx)) * wy
                    a = r[xx * 4 + 3] / 255
                    acc[0] += r[xx * 4] * a * k; acc[1] += r[xx * 4 + 1] * a * k; acc[2] += r[xx * 4 + 2] * a * k; acc[3] += a * k
            area = sx * sy
            set_px(line, X, [v / area for v in acc])
        out.append(line)
    return out


def set_px(line, X, acc):
    a = acc[3]
    if a > 0.002:
        line[X * 4:X * 4 + 4] = bytes((min(255, round(acc[0] / a)), min(255, round(acc[1] / a)),
                                       min(255, round(acc[2] / a)), min(255, round(a * 255))))


def square_mark(mark, size, fill):
    """The mark, scaled so its longer side is fill x size, centred in a size x size square."""
    w, h = MARK[2] - MARK[0], MARK[3] - MARK[1]
    k = fill * size / max(w, h)
    W, H = max(1, round(w * k)), max(1, round(h * k))
    return pad(resize(mark, w, h, W, H), W, H, size, size)


# --- the vector mark ------------------------------------------------------------------------------
# The three planes, in source pixels, traced from the artwork's edges (each edge a line fitted to the
# rows it bounds): the two stems behind, the ribbon in front of both. The stems reach in under the
# ribbon, so no seam shows where they meet. Each vertex is (x, y, corner radius).
LEFT = [(78, 407, 0), (192, 495, 0), (192, 618.3, 6), (78, 700.4, 2)]
RIGHT = [(338, 404.3, 6), (452, 321.9, 2), (452, 600, 0), (338, 512, 0)]
RIBBON = [(78, 407, 2), (174.4, 349.6, 26), (452, 587.5, 3), (452, 603.6, 6), (369, 664, 6)]
# what shows of each stem (its colours are sampled there, not under the ribbon)
VISIBLE = {'left': [(78, 409), (192, 509), (192, 618.3), (78, 700.4)],
           'right': [(338, 404.3), (452, 321.9), (452, 587.5), (338, 489.6)]}


def inside(poly, x, y):
    c = False
    for (ax, ay), (bx, by) in zip(poly, poly[1:] + poly[:1]):
        if (ay > y) != (by > y) and x < ax + (y - ay) * (bx - ax) / (by - ay):
            c = not c
    return c


def sampled_gradient(px, poly, steps=8):
    """The plane's gradient: its direction from a least-squares fit of the brightest-changing channel,
    and its colours sampled from the artwork along that direction."""
    cx = sum(p[0] for p in poly) / len(poly)
    cy = sum(p[1] for p in poly) / len(poly)
    inner = [(cx + (x - cx) * 0.86, cy + (y - cy) * 0.86) for x, y in poly]
    pts = [(x, y) for y in range(300, 710, 2) for x in range(70, 460, 2)
           if inside(inner, x, y) and px[y][x * 4 + 3] > 240]
    n = len(pts)
    mx = sum(p[0] for p in pts) / n
    my = sum(p[1] for p in pts) / n
    sxx = sum((p[0] - mx) ** 2 for p in pts)
    syy = sum((p[1] - my) ** 2 for p in pts)
    sxy = sum((p[0] - mx) * (p[1] - my) for p in pts)
    det = sxx * syy - sxy * sxy
    best = None
    for ch in range(3):
        vals = [px[y][x * 4 + ch] for x, y in pts]
        m = sum(vals) / n
        sxc = sum((p[0] - mx) * (v - m) for p, v in zip(pts, vals))
        syc = sum((p[1] - my) * (v - m) for p, v in zip(pts, vals))
        gx, gy = (sxc * syy - syc * sxy) / det, (syc * sxx - sxc * sxy) / det
        if best is None or gx * gx + gy * gy > best[0] * best[0] + best[1] * best[1]:
            best = (gx, gy)
    d = math.hypot(*best)
    dx, dy = best[0] / d, best[1] / d
    proj = [(x - mx) * dx + (y - my) * dy for x, y in poly]
    t0, t1 = min(proj), max(proj)
    stops = []
    for i in range(steps + 1):
        t = t0 + (t1 - t0) * i / steps
        band = [px[y][x * 4:x * 4 + 3] for x, y in pts if abs((x - mx) * dx + (y - my) * dy - t) < (t1 - t0) / steps / 2]
        if band:
            stops.append((i / steps, tuple(round(sum(c[k] for c in band) / len(band)) for k in range(3))))
    p0 = (mx + dx * t0, my + dy * t0)
    p1 = (mx + dx * t1, my + dy * t1)
    return p0, p1, stops


def rounded_path(poly):
    """An SVG path through the vertices, each corner cut by a curve that starts r before it."""
    n, d = len(poly), []
    for i in range(n):
        (px_, py_, _), (x, y, r), (nx_, ny_, _) = poly[i - 1], poly[i], poly[(i + 1) % n]
        a, b = math.hypot(px_ - x, py_ - y), math.hypot(nx_ - x, ny_ - y)
        r = min(r, a / 2, b / 2)
        s = (x + (px_ - x) * r / a, y + (py_ - y) * r / a)
        e = (x + (nx_ - x) * r / b, y + (ny_ - y) * r / b)
        d.append(f'{"M" if i == 0 else "L"}{s[0]:.1f},{s[1]:.1f}Q{x:.1f},{y:.1f} {e[0]:.1f},{e[1]:.1f}')
    return ''.join(d) + 'Z'


def svg_mark(px):
    x0, y0, x1, y1 = MARK
    parts, defs = [], []
    for name, poly in (('left', LEFT), ('right', RIGHT), ('ribbon', RIBBON)):
        p0, p1, stops = sampled_gradient(px, VISIBLE.get(name) or [(x, y) for x, y, _ in poly])
        defs.append(f'<linearGradient id="nx-{name}" gradientUnits="userSpaceOnUse" '
                    f'x1="{p0[0]:.1f}" y1="{p0[1]:.1f}" x2="{p1[0]:.1f}" y2="{p1[1]:.1f}">' +
                    ''.join(f'<stop offset="{o:.3f}" stop-color="#{c[0]:02X}{c[1]:02X}{c[2]:02X}"/>' for o, c in stops) +
                    '</linearGradient>')
        parts.append(f'<path d="{rounded_path(poly)}" fill="url(#nx-{name})"/>')
    side = max(x1 - x0, y1 - y0) + 24
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    vb = f'{cx - side / 2:.1f} {cy - side / 2:.1f} {side} {side}'
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="512" height="512">'
            '<title>Nexora</title><defs>' + ''.join(defs) + '</defs>' + ''.join(parts) + '</svg>\n')


def android_icons(px, res):
    """The Android app's adaptive icon: the vector mark on white, and a one-colour copy for themed icons.
    The mark fits the 66 dp circle every launcher mask keeps (108 dp canvas, 46 dp mark)."""
    x0, y0, x1, y1 = MARK
    k = 46 / max(x1 - x0, y1 - y0)
    tx, ty = 54 - (x0 + x1) / 2 * k, 54 - (y0 + y1) / 2 * k
    head = ('<?xml version="1.0" encoding="utf-8"?>\n'
            '<!-- Made by assets/make-logo.py from the Nexora logo: do not edit by hand -->\n'
            '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n'
            '    xmlns:aapt="http://schemas.android.com/aapt"\n'
            '    android:width="108dp" android:height="108dp"\n'
            '    android:viewportWidth="108" android:viewportHeight="108">\n')
    group = f'  <group android:scaleX="{k:.6f}" android:scaleY="{k:.6f}" android:translateX="{tx:.4f}" android:translateY="{ty:.4f}">\n'
    fg, mono = [head, group], [head, group]
    for name, poly in (('left', LEFT), ('right', RIGHT), ('ribbon', RIBBON)):
        p0, p1, stops = sampled_gradient(px, VISIBLE.get(name) or [(x, y) for x, y, _ in poly])
        d = rounded_path(poly)
        fg.append(f'    <path android:pathData="{d}">\n'
                  '      <aapt:attr name="android:fillColor">\n'
                  f'        <gradient android:type="linear" android:startX="{p0[0]:.1f}" android:startY="{p0[1]:.1f}" '
                  f'android:endX="{p1[0]:.1f}" android:endY="{p1[1]:.1f}">\n' +
                  ''.join(f'          <item android:offset="{o:.3f}" android:color="#FF{c[0]:02X}{c[1]:02X}{c[2]:02X}"/>\n' for o, c in stops) +
                  '        </gradient>\n      </aapt:attr>\n    </path>\n')
        mono.append(f'    <path android:pathData="{d}" android:fillColor="#FFFFFFFF"/>\n')
    for parts in (fg, mono):
        parts.append('  </group>\n</vector>\n')
    w = lambda name, text: open(os.path.join(res, name), 'w', encoding='utf-8', newline='\n').write(text)
    w('ic_launcher_foreground.xml', ''.join(fg))
    w('ic_launcher_monochrome.xml', ''.join(mono))
    w('ic_launcher_background.xml', head + '  <path android:pathData="M0,0h108v108h-108z" android:fillColor="#FFFFFFFF"/>\n</vector>\n')


# --- all of it ------------------------------------------------------------------------------------
def main():
    w, h, px = read_png(SOURCE)
    assert (w, h) == (1536, 1024), f'unexpected source size {w}x{h}: check MARK and LOCKUP'
    mark = crop(px, MARK)

    pngs = {}
    for size in (16, 24, 32, 48, 64, 128, 256, 512):
        fill = 0.96 if size <= 32 else 0.9  # small icons use more of their square
        rows = square_mark(mark, size, fill)
        pngs[size] = write_png(None, size, size, rows)
    open(os.path.join(HERE, 'logo-256.png'), 'wb').write(pngs[256])
    open(os.path.join(HERE, 'logo-512.png'), 'wb').write(pngs[512])
    write_ico(os.path.join(HERE, 'logo.ico'), [(s, pngs[s]) for s in (16, 24, 32, 48, 64, 128, 256)])

    lx0, ly0, lx1, ly1 = LOCKUP
    lw, lh, m = lx1 - lx0, ly1 - ly0, 24
    light = pad(crop(px, LOCKUP), lw, lh, lw + 2 * m, lh + 2 * m)
    write_png(os.path.join(HERE, 'logo-lockup-light.png'), lw + 2 * m, lh + 2 * m, light)
    dark = [bytearray(r) for r in light]
    for r in dark:
        for x in range(TEXT_X - lx0 + m, lw + 2 * m):
            if r[x * 4 + 3]:
                r[x * 4:x * 4 + 3] = bytes(DARK_TEXT)
    write_png(os.path.join(HERE, 'logo-lockup-dark.png'), lw + 2 * m, lh + 2 * m, dark)

    open(os.path.join(HERE, 'logo.svg'), 'w', encoding='utf-8', newline='\n').write(svg_mark(px))

    launcher = os.path.join(HERE, '..', 'launcher', 'Assets')
    shutil.copyfile(os.path.join(HERE, 'logo-256.png'), os.path.join(launcher, 'logo-256.png'))
    shutil.copyfile(os.path.join(HERE, 'logo.ico'), os.path.join(launcher, 'logo.ico'))
    res = os.path.join(HERE, '..', 'android', 'app', 'src', 'main', 'res', 'drawable')
    if os.path.isdir(res):
        android_icons(px, res)
    print('logo-256.png logo-512.png logo.ico logo-lockup-light.png logo-lockup-dark.png logo.svg (+ launcher/Assets, android icon)')


if __name__ == '__main__':
    main()
