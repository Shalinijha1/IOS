"""Generate the Nexora logo files from one geometry, with Python's standard library only.

  python assets/make-logo.py

The mark is a geometric N in three planes: two stems in deep electric blue and violet, and a lit
diagonal between them in a single blue-to-violet gradient, set apart by thin gaps so the letter
reads as a folded ribbon. The app icon puts the mark on a dark rounded tile, which holds on light
and dark backgrounds alike; the bare mark is for places that draw their own background.

Writes, in assets/:
  logo.svg, logo-small.svg   the app icon (the small one has no gaps, for 32 px and below)
  logo-mark.svg              the mark alone, transparent
  logo-wordmark-dark.svg     mark + "Nexora" + slogan, for dark backgrounds
  logo-wordmark-light.svg    the same, for light backgrounds
  banner.svg                 the README banner
  logo-256.png, logo-512.png the app icon, transparent corners (README, QEMU window icon)
  logo-mark-512.png          the mark alone, transparent
  logo.ico                   16-256 px (shortcut, launcher window)
and copies logo-256.png and logo.ico to launcher/Assets/.
"""
import math
import os
import shutil
import struct
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))

BLUE = '#2E7BFF'      # electric blue: gradient start
VIOLET = '#8B5CF6'    # violet: gradient end
STEM_L = '#1D5FE6'    # left stem, a shade deeper than the gradient's start
STEM_R = '#6E3FE0'    # right stem, a shade deeper than the gradient's end
TILE_TOP = '#131A33'
TILE_BOTTOM = '#0A0E1D'
INK_DARK = '#F5F6FA'  # wordmark on dark
INK_LIGHT = '#0E1222' # wordmark on light

# --- geometry, in a 512 x 512 box --------------------------------------------------------------
X0, X1, Y0, Y1, W = 140, 372, 128, 384, 60  # the N's box and stem width


def n_planes(gap):
    """The three planes of the N: (left stem, diagonal, right stem), as polygons."""
    k = (Y1 - Y0) / (X1 - W - X0)               # the diagonal's slope (dy/dx)
    v = gap / math.cos(math.atan(k)) if gap else 0  # a gap across the diagonal, measured vertically
    xl = X0 + W                                  # left stem's right edge
    xr = X1 - W                                  # right stem's left edge
    left = [(X0, Y1), (X0, Y0 + v), (xl, Y0 + (xl - X0) * k + v), (xl, Y1)]
    diag = [(X0, Y0), (xl, Y0), (X1, Y1), (xr, Y1)]
    right = [(xr, Y0), (X1, Y0), (X1, Y1 - v), (xr, Y0 + (xr - xl) * k - v)]
    return left, diag, right


def rounded_rect(x, y, w, h, r, steps=24):
    pts = []
    for cx, cy, a0 in ((x + w - r, y + r, -90), (x + w - r, y + h - r, 0), (x + r, y + h - r, 90), (x + r, y + r, 180)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            pts.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return pts


TILE = (16, 16, 480, 480, 108)
GRAD = ((X0, Y0), (X1, Y1))       # the diagonal's gradient vector
TILE_GRAD = ((0, 16), (0, 496))


# --- SVG ------------------------------------------------------------------------------------------
def poly(pts):
    return ' '.join(f'{x:.2f},{y:.2f}' for x, y in pts)


def mark_svg(gap, ox=0, oy=0, scale=1.0):
    left, diag, right = n_planes(gap)
    t = f' transform="translate({ox} {oy}) scale({scale})"' if (ox or oy or scale != 1) else ''
    return (f'<g{t}>'
            f'<polygon points="{poly(left)}" fill="{STEM_L}"/>'
            f'<polygon points="{poly(right)}" fill="{STEM_R}"/>'
            f'<polygon points="{poly(diag)}" fill="url(#nx-diag)"/>'
            '</g>')


def defs(scale=1.0, ox=0, oy=0):
    (gx0, gy0), (gx1, gy1) = GRAD
    return ('<defs>'
            f'<linearGradient id="nx-diag" gradientUnits="userSpaceOnUse" x1="{ox + gx0 * scale:.2f}" y1="{oy + gy0 * scale:.2f}" '
            f'x2="{ox + gx1 * scale:.2f}" y2="{oy + gy1 * scale:.2f}">'
            f'<stop offset="0" stop-color="{BLUE}"/><stop offset="1" stop-color="{VIOLET}"/></linearGradient>'
            f'<linearGradient id="nx-tile" x1="0" y1="0" x2="0" y2="1">'
            f'<stop offset="0" stop-color="{TILE_TOP}"/><stop offset="1" stop-color="{TILE_BOTTOM}"/></linearGradient>'
            '</defs>')


def icon_svg(gap):
    x, y, w, h, r = TILE
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">'
            '<title>Nexora</title>' + defs() +
            f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="url(#nx-tile)"/>'
            f'<rect x="{x + 1}" y="{y + 1}" width="{w - 2}" height="{h - 2}" rx="{r - 1}" fill="none" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="2"/>'
            + mark_svg(gap) + '</svg>\n')


