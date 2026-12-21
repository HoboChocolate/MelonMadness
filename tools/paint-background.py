#!/usr/bin/env python3
"""Melon Madness - paints the background.

A harbour at sunset seen from low down behind a row of crates: the produce
fills the bottom of the frame, the water and a ship sit behind it, and the
sun is low and straight ahead.

How it is made:

  * The sky, sea and ship are drawn with cairo. They end up heavily
    blurred, so flat vector shapes are all they need to be.

  * Everything in front - every piece of fruit, every board - is shaded
    per pixel with numpy instead. Each one gets a surface: a noise height
    field is built for it, the surface normal is bent by the slope of that
    field, and the result is lit with a key light, a warm rim from the sun
    behind, and a specular highlight. That is what gives peel, grain and
    bloom rather than a smooth gradient.

  * The scene is built in four depth layers, each blurred by a different
    amount before they are stacked, which is where the depth of field
    comes from: water soft, middle distance sharp, nearest crate soft.

    python3 tools/paint-background.py [out.jpg]

Needs: pip install cairocffi pillow numpy
"""

import math
import random
import sys

import cairocffi as cairo
import numpy as np
from PIL import Image, ImageFilter, ImageEnhance

W, H = 1536, 2048
HORIZON = int(H * 0.30)
CRATE_TOP = int(H * 0.45)

random.seed(11)
RNG = np.random.default_rng(1109)


# --------------------------------------------------------------- colour

def rgb(h):
    h = h.lstrip('#')
    return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)], dtype=np.float32)


def mix(c1, c2, t):
    """Blend two hex colours; returns a hex string so it can be passed on."""
    a, b = rgb(c1), rgb(c2)
    v = a + (b - a) * float(t)
    return '#%02x%02x%02x' % tuple(int(max(0, min(1, x)) * 255) for x in v)


def jitter_rgb(colour, amount=0.08):
    c = rgb(colour) if isinstance(colour, str) else colour.copy()
    c = c * (1 + RNG.uniform(-amount, amount))
    c[0] += RNG.uniform(-amount, amount) * 0.3
    c[2] -= RNG.uniform(-amount, amount) * 0.25
    return np.clip(c, 0, 1)


def unit(v):
    return v / np.linalg.norm(v)


# ---------------------------------------------------------------- noise

def _fbm(size, octaves, start, rng):
    acc = np.zeros((size, size), np.float32)
    amp, total, freq = 1.0, 0.0, start
    for _ in range(octaves):
        s = max(2, int(freq))
        small = rng.random((s, s)).astype(np.float32)
        up = Image.fromarray((small * 255).astype(np.uint8)).resize((size, size), Image.BICUBIC)
        acc += amp * (np.asarray(up, dtype=np.float32) / 255.0)
        total += amp
        amp *= 0.5
        freq *= 2
    return acc / total


print('building noise...', flush=True)
POOL = [_fbm(192, 5, 3, np.random.default_rng(900 + i)) for i in range(14)]
FINE = [_fbm(192, 4, 14, np.random.default_rng(700 + i)) for i in range(10)]


