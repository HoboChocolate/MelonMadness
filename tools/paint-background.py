#!/usr/bin/env python3
"""Melon Madness - paints the background.

A harbour at sunset seen from low down behind a row of crates: the fruit
fills the bottom of the frame, the water and a ship sit behind it, and the
sun is low and straight ahead.

The scene is built in four layers and each is blurred by a different
amount before they are stacked, which is what gives the depth of field -
the water soft, the main crates sharp, the nearest edge soft again.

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

random.seed(7)


# ------------------------------------------------------------- plumbing

def layer():
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
    ctx = cairo.Context(surface)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    return surface, ctx


def to_pil(surface):
    """cairo gives premultiplied BGRA; PIL wants straight RGBA."""
    surface.flush()
    stride = surface.get_stride()
    data = np.frombuffer(bytes(surface.get_data()), dtype=np.uint8)
    arr = data.reshape(H, stride // 4, 4)[:, :W, :].astype(np.float32)
    b, g, r, a = arr[..., 0], arr[..., 1], arr[..., 2], arr[..., 3]
    scale = np.where(a > 0, 255.0 / np.maximum(a, 1e-6), 0.0)
    out = np.dstack([
        np.clip(r * scale, 0, 255),
        np.clip(g * scale, 0, 255),
        np.clip(b * scale, 0, 255),
        a,
    ]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mix(c1, c2, t):
    a, b = rgb(c1), rgb(c2)
    v = tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
    return '#%02x%02x%02x' % tuple(int(max(0, min(1, x)) * 255) for x in v)


def jitter(colour, amount=0.07):
    r, g, b = rgb(colour)
    f = 1 + random.uniform(-amount, amount)
    h = random.uniform(-amount, amount)
    return '#%02x%02x%02x' % (
        int(max(0, min(1, r * f + h * 0.25)) * 255),
        int(max(0, min(1, g * f)) * 255),
        int(max(0, min(1, b * f - h * 0.2)) * 255),
    )


def solid(ctx, colour, alpha=1.0):
    r, g, b = rgb(colour)
    ctx.set_source_rgba(r, g, b, alpha)


def linear(x0, y0, x1, y1, stops):
    grad = cairo.LinearGradient(x0, y0, x1, y1)
    for offset, colour, alpha in stops:
        r, g, b = rgb(colour)
        grad.add_color_stop_rgba(offset, r, g, b, alpha)
    return grad


def radial(cx, cy, r0, r1, stops, fx=None, fy=None):
    grad = cairo.RadialGradient(cx if fx is None else fx,
                                cy if fy is None else fy, r0, cx, cy, r1)
    for offset, colour, alpha in stops:
        r, g, b = rgb(colour)
        grad.add_color_stop_rgba(offset, r, g, b, alpha)
    return grad


def fill(ctx, source):
    ctx.set_source(source)
    ctx.fill()


# ------------------------------------------------------- sky, sea, ship

def paint_backdrop(ctx):
    ctx.rectangle(0, 0, W, HORIZON + 6)
    fill(ctx, linear(0, 0, 0, HORIZON, [
        (0.00, '#2f5f93', 1), (0.26, '#7e8fb0', 1), (0.52, '#e0a878', 1),
        (0.76, '#ffc27a', 1), (1.00, '#ffe6b4', 1),
    ]))

    sun_x, sun_y, sun_r = W * 0.37, HORIZON - H * 0.055, H * 0.030
    ctx.arc(sun_x, sun_y, sun_r * 11, 0, math.tau)
    fill(ctx, radial(sun_x, sun_y, sun_r * 0.4, sun_r * 11, [
        (0.00, '#fffaea', 0.85), (0.12, '#ffe6ab', 0.5),
        (0.38, '#ffbe72', 0.2), (1.00, '#ff9c55', 0.0),
    ]))
    ctx.arc(sun_x, sun_y, sun_r, 0, math.tau)
    fill(ctx, radial(sun_x, sun_y, 0, sun_r, [
        (0.0, '#ffffff', 1.0), (0.7, '#fff3cb', 1.0), (1.0, '#ffd98f', 0.95),
    ]))

    # sea
    ctx.rectangle(0, HORIZON, W, CRATE_TOP - HORIZON + H * 0.2)
    fill(ctx, linear(0, HORIZON, 0, CRATE_TOP + H * 0.2, [
        (0.00, '#f0c994', 1), (0.08, '#c9a583', 1), (0.30, '#5f7fa6', 1),
        (0.65, '#2f5d87', 1), (1.00, '#1b3f63', 1),
    ]))

    # the sun's road on the water
    rows = 150
    for i in range(rows):
        t = i / rows
        y = HORIZON + (CRATE_TOP + H * 0.22 - HORIZON) * (t ** 1.5)
        spread = 12 + 230 * (t ** 1.4)
        for _ in range(2 + int(6 * t)):
            dx = random.gauss(0, spread * 0.45)
            if abs(dx) > spread:
                continue
            length = max(5.0, (spread - abs(dx)) * random.uniform(0.2, 0.55))
            fade = (1 - abs(dx) / spread) * (1 - t * 0.35)
            ctx.set_line_width(1.4 + 6 * t)
            ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            solid(ctx, '#ffe3b4', max(0.0, 0.62 * fade))
            ctx.move_to(sun_x + dx - length / 2, y)
            ctx.line_to(sun_x + dx + length / 2, y)
            ctx.stroke()

    # swell
    for _ in range(90):
        t = random.random()
        y = HORIZON + (CRATE_TOP + H * 0.2 - HORIZON) * (t ** 1.4)
        length = random.uniform(70, 460) * (0.3 + t)
        x = random.uniform(-120, W)
        ctx.set_line_width(1.4 + 5 * t)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        solid(ctx, '#16365c', 0.16 + 0.2 * t)
        ctx.move_to(x, y)
        ctx.line_to(x + length, y)
        ctx.stroke()
    return sun_x


def paint_ship(ctx):
    """A container ship out on the horizon, hazy with distance."""
    bx, by = W * 0.72, HORIZON
    scale = 1.0
    hull_w, hull_h = W * 0.42 * scale, H * 0.022

    ctx.save()
    ctx.translate(bx, by)

    # hull
    ctx.move_to(-hull_w / 2, -hull_h)
    ctx.line_to(hull_w / 2, -hull_h)
    ctx.line_to(hull_w / 2 - hull_h * 0.5, hull_h * 0.55)
    ctx.line_to(-hull_w / 2 + hull_h * 1.4, hull_h * 0.55)
    ctx.close_path()
    fill(ctx, linear(0, -hull_h, 0, hull_h, [
        (0.0, '#7c4034', 1), (0.55, '#53251f', 1), (1.0, '#2b1216', 1),
    ]))

    # containers, stacked in blocks
    palette = ['#b4452f', '#2f6f8a', '#8a7a33', '#3d6b45', '#7a4a7a', '#9a5a2a']
    cw = hull_w / 16
    for col in range(14):
        stack = random.randint(2, 4)
        for row in range(stack):
            x = -hull_w / 2 + hull_h * 1.2 + col * cw
            y = -hull_h - (row + 1) * cw * 0.62
            solid(ctx, random.choice(palette), 0.95)
            ctx.rectangle(x, y, cw * 0.92, cw * 0.58)
            ctx.fill()
            solid(ctx, '#140c0c', 0.3)
            ctx.rectangle(x, y + cw * 0.46, cw * 0.92, cw * 0.12)
            ctx.fill()

    # bridge at the stern
    solid(ctx, '#d8d2c4', 0.95)
    ctx.rectangle(hull_w / 2 - cw * 2.6, -hull_h - cw * 2.6, cw * 2.1, cw * 2.6)
    ctx.fill()
    solid(ctx, '#2b2b33', 0.8)
    for i in range(4):
        ctx.rectangle(hull_w / 2 - cw * 2.45, -hull_h - cw * 2.4 + i * cw * 0.6,
                      cw * 1.8, cw * 0.22)
        ctx.fill()
    solid(ctx, '#b43a2f', 0.95)
    ctx.rectangle(hull_w / 2 - cw * 1.9, -hull_h - cw * 3.6, cw * 0.8, cw * 1.1)
    ctx.fill()

    # haze over the whole thing
    ctx.rectangle(-hull_w, -hull_h - cw * 4.5, hull_w * 2, hull_h * 2 + cw * 5)
    fill(ctx, linear(0, -hull_h - cw * 4, 0, hull_h, [
        (0.0, '#ffd9a0', 0.26), (1.0, '#ffc98c', 0.42),
    ]))
    ctx.restore()


# --------------------------------------------------------------- produce

def contact(ctx, x, y, r):
    ctx.arc(x, y + r * 0.55, r * 1.35, 0, math.tau)
    fill(ctx, radial(x, y + r * 0.6, r * 0.1, r * 1.35, [
        (0.0, '#180d08', 0.55), (0.55, '#180d08', 0.22), (1.0, '#180d08', 0.0),
    ]))


def globe(ctx, x, y, r, base, squash=1.0, rim=0.85, spec=0.45, matte=False):
    """One round piece of produce, lit from behind and above."""
    deep = mix(base, '#1d0a08', 0.62)
    lit = mix(base, '#ffe0a8', 0.18)

    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, squash)
    ctx.arc(0, 0, r, 0, math.tau)
    fill(ctx, radial(0, 0, r * 0.05, r * 1.12, [
        (0.0, lit, 1.0), (0.45, base, 1.0), (1.0, deep, 1.0),
    ], fx=-r * 0.3, fy=-r * 0.3))

    # rim light along the top, where the sun is
    ctx.arc(0, 0, r, 0, math.tau)
    ctx.clip()
    ctx.paint_with_alpha(0)
    ctx.set_source(radial(0, -r * 0.92, r * 0.05, r * 1.5, [
        (0.0, '#ffe7b8', rim), (0.4, '#ffb176', rim * 0.45),
        (1.0, '#ff9e5a', 0.0),
    ]))
    ctx.paint()
    ctx.restore()

    if not matte:
        ctx.save()
        ctx.translate(x - r * 0.26, y - r * 0.3 * squash)
        ctx.scale(r * 0.3, r * 0.17 * squash)
        ctx.arc(0, 0, 1, 0, math.tau)
        fill(ctx, radial(0, 0, 0, 1, [
            (0.0, '#ffffff', spec), (0.45, '#ffffff', spec * 0.4), (1.0, '#ffffff', 0.0),
        ]))
        ctx.restore()


def calyx(ctx, x, y, r, colour='#2f5d22', size=0.42):
    """The small green top on a tomato or a strawberry. Kept deliberately
    small - an oversized green star is what makes drawn fruit look like a
    cartoon."""
    ctx.save()
    ctx.translate(x + r * 0.05, y - r * 0.78)
    ctx.rotate(random.uniform(0, 1.2))
    for i in range(5):
        ctx.save()
        ctx.rotate(i * math.tau / 5 + random.uniform(-0.15, 0.15))
        solid(ctx, mix(colour, '#9fc766', random.uniform(0, 0.4)), 0.9)
        ctx.move_to(0, 0)
        ctx.curve_to(-r * size * 0.14, -r * size * 0.4,
                     -r * size * 0.1, -r * size * 0.85, 0, -r * size)
        ctx.curve_to(r * size * 0.1, -r * size * 0.85,
                     r * size * 0.14, -r * size * 0.4, 0, 0)
        ctx.close_path()
        ctx.fill()
        ctx.restore()
    solid(ctx, '#3c2d13', 0.85)
    ctx.arc(0, 0, r * 0.06, 0, math.tau)
    ctx.fill()
    ctx.restore()


def apple(ctx, x, y, r):
    contact(ctx, x, y, r)
    globe(ctx, x, y, r, jitter('#c81f22'), squash=0.94, rim=0.95, spec=0.55)
    calyx(ctx, x, y, r, '#2f5d22', 0.38)


def orange_fruit(ctx, x, y, r):
    contact(ctx, x, y, r)
    globe(ctx, x, y, r, jitter('#e07410'), rim=0.9, spec=0.3)
    ctx.save()
    ctx.arc(x, y, r, 0, math.tau)
    ctx.clip()
    for i in range(50):
        a = i * 2.39996
        rr = r * 0.9 * math.sqrt((i + 0.5) / 50)
        solid(ctx, '#8a4304', 0.18)
        ctx.arc(x + math.cos(a) * rr, y + math.sin(a) * rr, r * 0.035, 0, math.tau)
        ctx.fill()
    ctx.restore()


def lemon(ctx, x, y, r):
    contact(ctx, x, y, r)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(random.uniform(-0.5, 0.5))
    globe(ctx, 0, 0, r, jitter('#e8c21a'), squash=0.72, rim=0.9, spec=0.4)
    ctx.restore()


def berry_cluster(ctx, x, y, r, base='#54286e'):
    contact(ctx, x, y, r)
    for i in range(9):
        a = i * 2.39996
        rr = r * 0.58 * math.sqrt((i + 0.5) / 9)
        globe(ctx, x + math.cos(a) * rr, y + math.sin(a) * rr * 0.8,
              r * 0.38, jitter(base, 0.1), rim=0.7, spec=0.5)


def blueberry(ctx, x, y, r):
    globe(ctx, x, y, r, jitter('#2b3a73', 0.12), rim=0.55, spec=0.22, matte=True)
    ctx.save()
    ctx.arc(x, y, r, 0, math.tau)
    ctx.clip()
    ctx.set_source(radial(x - r * 0.3, y - r * 0.35, r * 0.05, r * 1.2, [
        (0.0, '#cfd6e8', 0.3), (0.7, '#cfd6e8', 0.08), (1.0, '#cfd6e8', 0.0),
    ]))
    ctx.paint()
    ctx.restore()
    solid(ctx, '#131a38', 0.8)
    ctx.arc(x + r * 0.05, y - r * 0.12, r * 0.17, 0, math.tau)
    ctx.fill()


def strawberry(ctx, x, y, r):
    contact(ctx, x, y, r)
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(random.uniform(-0.3, 0.3))
    base = jitter('#cc1b32')
    ctx.move_to(0, r * 1.05)
    ctx.curve_to(-r * 0.95, r * 0.3, -r, -r * 0.7, 0, -r * 0.6)
    ctx.curve_to(r, -r * 0.7, r * 0.95, r * 0.3, 0, r * 1.05)
    ctx.close_path()
    fill(ctx, radial(0, 0, r * 0.05, r * 1.2, [
        (0.0, mix(base, '#ffd0a0', 0.2), 1), (0.5, base, 1),
        (1.0, mix(base, '#1d0608', 0.6), 1),
    ], fx=-r * 0.3, fy=-r * 0.35))
    for row in range(5):
        n = 4 - row // 2
        for i in range(n):
            sx = (i - (n - 1) / 2) * r * 0.38 * (1 - row * 0.1)
            sy = -r * 0.35 + row * r * 0.3
            solid(ctx, '#f0dca0', 0.7)
            ctx.save()
            ctx.translate(sx, sy)
            ctx.scale(1, 1.4)
            ctx.arc(0, 0, r * 0.05, 0, math.tau)
            ctx.fill()
            ctx.restore()
    calyx(ctx, 0, -r * 0.42, r * 0.8, '#2d6b24', 0.34)
    ctx.restore()


def melon(ctx, x, y, r):
    contact(ctx, x, y, r)
    globe(ctx, x, y, r, jitter('#3f7a33', 0.08), squash=0.9, rim=0.8, spec=0.25)
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(1, 0.9)
    ctx.arc(0, 0, r, 0, math.tau)
    ctx.clip()
    for k in range(-3, 4):
        solid(ctx, '#17411a', 0.5)
        ctx.move_to(k * r * 0.3 - r * 0.05, -r * 1.2)
        ctx.curve_to(k * r * 0.42, 0, k * r * 0.42, 0, k * r * 0.3 - r * 0.05, r * 1.2)
        ctx.line_to(k * r * 0.3 + r * 0.07, r * 1.2)
        ctx.curve_to(k * r * 0.52, 0, k * r * 0.52, 0, k * r * 0.3 + r * 0.07, -r * 1.2)
        ctx.close_path()
        ctx.fill()
    ctx.restore()


KINDS = [apple, orange_fruit, lemon, strawberry, melon]


# ---------------------------------------------------------------- crates

def plank(ctx, x, y, w, h, tone=0.0):
    base = mix('#9a6f45', '#5b3b22', 0.35 + tone)
    ctx.rectangle(x, y, w, h)
    fill(ctx, linear(x, y, x, y + h, [
        (0.0, mix(base, '#ffd9a0', 0.35), 1),
        (0.25, base, 1),
        (1.0, mix(base, '#22150c', 0.55), 1),
    ]))
    for _ in range(int(w / 14)):
        gy = y + random.uniform(h * 0.15, h * 0.85)
        gx = x + random.uniform(0, w * 0.7)
        ctx.set_line_width(random.uniform(0.8, 2.4))
        solid(ctx, '#2d1a0e' if random.random() < 0.6 else '#c89a65',
              random.uniform(0.07, 0.2))
        ctx.move_to(gx, gy)
        ctx.curve_to(gx + w * 0.15, gy + random.uniform(-2, 2),
                     gx + w * 0.3, gy + random.uniform(-2, 2),
                     gx + min(w * 0.5, w - (gx - x)), gy + random.uniform(-2, 2))
        ctx.stroke()
    solid(ctx, '#1a0f08', 0.5)
    ctx.rectangle(x, y + h - 2, w, 2)
    ctx.fill()


def crate(ctx, cx, top, w, h, kind, density=1.0, piece=0.075, rows=5):
    """A crate packed with one kind of produce. Drawn back to front: the far
    rim of the box, then the heap, then the front boards over the bottom of
    the heap, so the fruit sits inside the crate rather than on top of it."""
    left = cx - w / 2

    # shadow it throws on whatever stands behind
    ctx.rectangle(left - w * 0.05, top - h * 0.04, w * 1.1, h * 1.25)
    fill(ctx, linear(0, top, 0, top + h * 1.2, [
        (0.0, '#140c07', 0.0), (1.0, '#120a06', 0.55),
    ]))

    # far rim, just visible above the fruit
    plank(ctx, left, top, w, h * 0.13, tone=-0.22)

    # the heap
    pieces = []
    count = int((w / (w * piece * 1.45)) * rows * density)
    for _ in range(count):
        t = random.random()
        depth = random.random()
        px = left + w * 0.025 + t * w * 0.95
        mound = math.cos((t - 0.5) * math.pi * 1.05)
        py = top + h * 0.1 + depth * h * 0.52 - mound * h * 0.15
        pr = w * piece * random.uniform(0.82, 1.18)
        pieces.append((py, px, pr))
    pieces.sort(key=lambda p: p[0])
    for py, px, pr in pieces:
        kind(ctx, px, py, pr)

    # front boards, with dark gaps between them
    front = top + h * 0.5
    board_h = h * 0.5 / 3
    for i in range(3):
        plank(ctx, left, front + i * board_h, w, board_h * 0.84, tone=i * 0.05)
    for sx in (left, left + w - w * 0.06):
        plank(ctx, sx, front - h * 0.05, w * 0.06, h * 0.56, tone=-0.16)

    # the top edge of the front board catches the sun
    ctx.set_line_width(max(1.5, w * 0.006))
    solid(ctx, '#ffce92', 0.4)
    ctx.move_to(left, front + 1)
    ctx.line_to(left + w, front + 1)
    ctx.stroke()


def berry_crate(ctx, cx, top, w, h):
    left = cx - w / 2
    ctx.rectangle(left - w * 0.05, top - h * 0.04, w * 1.1, h * 1.25)
    fill(ctx, linear(0, top, 0, top + h * 1.2, [
        (0.0, '#140c07', 0.0), (1.0, '#120a06', 0.55),
    ]))
    plank(ctx, left, top, w, h * 0.13, tone=-0.22)

    # a dense bed of small berries, deep enough that no wood shows through
    ctx.rectangle(left + w * 0.02, top + h * 0.06, w * 0.96, h * 0.5)
    solid(ctx, '#121831', 1)
    ctx.fill()
    pieces = []
    for _ in range(int(w * h / 420)):
        px = left + random.uniform(w * 0.02, w * 0.98)
        py = top + random.uniform(h * 0.07, h * 0.56)
        pieces.append((py, px, w * random.uniform(0.022, 0.033)))
    pieces.sort(key=lambda p: p[0])
    for py, px, pr in pieces:
        blueberry(ctx, px, py, pr)

    front = top + h * 0.5
    board_h = h * 0.5 / 3
    for i in range(3):
        plank(ctx, left, front + i * board_h, w, board_h * 0.84, tone=i * 0.05)
    for sx in (left, left + w - w * 0.06):
        plank(ctx, sx, front - h * 0.05, w * 0.06, h * 0.56, tone=-0.16)
    ctx.set_line_width(max(1.5, w * 0.006))
    solid(ctx, '#ffce92', 0.4)
    ctx.move_to(left, front + 1)
    ctx.line_to(left + w, front + 1)
    ctx.stroke()


def paint_far_crates(ctx):
    y = CRATE_TOP - H * 0.045
    crate(ctx, W * 0.10, y, W * 0.32, H * 0.105, orange_fruit, 1.0, 0.06)
    crate(ctx, W * 0.42, y - H * 0.006, W * 0.32, H * 0.105, apple, 1.0, 0.06)
    crate(ctx, W * 0.74, y, W * 0.32, H * 0.105, lemon, 1.0, 0.06)
    crate(ctx, W * 1.04, y - H * 0.004, W * 0.32, H * 0.105, berry_cluster, 1.0, 0.06)


def paint_main_crates(ctx):
    y = CRATE_TOP + H * 0.05
    crate(ctx, W * 0.02, y + H * 0.015, W * 0.40, H * 0.16, melon, 0.55, 0.14, 3)
    crate(ctx, W * 0.40, y, W * 0.46, H * 0.17, apple, 1.0, 0.075)
    berry_crate(ctx, W * 0.86, y + H * 0.01, W * 0.44, H * 0.165)

    y2 = y + H * 0.185
    crate(ctx, W * 0.16, y2, W * 0.52, H * 0.185, orange_fruit, 1.0, 0.08)
    crate(ctx, W * 0.68, y2 + H * 0.008, W * 0.5, H * 0.185, strawberry, 0.9, 0.075)


def paint_near(ctx):
    y = H * 0.845
    crate(ctx, W * 0.26, y, W * 0.7, H * 0.22, apple, 1.0, 0.085)
    crate(ctx, W * 0.92, y + H * 0.01, W * 0.64, H * 0.22, lemon, 1.0, 0.085)


# ------------------------------------------------------------- the grade

def compose(parts):
    base = parts[0]
    for img in parts[1:]:
        base = Image.alpha_composite(base, img)
    return base


def grade(img):
    img = img.convert('RGB')

    # warm it up a touch and lift the contrast, the way low sun does
    arr = np.asarray(img).astype(np.float32)
    arr[..., 0] *= 1.045
    arr[..., 2] *= 0.965
    arr = np.clip(arr, 0, 255)
    img = Image.fromarray(arr.astype(np.uint8))
    img = ImageEnhance.Contrast(img).enhance(1.06)
    img = ImageEnhance.Color(img).enhance(0.97)

    # vignette
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    dx = (xx - W * 0.5) / (W * 0.62)
    dy = (yy - H * 0.46) / (H * 0.66)
    falloff = np.clip(1 - (dx * dx + dy * dy) * 0.55, 0.45, 1.0)[..., None]
    arr = np.asarray(img).astype(np.float32) * falloff
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))

    # a little grain so the flat gradients do not band
    noise = np.random.normal(0, 3.1, (H, W, 1)).astype(np.float32)
    arr = np.clip(np.asarray(img).astype(np.float32) + noise, 0, 255)
    return Image.fromarray(arr.astype(np.uint8))


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'img/dock.jpg'

    s_bg, c_bg = layer()
    paint_backdrop(c_bg)
    paint_ship(c_bg)

    s_far, c_far = layer()
    paint_far_crates(c_far)

    s_mid, c_mid = layer()
    paint_main_crates(c_mid)

    s_near, c_near = layer()
    paint_near(c_near)

    # depth of field: everything but the middle distance goes soft
    bg = to_pil(s_bg).filter(ImageFilter.GaussianBlur(9))
    far = to_pil(s_far).filter(ImageFilter.GaussianBlur(4.5))
    mid = to_pil(s_mid).filter(ImageFilter.GaussianBlur(0.7))
    near = to_pil(s_near).filter(ImageFilter.GaussianBlur(7))

    img = grade(compose([bg, far, mid, near]))
    img.save(out, 'JPEG', quality=84, optimize=True, progressive=True)
    print('wrote %s  %dx%d' % (out, W, H))


if __name__ == '__main__':
    main()