def bare_mark_svg():
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="120 108 272 296" width="272" height="296">'
            '<title>Nexora</title>' + defs() + mark_svg(12) + '</svg>\n')


FONT = "'Segoe UI Variable Display','Segoe UI','Inter','SF Pro Display','Helvetica Neue',Arial,sans-serif"


def wordmark_svg(ink, sub):
    s = 0.25  # the mark at 128 px tall in a 128-unit-high lockup
    ox, oy = -X0 * s + 8, -Y0 * s + 32
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 128" width="560" height="128">'
            '<title>Nexora: Beyond the Ordinary.</title>' + defs(s, ox, oy) + mark_svg(12, ox, oy, s) +
            f'<text x="104" y="76" font-family="{FONT}" font-size="58" font-weight="600" letter-spacing="1" fill="{ink}">Nexora</text>'
            f'<text x="106" y="104" font-family="{FONT}" font-size="17" font-weight="400" letter-spacing="2.2" fill="{sub}">BEYOND THE ORDINARY.</text>'
            '</svg>\n')


def banner_svg():
    s = 0.62
    ox, oy = 150 - X0 * s, 180 - Y0 * s
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 480" width="1280" height="480">'
            '<title>Nexora: Beyond the Ordinary. iOS, watchOS, visionOS and tvOS in a window on Windows.</title>'
            + defs(s, ox, oy).replace('</defs>', '') +
            '<radialGradient id="nx-glow" cx="0.2" cy="0.5" r="0.55">'
            '<stop offset="0" stop-color="#3A4CFF" stop-opacity="0.18"/><stop offset="1" stop-color="#3A4CFF" stop-opacity="0"/></radialGradient>'
            '</defs>'
            '<rect width="1280" height="480" rx="28" fill="#0B0F1E"/>'
            '<rect width="1280" height="480" rx="28" fill="url(#nx-glow)"/>'
            '<rect x="0.5" y="0.5" width="1279" height="479" rx="27.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.08"/>'
            + mark_svg(12, ox, oy, s) +
            f'<text x="430" y="232" font-family="{FONT}" font-size="104" font-weight="600" letter-spacing="2" fill="{INK_DARK}">Nexora</text>'
            f'<text x="436" y="288" font-family="{FONT}" font-size="26" font-weight="400" letter-spacing="5" fill="#A9B0FF">BEYOND THE ORDINARY.</text>'
            f'<text x="436" y="352" font-family="{FONT}" font-size="24" font-weight="400" fill="#9AA0B4">iOS, watchOS, visionOS and tvOS in a window on your Windows PC.</text>'
            '</svg>\n')


# --- raster ---------------------------------------------------------------------------------------
def hexrgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def gradient(c0, c1, p0, p1):
    a, b = hexrgb(c0), hexrgb(c1)
    dx, dy = p1[0] - p0[0], p1[1] - p0[1]
    d2 = dx * dx + dy * dy

    def f(x, y):
        t = ((x - p0[0]) * dx + (y - p0[1]) * dy) / d2
        return lerp(a, b, min(1.0, max(0.0, t)))
    return f


def flat(c):
    rgb = hexrgb(c)
    return lambda x, y: rgb