def sample(pool, h, w, stretch=1.0):
    """A random crop of a noise tile, resized to (h, w). stretch > 1 pulls
    the pattern out sideways, which is what wood grain wants."""
    tile = pool[RNG.integers(0, len(pool))]
    n = tile.shape[0]
    cw = int(RNG.integers(n // 3, n))
    ch = max(2, int(cw / max(stretch, 0.05)))
    ch = min(ch, n)
    x0 = int(RNG.integers(0, n - cw + 1))
    y0 = int(RNG.integers(0, n - ch + 1))
    crop = tile[y0:y0 + ch, x0:x0 + cw]
    img = Image.fromarray((crop * 255).astype(np.uint8)).resize((w, h), Image.BILINEAR)
    return np.asarray(img, dtype=np.float32) / 255.0


# ------------------------------------------------------------- lighting

VIEW = np.array([0.0, 0.0, 1.0], np.float32)

KEY = unit(np.array([-0.40, -0.50, 0.77], np.float32))   # front, upper left
BACK = unit(np.array([0.06, -0.58, -0.81], np.float32))  # the low sun, behind
HALF = unit(KEY + VIEW)
SUN = rgb('#ffcf96')


def set_light(key, back, sun):
    """Each scene is lit differently: a low sun behind the crates, midday
    coming down through a canopy, or one hard star out in the dark."""
    global KEY, BACK, HALF, SUN
    KEY = unit(np.array(key, np.float32))
    BACK = unit(np.array(back, np.float32))
    HALF = unit(KEY + VIEW)
    SUN = rgb(sun)


def light(nx, ny, nz, colour, gloss, rim, shininess, ambient=0.30):
    diffuse = np.clip(nx * KEY[0] + ny * KEY[1] + nz * KEY[2], 0, 1)
    rimv = np.clip(nx * BACK[0] + ny * BACK[1] + nz * BACK[2], 0, 1) ** 2.4
    spec = np.clip(nx * HALF[0] + ny * HALF[1] + nz * HALF[2], 0, 1) ** shininess

    shade = (ambient + 0.82 * diffuse)[..., None]
    out = colour * shade
    out = out + SUN * (rimv * rim)[..., None]
    out = out + (spec * gloss)[..., None]
    return out


# ------------------------------------------------------------- the canvas

class Layer(object):
    """Straight-alpha RGBA canvas that things get painted onto, back first."""

    def __init__(self):
        self.rgb = np.zeros((H, W, 3), np.float32)
        self.a = np.zeros((H, W), np.float32)

    def over(self, x, y, rgb_patch, alpha):
        ph, pw = alpha.shape
        x0, y0 = int(x), int(y)
        sx0, sy0 = max(0, -x0), max(0, -y0)
        dx0, dy0 = max(0, x0), max(0, y0)
        dx1, dy1 = min(W, x0 + pw), min(H, y0 + ph)
        if dx1 <= dx0 or dy1 <= dy0:
            return
        sx1, sy1 = sx0 + (dx1 - dx0), sy0 + (dy1 - dy0)

        src_c = rgb_patch[sy0:sy1, sx0:sx1]
        src_a = alpha[sy0:sy1, sx0:sx1][..., None]
        dst_c = self.rgb[dy0:dy1, dx0:dx1]
        dst_a = self.a[dy0:dy1, dx0:dx1][..., None]

        self.rgb[dy0:dy1, dx0:dx1] = src_c * src_a + dst_c * (1 - src_a)
        self.a[dy0:dy1, dx0:dx1] = (src_a + dst_a * (1 - src_a))[..., 0]

    def to_pil(self):
        out = np.dstack([np.clip(self.rgb, 0, 1) * 255,
                         np.clip(self.a, 0, 1) * 255]).astype(np.uint8)
        return Image.fromarray(out, 'RGBA')


def shadow_blob(layer, cx, cy, rx, ry, strength=0.55):
    d = int(max(4, rx * 2.6))
    dh = int(max(4, ry * 2.6))
    lin_x = np.linspace(-1.3, 1.3, d, dtype=np.float32)
    lin_y = np.linspace(-1.3, 1.3, dh, dtype=np.float32)
    xx, yy = np.meshgrid(lin_x, lin_y)
    r = np.sqrt(xx * xx + yy * yy)
    a = np.clip(1 - r, 0, 1) ** 1.6 * strength
    col = np.zeros((dh, d, 3), np.float32)
    col[..., 0] = 0.07
    col[..., 1] = 0.04
    col[..., 2] = 0.03
    layer.over(cx - d / 2, cy - dh / 2, col, a)


# --------------------------------------------------------------- produce

def shade_piece(d, colour, squash=1.0, taper=0.0, bump=0.35, fine=0.5,
                gloss=0.5, rim=0.95, shininess=46, pattern=None, ambient=0.30):
    """One piece of produce, shaded per pixel over a bumped surface."""
    lin = np.linspace(-1, 1, d, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)

    ys = yy / squash
    if taper:
        t = np.clip((ys + 1) * 0.5, 0, 1)
        xs = xx / np.maximum(1.0 - taper * t, 0.18)
    else:
        xs = xx

    rr = xs * xs + ys * ys
    nz = np.sqrt(np.clip(1.0 - rr, 0, 1))
    alpha = np.clip((1.0 - np.sqrt(np.clip(rr, 0, 4))) * d * 0.45, 0, 1)

    # the surface: a slow swell plus a fine grain, bent into the normal
    height = sample(POOL, d, d) * bump + sample(FINE, d, d) * fine * 0.5
    mottle = sample(POOL, d, d)

    base = np.repeat(np.repeat(colour.reshape(1, 1, 3), d, 0), d, 1)
    base = base * (0.93 + 0.14 * mottle)[..., None]

    if pattern == 'citrus':
        pits = sample(FINE, d, d)
        height = height + pits * 1.2
        base = base * (0.95 + 0.10 * pits)[..., None]
    elif pattern == 'melon':
        stripe = np.sin(np.arctan2(xs, np.maximum(nz, 1e-3)) * 5.0 + mottle * 3.4)
        band = np.clip(stripe * 1.5, -1, 1) * 0.5 + 0.5
        base = base * (0.54 + 0.68 * band)[..., None]
    elif pattern == 'berry':
        bloom = np.clip(0.55 - rr, 0, 1) * 0.5
        base = base * (1 - bloom * 0.5)[..., None] + np.array([0.72, 0.76, 0.86], np.float32) * bloom[..., None] * 0.5
    elif pattern == 'seeds':
        grid = np.sin(xs * 19.0 + ys * 4.0) * np.sin(ys * 16.0)
        seeds = np.clip(grid, 0, 1) ** 8
        height = height - seeds * 0.8
        base = base * (1 - seeds * 0.35)[..., None] \
            + np.array([0.92, 0.84, 0.58], np.float32) * (seeds * 0.45)[..., None]

    # The bump only nudges the normal. Scale it by the size of the piece and
    # it swamps the curve of the fruit, which is what turns a crate of
    # oranges into one orange blob.
    gy, gx = np.gradient(height)
    k = 2.4
    nx = xs - gx * k
    ny = ys - gy * k
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    nx, ny, nz2 = nx / length, ny / length, nz / length

    out = light(nx, ny, nz2, base, gloss, rim, shininess, ambient)
    # a piece has to read as a separate object in a heap of its own kind,
    # so the edge turns down sharply
    out = out * (0.42 + 0.58 * np.clip(nz, 0, 1) ** 0.4)[..., None]
    return np.clip(out, 0, 1.6), alpha


def stalk(layer, cx, cy, r, green='#2c4a1c'):
    """The little dried calyx on a tomato. Small and dark: a bright green
    star is the fastest way to make fruit look like a cartoon."""
    d = int(max(4, r * 0.62))
    if d < 5:
        return
    lin = np.linspace(-1, 1, d, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    ang = np.arctan2(yy, xx)
    rad = np.sqrt(xx * xx + yy * yy)
    petals = 0.4 + 0.6 * np.abs(np.cos(ang * 2.5 + RNG.uniform(0, 3))) ** 1.6
    alpha = np.clip((petals - rad) * d * 0.5, 0, 1) * 0.85
    shade = np.clip(1 - rad, 0, 1)
    col = rgb(green) * (0.55 + 0.7 * shade)[..., None]
    col = col + SUN * (shade ** 3 * 0.22)[..., None]
    layer.over(cx - d / 2, cy - r * 0.74 - d / 2, np.clip(col, 0, 1), alpha)


AMBIENT = 0.30          # scenes with no bounced light turn this down


def piece(layer, kind, x, y, r):
    d = int(max(6, r * 2.3))
    if kind == 'apple':
        rgbp, a = shade_piece(d, jitter_rgb('#b81d22'), squash=0.94, gloss=0.62,
                              rim=1.0, shininess=60)
    elif kind == 'orange':
        rgbp, a = shade_piece(d, jitter_rgb('#e8730a'), bump=0.14, fine=0.75,
                              gloss=0.3, rim=0.95, shininess=26, pattern='citrus')
    elif kind == 'lemon':
        rgbp, a = shade_piece(d, jitter_rgb('#ddb614'), squash=0.74, bump=0.2,
                              fine=1.0, gloss=0.3, rim=0.95, shininess=26,
                              pattern='citrus')
    elif kind == 'melon':
        rgbp, a = shade_piece(d, jitter_rgb('#55913c', 0.05), squash=0.93,
                              bump=0.45, fine=0.35, gloss=0.26, rim=0.8,
                              shininess=30, pattern='melon')
    elif kind == 'berry':
        rgbp, a = shade_piece(d, jitter_rgb('#27325f', 0.14), bump=0.25, fine=0.4,
                              gloss=0.12, rim=0.5, shininess=18, pattern='berry')
    elif kind == 'grape':
        rgbp, a = shade_piece(d, jitter_rgb('#4a2566', 0.12), squash=0.9, bump=0.2,
                              fine=0.3, gloss=0.45, rim=0.7, shininess=50,
                              pattern='berry')
    elif kind == 'strawberry':
        rgbp, a = shade_piece(d, jitter_rgb('#bd1a2e'), squash=0.82, taper=0.52,
                              bump=0.25, fine=0.5, gloss=0.5, rim=0.95,
                              shininess=40, pattern='seeds')
    else:
        rgbp, a = shade_piece(d, jitter_rgb('#b81d22'))

    shadow_blob(layer, x + r * 0.08, y + r * 0.62, r * 1.3, r * 0.75, 0.72)
    layer.over(x - d / 2, y - d / 2, rgbp, a)
    if kind == 'strawberry' or (kind == 'apple' and RNG.random() < 0.55):
        stalk(layer, x, y, r * 0.8)


def cluster(layer, kind, x, y, r):
    """Grapes and the like: several small ones in a bunch."""
    pts = [(0, -0.45), (-0.38, -0.2), (0.38, -0.2), (-0.2, 0.12),
           (0.2, 0.12), (-0.36, 0.42), (0.36, 0.42), (0, 0.46), (0, 0.8)]
    shadow_blob(layer, x, y + r * 0.8, r * 1.3, r * 0.5, 0.5)
    for px, py in pts:
        piece(layer, kind, x + px * r, y + py * r * 0.85, r * 0.36)


# ----------------------------------------------------------------- wood

def board(layer, x, y, w, h, tone=0.0, lit=0.0):
    """A sawn board. The grain is in the colour and in the surface: the same
    field that darkens the wood also bends the normal, so the grain catches
    the light instead of looking printed on."""
    w, h = int(max(2, w)), int(max(2, h))

    # long grain, pulled hard along the length of the board
    coarse = sample(POOL, h, w, stretch=18.0)
    fine = sample(FINE, h, w, stretch=26.0)
    rings = np.sin(coarse * 9.0 + fine * 2.2) * 0.5 + 0.5
    rings = rings ** 1.6                      # sharpen the dark lines

    pale = rgb('#7d5731') * (1.0 - tone * 0.45)
    dark = rgb('#2b1708') * (1.0 - tone * 0.25)
    base = dark + (pale - dark) * (0.18 + 0.82 * rings)[..., None]

    # weathering: broad grey-brown patches, and a few darker stains
    weather = sample(POOL, h, w, stretch=3.0)
    base = base * (0.78 + 0.38 * weather)[..., None]
    base = base + np.array([0.06, 0.05, 0.045], np.float32) * (weather ** 3)[..., None]

    # sawn ends and the join between planks
    if w > 40:
        step = max(24, int(w / 3.2))
        for jx in range(step, w, step):
            lo, hi = max(0, jx - 2), min(w, jx + 2)
            base[:, lo:hi] *= 0.55

    gy, gx = np.gradient(rings * 1.4 + fine * 0.8)
    nx = -gx * 7.0
    ny = -gy * 7.0
    nz = np.ones_like(nx)
    length = np.sqrt(nx * nx + ny * ny + nz * nz)
    out = light(nx / length, ny / length, nz / length, base,
                gloss=0.02, rim=0.18, shininess=10, ambient=0.38)

    # a board is lit along its top edge and falls away underneath
    ramp = np.linspace(1.0, 0.46, h, dtype=np.float32)[:, None, None]
    out = out * ramp
    edge = max(1, int(h * 0.09))
    out[:edge] += SUN * (0.22 + 0.5 * lit)
    out[-max(1, int(h * 0.12)):] *= 0.45        # shadow under the lip

    alpha = np.ones((h, w), np.float32)
    layer.over(x, y, np.clip(out, 0, 1.4), alpha)


# --------------------------------------------------------------- crates

def heap(layer, kind, left, top, w, h, piece_r, rows=5, density=1.0):
    pieces = []
    count = int((w / (w * piece_r * 1.5)) * rows * density)
    for _ in range(count):
        t = random.random()
        depth = random.random()
        px = left + w * 0.02 + t * w * 0.96
        mound = math.cos((t - 0.5) * math.pi * 1.05)
        py = top + h * 0.10 + depth * h * 0.52 - mound * h * 0.15
        pr = w * piece_r * random.uniform(0.8, 1.2)
        pieces.append((py, px, pr))
    pieces.sort(key=lambda p: p[0])
    for py, px, pr in pieces:
        if kind == 'grape':
            cluster(layer, 'grape', px, py, pr * 1.3)
        else:
            piece(layer, kind, px, py, pr)


def crate(layer, cx, top, w, h, kind, density=1.0, piece_r=0.075, rows=5):
    left = cx - w / 2
    shadow_blob(layer, cx, top + h * 0.95, w * 0.62, h * 0.5, 0.5)

    board(layer, left, top, w, h * 0.13, tone=0.35)              # far rim
    heap(layer, kind, left, top, w, h, piece_r, rows, density)

    crate_front(layer, left, top, w, h)


def crate_front(layer, left, top, w, h):
    front = top + h * 0.50
    board_h = h * 0.5 / 3
    for i in range(3):
        board(layer, left, front + i * board_h, w, board_h * 0.93,
              tone=i * 0.1, lit=1.0 if i == 0 else 0.3)
    for sx in (left, left + w - w * 0.07):
        board(layer, sx, front - h * 0.06, w * 0.07, h * 0.58, tone=0.4, lit=0.55)


def berry_crate(layer, cx, top, w, h):
    left = cx - w / 2
    shadow_blob(layer, cx, top + h * 0.95, w * 0.62, h * 0.5, 0.5)
    board(layer, left, top, w, h * 0.13, tone=0.35)

    bed = np.zeros((int(h * 0.55), int(w), 3), np.float32)
    bed[..., :] = rgb('#101631')
    layer.over(left, top + h * 0.04, bed, np.ones(bed.shape[:2], np.float32))

    pieces = []
    for _ in range(int(w * h / 520)):
        px = left + random.uniform(w * 0.02, w * 0.98)
        py = top + random.uniform(h * 0.06, h * 0.56)
        pieces.append((py, px, w * random.uniform(0.024, 0.034)))
    pieces.sort(key=lambda p: p[0])
    for py, px, pr in pieces:
        piece(layer, 'berry', px, py, pr)

    crate_front(layer, left, top, w, h)


# ------------------------------------------------------- sky, sea, ship

def _lin(x0, y0, x1, y1, stops):
    grad = cairo.LinearGradient(x0, y0, x1, y1)
    for offset, colour, alpha in stops:
        r, g, b = rgb(colour)
        grad.add_color_stop_rgba(offset, float(r), float(g), float(b), alpha)
    return grad


def _rad(cx, cy, r0, r1, stops, fx=None, fy=None):
    grad = cairo.RadialGradient(cx if fx is None else fx,
                                cy if fy is None else fy, r0, cx, cy, r1)
    for offset, colour, alpha in stops:
        r, g, b = rgb(colour)
        grad.add_color_stop_rgba(offset, float(r), float(g), float(b), alpha)
    return grad


def _solid(ctx, colour, alpha=1.0):
    r, g, b = rgb(colour)
    ctx.set_source_rgba(float(r), float(g), float(b), alpha)


def paint_backdrop():
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)

    ctx.rectangle(0, 0, W, HORIZON + 6)
    ctx.set_source(_lin(0, 0, 0, HORIZON, [
        (0.00, '#2f5f93', 1), (0.26, '#7e8fb0', 1), (0.52, '#e0a878', 1),
        (0.76, '#ffc27a', 1), (1.00, '#ffe6b4', 1)]))
    ctx.fill()

    sun_x, sun_y, sun_r = W * 0.37, HORIZON - H * 0.055, H * 0.030
    ctx.arc(sun_x, sun_y, sun_r * 11, 0, math.tau)
    ctx.set_source(_rad(sun_x, sun_y, sun_r * 0.4, sun_r * 11, [
        (0.00, '#fffaea', 0.85), (0.12, '#ffe6ab', 0.5),
        (0.38, '#ffbe72', 0.2), (1.00, '#ff9c55', 0.0)]))
    ctx.fill()
    ctx.arc(sun_x, sun_y, sun_r, 0, math.tau)
    ctx.set_source(_rad(sun_x, sun_y, 0, sun_r, [
        (0.0, '#ffffff', 1.0), (0.7, '#fff3cb', 1.0), (1.0, '#ffd98f', 0.95)]))
    ctx.fill()

    ctx.rectangle(0, HORIZON, W, CRATE_TOP - HORIZON + H * 0.25)
    ctx.set_source(_lin(0, HORIZON, 0, CRATE_TOP + H * 0.25, [
        (0.00, '#f0c994', 1), (0.08, '#c9a583', 1), (0.30, '#5f7fa6', 1),
        (0.65, '#2f5d87', 1), (1.00, '#1b3f63', 1)]))
    ctx.fill()

    for i in range(150):
        t = i / 150
        y = HORIZON + (CRATE_TOP + H * 0.25 - HORIZON) * (t ** 1.5)
        spread = 34 + 230 * (t ** 1.3)
        for _ in range(2 + int(6 * t)):
            dx = random.gauss(0, spread * 0.45)
            if abs(dx) > spread:
                continue
            length = max(5.0, (spread - abs(dx)) * random.uniform(0.2, 0.55))
            fade = (1 - abs(dx) / spread) * (1 - t * 0.35)
            ctx.set_line_width(1.4 + 6 * t)
            ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            _solid(ctx, '#ffe3b4', max(0.0, 0.62 * fade))
            ctx.move_to(sun_x + dx - length / 2, y)
            ctx.line_to(sun_x + dx + length / 2, y)
            ctx.stroke()

    for _ in range(90):
        t = random.random()
        y = HORIZON + (CRATE_TOP + H * 0.22 - HORIZON) * (t ** 1.4)
        length = random.uniform(70, 460) * (0.3 + t)
        x = random.uniform(-120, W)
        ctx.set_line_width(1.4 + 5 * t)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        _solid(ctx, '#16365c', 0.16 + 0.2 * t)
        ctx.move_to(x, y)
        ctx.line_to(x + length, y)
        ctx.stroke()

    # container ship
    bx, by = W * 0.72, HORIZON
    hull_w, hull_h = W * 0.42, H * 0.022
    ctx.save()
    ctx.translate(bx, by)
    ctx.move_to(-hull_w / 2, -hull_h)
    ctx.line_to(hull_w / 2, -hull_h)
    ctx.line_to(hull_w / 2 - hull_h * 0.5, hull_h * 0.55)
    ctx.line_to(-hull_w / 2 + hull_h * 1.4, hull_h * 0.55)
    ctx.close_path()
    ctx.set_source(_lin(0, -hull_h, 0, hull_h, [
        (0.0, '#7c4034', 1), (0.55, '#53251f', 1), (1.0, '#2b1216', 1)]))
    ctx.fill()
    palette = ['#b4452f', '#2f6f8a', '#8a7a33', '#3d6b45', '#7a4a7a', '#9a5a2a']
    cw = hull_w / 16
    for col in range(14):
        for row in range(random.randint(2, 4)):
            x = -hull_w / 2 + hull_h * 1.2 + col * cw
            y = -hull_h - (row + 1) * cw * 0.62
            _solid(ctx, random.choice(palette), 0.95)
            ctx.rectangle(x, y, cw * 0.92, cw * 0.58)
            ctx.fill()
            _solid(ctx, '#140c0c', 0.3)
            ctx.rectangle(x, y + cw * 0.46, cw * 0.92, cw * 0.12)
            ctx.fill()
    _solid(ctx, '#d8d2c4', 0.95)
    ctx.rectangle(hull_w / 2 - cw * 2.6, -hull_h - cw * 2.6, cw * 2.1, cw * 2.6)
    ctx.fill()
    _solid(ctx, '#2b2b33', 0.8)
    for i in range(4):
        ctx.rectangle(hull_w / 2 - cw * 2.45, -hull_h - cw * 2.4 + i * cw * 0.6,
                      cw * 1.8, cw * 0.22)
        ctx.fill()
    _solid(ctx, '#b43a2f', 0.95)
    ctx.rectangle(hull_w / 2 - cw * 1.9, -hull_h - cw * 3.6, cw * 0.8, cw * 1.1)
    ctx.fill()
    ctx.rectangle(-hull_w, -hull_h - cw * 4.5, hull_w * 2, hull_h * 2 + cw * 5)
    ctx.set_source(_lin(0, -hull_h - cw * 4, 0, hull_h, [
        (0.0, '#ffd9a0', 0.26), (1.0, '#ffc98c', 0.42)]))
    ctx.fill()
    ctx.restore()

    surface.flush()
    stride = surface.get_stride()
    data = np.frombuffer(bytes(surface.get_data()), dtype=np.uint8)
    arr = data.reshape(H, stride // 4, 4)[:, :W, :].astype(np.float32)
    b, g, r, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    scale = np.where(a > 0, 255.0 / np.maximum(a, 1e-6), 0.0)
    out = np.dstack([np.clip(r * scale, 0, 255), np.clip(g * scale, 0, 255),
                     np.clip(b * scale, 0, 255), a]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


# ------------------------------------------------------------- the scene

def far_crates():
    layer = Layer()
    y = CRATE_TOP - H * 0.045
    crate(layer, W * 0.10, y, W * 0.32, H * 0.105, 'orange', 1.0, 0.06)
    crate(layer, W * 0.42, y - H * 0.006, W * 0.32, H * 0.105, 'apple', 1.0, 0.06)
    crate(layer, W * 0.74, y, W * 0.32, H * 0.105, 'lemon', 1.0, 0.06)
    crate(layer, W * 1.04, y - H * 0.004, W * 0.32, H * 0.105, 'grape', 0.7, 0.06)
    return layer


def main_crates():
    layer = Layer()
    y = CRATE_TOP + H * 0.05
    crate(layer, W * 0.02, y + H * 0.015, W * 0.40, H * 0.16, 'melon', 0.85, 0.125, 3)
    crate(layer, W * 0.40, y, W * 0.46, H * 0.17, 'apple', 1.0, 0.075)
    berry_crate(layer, W * 0.86, y + H * 0.01, W * 0.44, H * 0.165)

    y2 = y + H * 0.185
    crate(layer, W * 0.16, y2, W * 0.52, H * 0.185, 'orange', 1.0, 0.08)
    crate(layer, W * 0.68, y2 + H * 0.008, W * 0.5, H * 0.185, 'strawberry', 0.85, 0.075)
    return layer


def near_crates():
    layer = Layer()
    y = H * 0.845
    crate(layer, W * 0.26, y, W * 0.7, H * 0.22, 'apple', 1.0, 0.085)
    crate(layer, W * 0.92, y + H * 0.01, W * 0.64, H * 0.22, 'lemon', 1.0, 0.085)
    return layer


def signature(img):
    """A small maker's mark in the corner of the artwork itself, for when the
    picture is used away from the game. In the game the page shows its own."""
    from PIL import ImageDraw, ImageFont
    draw = ImageDraw.Draw(img, 'RGBA')
    text = 'hobochocolate.com'
    size = 26
    try:
        font = ImageFont.truetype(
            '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', size)
    except Exception:
        font = ImageFont.load_default()
    box = draw.textbbox((0, 0), text, font=font)
    tw, th = box[2] - box[0], box[3] - box[1]
    x, y = W - tw - 34, H - th - 40
    draw.text((x + 1, y + 1), text, font=font, fill=(0, 0, 0, 110))
    draw.text((x, y), text, font=font, fill=(255, 236, 200, 92))
    return img


def grade(img):
    img = img.convert('RGB')
    arr = np.asarray(img).astype(np.float32)
    arr[..., 0] *= 1.045
    arr[..., 2] *= 0.965
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    img = ImageEnhance.Contrast(img).enhance(1.05)
    img = ImageEnhance.Color(img).enhance(1.0)

    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xx - W * 0.5) / (W * 0.62)
    dy = (yy - H * 0.46) / (H * 0.66)
    falloff = np.clip(1 - (dx * dx + dy * dy) * 0.55, 0.45, 1.0)[..., None]
    arr = np.asarray(img).astype(np.float32) * falloff

    noise = np.random.normal(0, 2.6, (H, W, 1)).astype(np.float32)
    return Image.fromarray(np.clip(arr + noise, 0, 255).astype(np.uint8))


def paint_harbour(out):
    print('sky and sea...', flush=True)
    bg = paint_backdrop().filter(ImageFilter.GaussianBlur(9))
    print('far crates...', flush=True)
    far = far_crates().to_pil().filter(ImageFilter.GaussianBlur(4.5))
    print('main crates...', flush=True)
    mid = main_crates().to_pil().filter(ImageFilter.GaussianBlur(0.6))
    print('near crates...', flush=True)
    near = near_crates().to_pil().filter(ImageFilter.GaussianBlur(7))

    img = bg
    for part in (far, mid, near):
        img = Image.alpha_composite(img, part)
    return img


# ================================================================= jungle

def leaf_patch(d, colour, lean=0.0, veins=True):
    """One leaf: a pointed blade, curved across its width so it catches the
    light down one side, with a midrib and ribs cut into the surface."""
    lin = np.linspace(-1, 1, d, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)

    # pointed at both ends, widest in the middle
    width = np.cos(yy * math.pi / 2) ** 0.7
    inside = np.abs(xx) <= np.maximum(width, 1e-3)
    alpha = np.clip((np.maximum(width, 0) - np.abs(xx)) * d * 0.5, 0, 1)

    # the blade folds along the midrib
    across = np.clip(xx / np.maximum(width, 1e-3), -1, 1)
    nz = np.sqrt(np.clip(1 - across * across * 0.55, 0, 1))
    nx = across * 0.75
    ny = np.full_like(nx, lean * 0.25)

    height = sample(POOL, d, d) * 0.3 + sample(FINE, d, d) * 0.25
    base = np.repeat(np.repeat(rgb(colour).reshape(1, 1, 3), d, 0), d, 1)
    base = base * (0.84 + 0.32 * sample(POOL, d, d))[..., None]

    if veins:
        rib = np.exp(-(across * across) / 0.004)
        side = np.abs(np.sin(yy * 9.0 + across * 2.2))
        height = height - rib * 1.1 - (1 - side) * 0.25
        base = base * (1 - rib * 0.28)[..., None]

    gy, gx = np.gradient(height)
    k = 2.2
    nx = nx - gx * k
    ny = ny - gy * k
    length = np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6
    out = light(nx / length, ny / length, nz / length, base,
                gloss=0.3, rim=0.8, shininess=24, ambient=0.34)
    return np.clip(out, 0, 1.5), alpha * inside


def put_leaf(layer, x, y, size, angle, colour, long=2.1):
    d = int(max(8, size))
    rgbp, a = leaf_patch(d, colour, lean=math.sin(angle))
    img = Image.fromarray(
        np.dstack([np.clip(rgbp, 0, 1) * 255, np.clip(a, 0, 1) * 255]).astype(np.uint8), 'RGBA')
    img = img.resize((int(d / long), d), Image.BILINEAR).rotate(
        math.degrees(angle), resample=Image.BICUBIC, expand=True)
    arr = np.asarray(img).astype(np.float32) / 255.0
    layer.over(x - arr.shape[1] / 2, y - arr.shape[0] / 2, arr[..., :3], arr[..., 3])


def frond(layer, x, y, size, angle, colour):
    """A spray of leaves from one point, like a fern or a palm."""
    for i in range(7):
        a = angle + (i - 3) * 0.26 + random.uniform(-0.05, 0.05)
        reach = size * (0.75 + 0.35 * math.cos((i - 3) * 0.4))
        put_leaf(layer, x + math.cos(a) * reach * 0.5, y + math.sin(a) * reach * 0.5,
                 int(reach), a + math.pi / 2, colour)


def trunk(layer, x, top, bottom, width, colour='#4a3524'):
    h = int(bottom - top)
    w = int(width)
    if h < 4 or w < 3:
        return
    bark = sample(POOL, h, w, stretch=0.1)
    fine = sample(FINE, h, w, stretch=0.05)
    ridges = np.sin(bark * 8 + fine * 3) * 0.5 + 0.5
    base = rgb(colour) * (0.55 + 0.75 * ridges)[..., None]
    lin = np.linspace(-1, 1, w, dtype=np.float32)[None, :]
    nz = np.sqrt(np.clip(1 - lin * lin, 0, 1))
    nx = np.repeat(lin, h, 0)
    gy, gx = np.gradient(ridges)
    nxx = nx - gx * 2.0
    nyy = -gy * 2.0
    nzz = np.repeat(nz, h, 0)
    length = np.sqrt(nxx ** 2 + nyy ** 2 + nzz ** 2) + 1e-6
    out = light(nxx / length, nyy / length, nzz / length, base,
                gloss=0.05, rim=0.5, shininess=12, ambient=0.3)
    alpha = np.clip(np.repeat((1 - np.abs(lin) ** 8), h, 0) * 6, 0, 1)
    layer.over(x - w / 2, top, np.clip(out, 0, 1.4), alpha)


def jungle_canopy():
    layer = Layer()
    # a wall of leaves across the top, thinning as it comes down
    for i in range(240):
        t = random.random()
        x = random.uniform(-80, W + 80)
        y = random.uniform(-60, H * 0.55) * (0.4 + 0.6 * t)
        size = random.uniform(90, 340) * (0.7 + 0.5 * t)
        shade = random.uniform(0, 1)
        colour = mix('#164a19', '#9bd855', shade ** 1.4)
        put_leaf(layer, x, y, int(size), random.uniform(0, math.pi * 2), colour,
                 long=random.uniform(1.5, 3.4))
    return layer


def jungle_mid():
    layer = Layer()
    for x, wdt in [(W * 0.08, 150), (W * 0.62, 118), (W * 0.95, 170)]:
        trunk(layer, x, -40, H * 0.72, wdt)
    for i in range(70):
        x = random.uniform(-60, W + 60)
        y = random.uniform(H * 0.2, H * 0.62)
        frond(layer, x, y, random.uniform(150, 280),
              random.uniform(-0.6, 0.6) + (0 if random.random() < 0.5 else math.pi),
              mix('#215f24', '#7ec845', random.random() * 0.8))
    return layer


def jungle_floor():
    layer = Layer()
    top = int(H * 0.50)
    rows = H - top

    # earth, darker where it disappears under the trees and brighter towards
    # the front, with a soft top edge so there is no line across the picture
    g = sample(POOL, rows, W, stretch=3.0)
    litter = sample(FINE, rows, W, stretch=1.2)
    base = rgb('#2a1d0f') + (rgb('#7a6330') - rgb('#2a1d0f')) * (0.25 + 0.75 * g)[..., None]
    base = base * (0.7 + 0.5 * litter)[..., None]
    depth = np.linspace(0.3, 1.1, rows, dtype=np.float32)[:, None, None]
    fade = np.clip(np.linspace(0, 1, rows, dtype=np.float32) * 5, 0, 1)[:, None]
    layer.over(0, top, np.clip(base * depth, 0, 1), fade * np.ones((rows, W), np.float32))

    # fallen leaves across the join, so the floor grows out of the trees
    for i in range(90):
        y = top + abs(random.gauss(0, rows * 0.35))
        if y > H + 60:
            continue
        put_leaf(layer, random.uniform(-60, W + 60), y,
                 int(random.uniform(70, 190)), random.uniform(0, math.tau),
                 mix('#2c3f16', '#6b6b22', random.random()))

    # melons heaped at the sides and along the bottom, where the board
    # will not cover them
    heaps = [(W * 0.03, H * 0.70, 0.85), (W * 0.99, H * 0.73, 0.9),
             (W * 0.12, H * 0.93, 1.2), (W * 0.9, H * 0.96, 1.25),
             (W * 0.52, H * 1.02, 1.1)]
    pieces = []
    for cx, cy, scale in heaps:
        for i in range(18):
            a = random.uniform(0, math.tau)
            rr = random.uniform(0, 1) ** 0.55
            px = cx + math.cos(a) * rr * 230 * scale
            py = cy + math.sin(a) * rr * 80 * scale - (1 - rr) * 70 * scale
            pieces.append((py, px, random.uniform(40, 88) * scale, 'melon'))
    for i in range(16):
        pieces.append((random.uniform(H * 0.6, H * 1.0),
                       random.uniform(0, W),
                       random.uniform(22, 44),
                       random.choice(['apple', 'orange', 'lemon', 'strawberry'])))
    pieces.sort(key=lambda p: p[0])
    for py, px, pr, kind in pieces:
        piece(layer, kind, px, py, pr)
    return layer


def jungle_front():
    layer = Layer()
    for i in range(26):
        edge = random.choice([-0.05, 1.05])
        put_leaf(layer, W * edge + random.uniform(-180, 180),
                 random.uniform(-100, H * 1.05), int(random.uniform(360, 620)),
                 random.uniform(0, math.tau),
                 mix('#15420f', '#4f9a2c', random.random() * 0.6))
    return layer


def jungle_light():
    """Shafts of sun coming down through the leaves."""
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    for i in range(9):
        x = random.uniform(-W * 0.1, W * 1.1)
        wdt = random.uniform(70, 230)
        ctx.save()
        ctx.move_to(x, -50)
        ctx.line_to(x + wdt, -50)
        ctx.line_to(x + wdt * 2.4 + 240, H + 50)
        ctx.line_to(x + wdt * 1.4 + 60, H + 50)
        ctx.close_path()
        ctx.set_source(_lin(0, 0, 0, H, [
            (0.0, '#fff6cf', 0.30), (0.45, '#ffeab0', 0.13), (1.0, '#ffe39a', 0.0)]))
        ctx.fill()
        ctx.restore()
    surface.flush()
    stride = surface.get_stride()
    data = np.frombuffer(bytes(surface.get_data()), dtype=np.uint8)
    arr = data.reshape(H, stride // 4, 4)[:, :W, :].astype(np.float32)
    b, g, r, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    scale = np.where(a > 0, 255.0 / np.maximum(a, 1e-6), 0.0)
    out = np.dstack([np.clip(r * scale, 0, 255), np.clip(g * scale, 0, 255),
                     np.clip(b * scale, 0, 255), a]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA').filter(ImageFilter.GaussianBlur(46))


def paint_jungle(out):
    global AMBIENT
    set_light([-0.3, -0.74, 0.6], [0.08, -0.92, -0.38], '#fff0b4')
    AMBIENT = 0.42          # a jungle floor is full of bounced green light

    print('canopy...', flush=True)
    grad = np.linspace(0, 1, H, dtype=np.float32)[:, None, None]
    top, bottom = rgb('#cfe79a'), rgb('#123d14')
    base = np.empty((H, W, 3), np.float32)
    base[:] = top + (bottom - top) * grad
    sky = Image.fromarray(np.dstack([
        np.clip(base, 0, 1) * 255,
        np.full((H, W), 255, np.float32)]).astype(np.uint8), 'RGBA')

    canopy = jungle_canopy().to_pil().filter(ImageFilter.GaussianBlur(7))
    print('trees...', flush=True)
    mid = jungle_mid().to_pil().filter(ImageFilter.GaussianBlur(3.5))
    print('melons...', flush=True)
    floor = jungle_floor().to_pil().filter(ImageFilter.GaussianBlur(0.6))
    print('leaves up close...', flush=True)
    front = jungle_front().to_pil().filter(ImageFilter.GaussianBlur(9))

    img = sky
    for part in (canopy, mid, floor, front, jungle_light()):
        img = Image.alpha_composite(img, part)
    return img


# ================================================================== space

def world_texture(tw=640, th=320):
    """A plausible world: land where a noise field rises above sea level,
    with ice at the poles, shallows round the coasts and a separate sheet
    of cloud. Returns (surface colours, cloud amount)."""
    rng = np.random.default_rng(4242)
    land = np.zeros((th, tw), np.float32)
    amp, total, freq = 1.0, 0.0, 3
    for octave in range(6):
        size = max(2, int(freq))
        small = rng.random((size, max(2, size * 2))).astype(np.float32)
        up = Image.fromarray((small * 255).astype(np.uint8)).resize((tw, th), Image.BICUBIC)
        land += amp * (np.asarray(up, dtype=np.float32) / 255.0)
        total += amp
        amp *= 0.52
        freq *= 2
    land /= total

    lat = np.linspace(-1, 1, th, dtype=np.float32)[:, None]
    land = land - np.abs(lat) * 0.12          # a little less land at the poles

    sea = land < 0.5
    deep = np.clip((0.5 - land) * 5, 0, 1)
    colour = np.zeros((th, tw, 3), np.float32)
    colour[...] = rgb('#2f7fbf')
    colour[sea] = (rgb('#0d3a7a') * deep[sea][:, None]
                   + rgb('#2a86c8') * (1 - deep[sea])[:, None])

    green = np.clip((land - 0.5) * 6, 0, 1)
    ground = (rgb('#4a7a35') * (1 - green)[..., None] + rgb('#7a6a38') * green[..., None])
    colour = np.where(sea[..., None], colour, ground)

    ice = np.clip((np.abs(lat) - 0.78) * 7, 0, 1)
    colour = colour * (1 - ice[..., None]) + rgb('#eef4ff') * ice[..., None]

    cloud = np.zeros((th, tw), np.float32)
    amp, total, freq = 1.0, 0.0, 4
    for octave in range(5):
        size = max(2, int(freq))
        small = rng.random((size, max(2, size * 2))).astype(np.float32)
        up = Image.fromarray((small * 255).astype(np.uint8)).resize((tw, th), Image.BICUBIC)
        cloud += amp * (np.asarray(up, dtype=np.float32) / 255.0)
        total += amp
        amp *= 0.5
        freq *= 2
    cloud = np.clip((cloud / total - 0.54) * 3.1, 0, 1)
    # cloud gathers in bands, the way weather does
    cloud = cloud * (0.45 + 0.55 * np.abs(np.cos(lat * math.pi * 2.1)))
    return colour, cloud


def earth(layer, cx, cy, radius):
    d = int(radius * 2)
    lin = np.linspace(-1, 1, d, dtype=np.float32)
    xx, yy = np.meshgrid(lin, lin)
    rr = xx * xx + yy * yy
    nz = np.sqrt(np.clip(1 - rr, 0, 1))
    alpha = np.clip((1 - np.sqrt(np.clip(rr, 0, 4))) * d * 0.5, 0, 1)

    surface, cloud = world_texture()
    th, tw = cloud.shape

    # spin the globe a little so the Atlantic is not always facing us
    lon = np.arctan2(xx, np.maximum(nz, 1e-5)) + 0.7
    lat = np.arcsin(np.clip(yy, -1, 1))
    u = np.clip(((lon / math.pi + 1) * 0.5 % 1.0) * (tw - 1), 0, tw - 1).astype(np.int32)
    v = np.clip((lat / (math.pi / 2) + 1) * 0.5 * (th - 1), 0, th - 1).astype(np.int32)

    base = surface[v, u]
    cl = cloud[v, u]
    base = (base * (1 - cl * 0.8)[..., None]
            + np.array([1.0, 1.0, 1.0], np.float32) * (cl * 0.8)[..., None])

    out = light(xx, yy, nz, base, gloss=0.06, rim=0.3, shininess=18, ambient=0.14)

    # the air: a thin bright edge, strongest where the sun is
    limb = np.clip((np.sqrt(np.clip(rr, 0, 4)) - 0.86) * 7, 0, 1) * np.clip(1 - rr, 0, 1) ** 0.2
    facing = np.clip(xx * 0.46 + yy * -0.44 + nz * 0.77, 0, 1)
    out = out + rgb('#7fc4ff') * (limb * facing * 0.9)[..., None]

    layer.over(cx - radius, cy - radius, np.clip(out, 0, 1.6), alpha)

    # and the glow of the atmosphere just outside the disc
    halo = int(radius * 2.5)
    lin2 = np.linspace(-1, 1, halo, dtype=np.float32)
    hx, hy = np.meshgrid(lin2, lin2)
    hr = np.sqrt(hx * hx + hy * hy)
    ring = np.clip(1 - np.abs(hr - 0.8) * 7, 0, 1) ** 2
    face = np.clip(hx * 0.46 + hy * -0.44 + 0.5, 0, 1)
    glow = np.zeros((halo, halo, 3), np.float32)
    glow[...] = rgb('#5aa8ff')
    layer.over(cx - halo / 2, cy - halo / 2, glow, ring * face * 0.4)


def starfield():
    """The void, a smear of nebula, and a lot of stars."""
    base = np.zeros((H, W, 3), np.float32)
    base[...] = rgb('#05060f')

    neb = sample(POOL, H, W, stretch=1.6)
    neb2 = sample(POOL, H, W, stretch=0.7)
    base = base + rgb('#2a1b4a') * (np.clip(neb - 0.45, 0, 1) ** 1.5 * 1.5)[..., None]
    base = base + rgb('#123a4a') * (np.clip(neb2 - 0.55, 0, 1) ** 1.5 * 1.2)[..., None]

    rng = np.random.default_rng(99)
    for count, size, bright in [(2600, 0.6, 0.45), (520, 1.1, 0.8), (90, 1.9, 1.0)]:
        xs = rng.integers(0, W, count)
        ys = rng.integers(0, H, count)
        for i in range(count):
            x, y = int(xs[i]), int(ys[i])
            v = bright * rng.uniform(0.4, 1.0)
            base[y, x] += v
            if x > 0: base[y, x - 1] += v * 0.3
            if x < W - 1: base[y, x + 1] += v * 0.3
            if y > 0: base[y - 1, x] += v * 0.3
            if y < H - 1: base[y + 1, x] += v * 0.3
            if size > 1:
                for dx, dy in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                    xi, yi = min(max(x + dx, 0), W - 1), min(max(y + dy, 0), H - 1)
                    base[yi, xi] += v * 0.14

    # a handful of brighter stars get a cross flare
    for i in range(14):
        x = int(rng.integers(40, W - 40))
        y = int(rng.integers(40, H - 40))
        reach = int(rng.integers(14, 42))
        for k in range(-reach, reach + 1):
            fade = (1 - abs(k) / reach) ** 2 * 0.7
            base[y, max(0, min(W - 1, x + k))] += fade
            base[max(0, min(H - 1, y + k)), x] += fade

    img = np.dstack([np.clip(base, 0, 1) * 255,
                     np.full((H, W), 255, np.float32)]).astype(np.uint8)
    return Image.fromarray(img, 'RGBA')


def floating_fruit(count, lo, hi, edges=False):
    layer = Layer()
    kinds = ['melon', 'apple', 'orange', 'lemon', 'strawberry', 'berry', 'grape']
    pieces = []
    for i in range(count):
        if edges:
            x = random.choice([random.uniform(-80, W * 0.16), random.uniform(W * 0.84, W + 80)])
            y = random.uniform(H * 0.35, H * 1.05)
        else:
            x = random.uniform(-40, W + 40)
            y = random.uniform(0, H * 1.02)
        pieces.append((y, x, random.uniform(lo, hi), random.choice(kinds)))
    pieces.sort(key=lambda p: p[2])
    for py, px, pr, kind in pieces:
        if kind == 'grape':
            cluster(layer, 'grape', px, py, pr * 1.2)
        else:
            piece(layer, kind, px, py, pr)
    return layer


def paint_space(out):
    global AMBIENT
    set_light([0.46, -0.44, 0.77], [-0.2, -0.3, -0.93], '#ffffff')
    AMBIENT = 0.06          # nothing out here to bounce light back

    print('the void...', flush=True)
    void = starfield()

    print('earth...', flush=True)
    globe = Layer()
    earth(globe, W * 0.17, H * 0.13, W * 0.42)
    world = globe.to_pil().filter(ImageFilter.GaussianBlur(1.1))

    print('far fruit...', flush=True)
    far = floating_fruit(34, 12, 26).to_pil().filter(ImageFilter.GaussianBlur(3.5))
    print('drifting fruit...', flush=True)
    mid = floating_fruit(17, 40, 78).to_pil().filter(ImageFilter.GaussianBlur(0.6))
    print('close fruit...', flush=True)
    near = floating_fruit(4, 110, 175, edges=True).to_pil().filter(ImageFilter.GaussianBlur(10))

    img = void
    for part in (world, far, mid, near):
        img = Image.alpha_composite(img, part)
    return img


SCENES = {
    'harbour': paint_harbour,
    'jungle': paint_jungle,
    'space': paint_space,
}


def main():
    scene = sys.argv[1] if len(sys.argv) > 1 else 'harbour'
    if scene not in SCENES:
        print('scenes: ' + ', '.join(sorted(SCENES)), file=sys.stderr)
        sys.exit(1)
    out = sys.argv[2] if len(sys.argv) > 2 else ('img/%s.jpg' % scene)
    img = SCENES[scene](out)
    grade(signature(img)).save(out, 'JPEG', quality=86, optimize=True, progressive=True)
    print('wrote %s  %dx%d' % (out, W, H))


if __name__ == '__main__':
    main()