def render(shapes, size, ss=6):
    """shapes: [(polygon in 512 units, paint(x, y) -> rgb in 512 units, alpha)]. Returns RGBA bytes rows."""
    k = size / 512
    px = [[0.0, 0.0, 0.0, 0.0] for _ in range(size * size)]  # premultiplied
    for pts, paint, alpha in shapes:
        sp = [(x * k, y * k) for x, y in pts]
        edges = list(zip(sp, sp[1:] + sp[:1]))
        ymin = max(0, int(min(p[1] for p in sp)))
        ymax = min(size - 1, int(math.ceil(max(p[1] for p in sp))))
        for row in range(ymin, ymax + 1):
            cov = {}
            for sub in range(ss):
                sy = row + (sub + 0.5) / ss
                xs = []
                for (ax, ay), (bx, by) in edges:
                    if (ay <= sy < by) or (by <= sy < ay):
                        xs.append(ax + (sy - ay) * (bx - ax) / (by - ay))
                xs.sort()
                for i in range(0, len(xs) - 1, 2):
                    x0, x1 = max(0.0, xs[i]), min(float(size), xs[i + 1])
                    if x1 <= x0:
                        continue
                    for c in range(int(x0), min(size, int(math.ceil(x1)))):
                        o = min(x1, c + 1) - max(x0, c)
                        if o > 0:
                            cov[c] = cov.get(c, 0.0) + o / ss
            for c, a in cov.items():
                a = min(1.0, a) * alpha
                r, g, b = paint((c + 0.5) / k, (row + 0.5) / k)
                p = px[row * size + c]
                inv = 1 - a
                p[0] = r * a + p[0] * inv
                p[1] = g * a + p[1] * inv
                p[2] = b * a + p[2] * inv
                p[3] = a + p[3] * inv
    out = []
    for y in range(size):
        line = bytearray()
        for x in range(size):
            r, g, b, a = px[y * size + x]
            if a > 0:
                line += bytes((round(min(1, r / a) * 255), round(min(1, g / a) * 255), round(min(1, b / a) * 255), round(a * 255)))
            else:
                line += b'\0\0\0\0'
        out.append(bytes(line))
    return out


def png(rows, size):
    raw = b''.join(b'\0' + r for r in rows)

    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return (b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) +
            chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def ico(images):
    """images: [(size, png bytes)]: a Vista-style ICO with PNG frames."""
    head = struct.pack('<HHH', 0, 1, len(images))
    off = 6 + 16 * len(images)
    entries, data = b'', b''
    for size, blob in images:
        d = 0 if size >= 256 else size
        entries += struct.pack('<BBBBHHII', d, d, 0, 0, 1, 32, len(blob), off + len(data))
        data += blob
    return head + entries + data


def icon_shapes(gap):
    left, diag, right = n_planes(gap)
    return [(rounded_rect(*TILE), gradient(TILE_TOP, TILE_BOTTOM, *TILE_GRAD), 1.0),
            (left, flat(STEM_L), 1.0), (right, flat(STEM_R), 1.0),
            (diag, gradient(BLUE, VIOLET, *GRAD), 1.0)]


def mark_shapes():
    left, diag, right = n_planes(12)
    # the mark alone, scaled up to fill the 512 box with a small margin
    s = 448 / (Y1 - Y0)
    cx, cy = (X0 + X1) / 2, (Y0 + Y1) / 2
    tf = lambda pts: [((x - cx) * s + 256, (y - cy) * s + 256) for x, y in pts]
    g0, g1 = GRAD
    return [(tf(left), flat(STEM_L), 1.0), (tf(right), flat(STEM_R), 1.0),
            (tf(diag), gradient(BLUE, VIOLET, tf([g0])[0], tf([g1])[0]), 1.0)]


def main():
    w = lambda name, text: open(os.path.join(HERE, name), 'w', encoding='utf-8', newline='\n').write(text)
    w('logo.svg', icon_svg(12))
    w('logo-small.svg', icon_svg(0))
    w('logo-mark.svg', bare_mark_svg())
    w('logo-wordmark-dark.svg', wordmark_svg(INK_DARK, '#A9B0FF'))
    w('logo-wordmark-light.svg', wordmark_svg(INK_LIGHT, '#5B4FD6'))
    w('banner.svg', banner_svg())

    pngs = {}
    for size in (16, 24, 32, 48, 64, 128, 256, 512):
        pngs[size] = png(render(icon_shapes(12 if size > 32 else 0), size), size)
    open(os.path.join(HERE, 'logo-256.png'), 'wb').write(pngs[256])
    open(os.path.join(HERE, 'logo-512.png'), 'wb').write(pngs[512])
    open(os.path.join(HERE, 'logo-mark-512.png'), 'wb').write(png(render(mark_shapes(), 512), 512))
    open(os.path.join(HERE, 'logo.ico'), 'wb').write(ico([(s, pngs[s]) for s in (16, 24, 32, 48, 64, 128, 256)]))

    launcher = os.path.join(HERE, '..', 'launcher', 'Assets')
    shutil.copyfile(os.path.join(HERE, 'logo-256.png'), os.path.join(launcher, 'logo-256.png'))
    shutil.copyfile(os.path.join(HERE, 'logo.ico'), os.path.join(launcher, 'logo.ico'))
    print('logo.svg logo-small.svg logo-mark.svg logo-wordmark-dark.svg logo-wordmark-light.svg banner.svg')
    print('logo-256.png logo-512.png logo-mark-512.png logo.ico (+ launcher/Assets)')


if __name__ == '__main__':
    main()
