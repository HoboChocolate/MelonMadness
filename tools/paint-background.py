#!/usr/bin/env python3
"""Melon Madness - paints the background.

An evening harbour: low sun, water, a plank dock and crates of fruit.
Drawn with cairo so it is a few hundred lines of code rather than a
photograph nobody has the rights to.

    python3 tools/paint-background.py [out.jpg]

Needs: pip install cairocffi pillow
"""

import io
import math
import random
import sys

import cairocffi as cairo
from PIL import Image

W, H = 1536, 2048
HORIZON = int(H * 0.455)
DOCK_TOP = int(H * 0.645)

random.seed(20261220)


# ----------------------------------------------------------------- helpers

def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def linear(ctx, x0, y0, x1, y1, stops):
    g = cairo.LinearGradient(x0, y0, x1, y1)
    for offset, colour, alpha in stops:
        r, gg, b = rgb(colour)
        g.add_color_stop_rgba(offset, r, gg, b, alpha)
    return g


def radial(ctx, cx, cy, r0, r1, stops):
    g = cairo.RadialGradient(cx, cy, r0, cx, cy, r1)
    for offset, colour, alpha in stops:
        r, gg, b = rgb(colour)
        g.add_color_stop_rgba(offset, r, gg, b, alpha)
    return g


def fill_rect(ctx, x, y, w, h, source):
    ctx.save()
    ctx.rectangle(x, y, w, h)
    ctx.set_source(source)
    ctx.fill()
    ctx.restore()


def solid(ctx, colour, alpha=1.0):
    r, g, b = rgb(colour)
    ctx.set_source_rgba(r, g, b, alpha)


# ----------------------------------------------------------------- the sky

def paint_sky(ctx):
    fill_rect(ctx, 0, 0, W, HORIZON + 4, linear(ctx, 0, 0, 0, HORIZON, [
        (0.00, '#121d3a', 1), (0.28, '#3c3661', 1), (0.52, '#9c4f63', 1),
        (0.74, '#e07a46', 1), (0.90, '#f6a24a', 1),
        (1.00, '#ffd79a', 1),
    ]))

    # high cloud, lit from underneath
    for i in range(9):
        y = HORIZON * (0.14 + 0.085 * i) + random.uniform(-14, 14)
        w = random.uniform(W * 0.3, W * 0.95)
        x = random.uniform(-W * 0.1, W - w * 0.4)
        h = random.uniform(10, 30) * (1 + i * 0.1)
        warmth = min(1.0, 0.25 + i * 0.1)
        ctx.save()
        ctx.translate(x + w / 2, y)
        ctx.scale(1, h / w)
        g = radial(ctx, 0, 0, 0, w / 2, [
            (0.0, '#ffd9a8', 0.30 * warmth),
            (0.55, '#e88f66', 0.18 * warmth),
            (1.0, '#e88f66', 0.0),
        ])
        ctx.arc(0, 0, w / 2, 0, math.tau)
        ctx.set_source(g)
        ctx.fill()
        ctx.restore()


def paint_sun(ctx):
    cx, cy, r = W * 0.6, HORIZON - H * 0.085, H * 0.045

    # bloom
    ctx.save()
    ctx.arc(cx, cy, r * 9, 0, math.tau)
    ctx.set_source(radial(ctx, cx, cy, r * 0.6, r * 9, [
        (0.0, '#fff3cf', 0.55), (0.18, '#ffc978', 0.30),
        (0.45, '#f08a4a', 0.14), (1.0, '#e2663a', 0.0),
    ]))
    ctx.fill()
    ctx.restore()

    ctx.save()
    ctx.arc(cx, cy, r, 0, math.tau)
    ctx.set_source(radial(ctx, cx, cy, 0, r, [
        (0.0, '#fffdf2', 1.0), (0.6, '#ffe9ad', 1.0), (1.0, '#ffc776', 0.9),
    ]))
    ctx.fill()
    ctx.restore()
    return cx, cy


# ----------------------------------------------------------------- the land

def palm(ctx, x, base_y, scale, lean=1.0):
    """A silhouetted palm. lean flips it left or right."""
    trunk_h = 260 * scale
    ctx.save()
    ctx.translate(x, base_y)
    ctx.scale(lean, 1)

    solid(ctx, '#19131c', 0.93)
    ctx.move_to(-9 * scale, 0)
    ctx.curve_to(-4 * scale, -trunk_h * 0.45, 18 * scale, -trunk_h * 0.75, 34 * scale, -trunk_h)
    ctx.line_to(46 * scale, -trunk_h)
    ctx.curve_to(26 * scale, -trunk_h * 0.74, 6 * scale, -trunk_h * 0.45, 9 * scale, 0)
    ctx.close_path()
    ctx.fill()

    top_x, top_y = 40 * scale, -trunk_h
    for i in range(8):
        a = math.pi * (0.12 + i / 7.6) + random.uniform(-0.08, 0.08)
        length = (95 + random.uniform(-22, 34)) * scale
        dx, dy = math.cos(a) * length, -abs(math.sin(a)) * length * 0.75
        droop = 42 * scale
        ctx.move_to(top_x, top_y)
        ctx.curve_to(top_x + dx * 0.4, top_y + dy * 0.95,
                     top_x + dx * 0.8, top_y + dy * 0.9,
                     top_x + dx, top_y + dy + droop)
        ctx.curve_to(top_x + dx * 0.75, top_y + dy * 0.55,
                     top_x + dx * 0.4, top_y + dy * 0.35,
                     top_x, top_y)
        ctx.close_path()
        ctx.fill()
    ctx.restore()


def paint_headland(ctx):
    # a low island on the left of the horizon
    ctx.save()
    solid(ctx, '#241a2c', 0.9)
    ctx.move_to(-20, HORIZON + 2)
    ctx.curve_to(W * 0.06, HORIZON - 34, W * 0.14, HORIZON - 20, W * 0.26, HORIZON + 2)
    ctx.close_path()
    ctx.fill()
    ctx.restore()

    palm(ctx, W * 0.07, HORIZON + 2, 0.34, 1)
    palm(ctx, W * 0.15, HORIZON + 3, 0.26, -1)

    # a boat, small and far out
    ctx.save()
    solid(ctx, '#2b1f2e', 0.85)
    bx, by = W * 0.82, HORIZON - 10
    ctx.move_to(bx - 26, by)
    ctx.line_to(bx + 26, by)
    ctx.line_to(bx + 16, by + 9)
    ctx.line_to(bx - 16, by + 9)
    ctx.close_path()
    ctx.fill()
    ctx.move_to(bx - 2, by)
    ctx.line_to(bx - 2, by - 34)
    ctx.line_to(bx + 16, by - 2)
    ctx.close_path()
    ctx.fill()
    ctx.restore()


# ---------------------------------------------------------------- the water

def paint_sea(ctx, sun_x):
    fill_rect(ctx, 0, HORIZON, W, DOCK_TOP - HORIZON + 40,
              linear(ctx, 0, HORIZON, 0, DOCK_TOP + 40, [
                  (0.00, '#f3b47f', 1),
                  (0.10, '#c97a63', 1),
                  (0.42, '#4f4f70', 1),
                  (1.00, '#1d2742', 1),
              ]))

    # the sun's path on the water: short bright dashes, wider and sparser
    # as they come towards the viewer
    rows = 70
    for i in range(rows):
        t = i / rows
        y = HORIZON + (DOCK_TOP + 30 - HORIZON) * (t ** 1.7)
        spread = 16 + 300 * (t ** 1.5)
        count = 2 + int(7 * t)
        thickness = 1.6 + 7 * t
        for _ in range(count):
            dx = random.gauss(0, spread * 0.5)
            if abs(dx) > spread:
                continue
            length = max(6.0, (spread - abs(dx)) * random.uniform(0.18, 0.5))
            fade = (1 - abs(dx) / spread) * (1 - t * 0.45)
            ctx.save()
            ctx.set_line_width(thickness)
            ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            solid(ctx, '#ffd9a0', max(0.0, 0.5 * fade))
            ctx.move_to(sun_x + dx - length / 2, y)
            ctx.line_to(sun_x + dx + length / 2, y)
            ctx.stroke()
            ctx.restore()

    # a few darker swells for depth
    for i in range(40):
        t = random.random()
        y = HORIZON + (DOCK_TOP + 30 - HORIZON) * (t ** 1.6)
        length = random.uniform(60, 420) * (0.3 + t)
        x = random.uniform(-100, W)
        ctx.save()
        ctx.set_line_width(1.5 + 5 * t)
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        solid(ctx, '#17203a', 0.20 + 0.2 * t)
        ctx.move_to(x, y)
        ctx.line_to(x + length, y)
        ctx.stroke()
        ctx.restore()


# ----------------------------------------------------------------- the dock

def paint_dock(ctx):
    fill_rect(ctx, 0, DOCK_TOP - 6, W, H - DOCK_TOP + 6,
              linear(ctx, 0, DOCK_TOP, 0, H, [
                  (0.00, '#6b4a30', 1), (0.25, '#53371f', 1),
                  (0.70, '#3a2516', 1), (1.00, '#241610', 1),
              ]))

    # planks running away from the viewer, converging slightly
    vanish_x = W * 0.52
    planks = 13
    for i in range(planks + 1):
        t = i / planks
        x_near = -W * 0.35 + t * W * 1.7
        x_far = vanish_x + (x_near - vanish_x) * 0.28
        ctx.save()
        ctx.set_line_width(3)
        solid(ctx, '#1b0f09', 0.55)
        ctx.move_to(x_far, DOCK_TOP - 4)
        ctx.line_to(x_near, H)
        ctx.stroke()
        ctx.set_line_width(1.6)
        solid(ctx, '#8a6240', 0.22)
        ctx.move_to(x_far + 4, DOCK_TOP - 4)
        ctx.line_to(x_near + 7, H)
        ctx.stroke()
        ctx.restore()

    # cross boards
    for i in range(9):
        t = (i / 8) ** 1.5
        y = DOCK_TOP + (H - DOCK_TOP) * t
        ctx.save()
        ctx.set_line_width(2 + 4 * t)
        solid(ctx, '#140c07', 0.4)
        ctx.move_to(0, y)
        ctx.line_to(W, y)
        ctx.stroke()
        ctx.restore()

    # the lip of the dock catches the last of the sun
    ctx.save()
    ctx.set_line_width(5)
    solid(ctx, '#ffba6e', 0.5)
    ctx.move_to(0, DOCK_TOP - 5)
    ctx.line_to(W, DOCK_TOP - 5)
    ctx.stroke()
    ctx.restore()

    # grain
    for _ in range(900):
        x = random.uniform(0, W)
        y = random.uniform(DOCK_TOP, H)
        depth = (y - DOCK_TOP) / (H - DOCK_TOP)
        ctx.save()
        ctx.set_line_width(random.uniform(0.6, 2.2))
        solid(ctx, '#0f0906' if random.random() < 0.6 else '#9b6e47',
              random.uniform(0.04, 0.14))
        ctx.move_to(x, y)
        ctx.line_to(x + random.uniform(20, 90) * (0.4 + depth), y + random.uniform(-2, 2))
        ctx.stroke()
        ctx.restore()


# ---------------------------------------------------------------- the fruit

FRUIT_COLOURS = [
    ('#e8536a', '#7c1326'),   # watermelon
    ('#e03127', '#6d0d14'),   # apple
    ('#f08a1e', '#8a4406'),   # orange
    ('#8348c0', '#2d1050'),   # grapes
    ('#f7d31b', '#8a6a02'),   # lemon
    ('#df203c', '#6b0a1c'),   # strawberry
    ('#3a4fa3', '#101a44'),   # blueberry
    ('#5aa54a', '#1d4a1a'),   # a green melon, for the pile
]


def mix(c1, c2, t):
    a, b = rgb(c1), rgb(c2)
    out = tuple(a[i] + (b[i] - a[i]) * t for i in range(3))
    return '#%02x%02x%02x' % tuple(int(v * 255) for v in out)


def blob(ctx, x, y, r, light, dark, shade=0.55, rim=0.75):
    """One piece of fruit. The sun is behind the dock, so fruit is mostly in
    shadow with a hot rim along its top edge."""
    lit = mix(light, '#2a1812', shade)
    deep = mix(dark, '#150c0a', min(0.85, shade + 0.2))

    ctx.save()
    ctx.arc(x, y, r, 0, math.tau)
    ctx.set_source(radial(ctx, x - r * 0.25, y + r * 0.1, r * 0.05, r * 1.3, [
        (0.0, lit, 1.0), (0.6, mix(lit, deep, 0.5), 1.0), (1.0, deep, 1.0),
    ]))
    ctx.fill()

    # rim light along the top, where the low sun catches it
    ctx.arc(x, y, r, 0, math.tau)
    ctx.clip()
    ctx.set_source(radial(ctx, x + r * 0.15, y - r * 0.95, r * 0.05, r * 1.5, [
        (0.0, '#ffd59a', rim), (0.45, '#ff9d58', rim * 0.4), (1.0, '#ff9d58', 0.0),
    ]))
    ctx.paint()
    ctx.restore()


def heap(ctx, cx, top_y, w, palette, rows=4):
    """A mound of fruit spilling over the lip of a crate. Drawn back to
    front so the near fruit overlaps what is behind it."""
    pieces = []
    for row in range(rows):
        depth = row / max(1, rows - 1)              # 0 = back, 1 = front
        count = int(w / 46) + 3
        for i in range(count):
            t = (i + random.uniform(-0.35, 0.35)) / max(1, count - 1)
            profile = math.cos((t - 0.5) * math.pi * 1.05)
            x = cx + (t - 0.5) * w * 1.04
            y = top_y - profile * w * 0.17 * (1 - depth * 0.45) + depth * w * 0.07
            r = w * random.uniform(0.055, 0.082)
            light, dark = random.choice(palette)
            pieces.append((y, x, r, light, dark, depth))

    pieces.sort(key=lambda p: p[0])
    for y, x, r, light, dark, depth in pieces:
        # fruit at the back sits deeper in shadow
        shade = 0.72 - depth * 0.22
        rim = 0.55 + depth * 0.3
        # a pocket of shade under each piece, so the heap has depth
        ctx.save()
        ctx.set_source(radial(ctx, x, y + r * 0.5, r * 0.1, r * 1.5, [
            (0.0, '#0d0705', 0.45), (1.0, '#0d0705', 0.0),
        ]))
        ctx.arc(x, y + r * 0.45, r * 1.5, 0, math.tau)
        ctx.fill()
        ctx.restore()
        blob(ctx, x, y, r, light, dark, shade, rim)


def crate(ctx, x, y, w, h, palette, tilt=0.0):
    """A wooden crate, backlit, with fruit heaped over the top."""
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(tilt)

    # the body is in shadow: the sun is on the far side
    ctx.rectangle(-w / 2, -h, w, h)
    ctx.set_source(linear(ctx, -w / 2, -h, w / 2, 0, [
        (0.0, '#2a1a10', 1), (0.5, '#3c2616', 1), (1.0, '#1e120b', 1),
    ]))
    ctx.fill()

    # horizontal slats with dark gaps between them
    for i in range(4):
        yy = -h + h * (i + 0.5) / 4
        ctx.save()
        ctx.set_line_width(h * 0.05)
        solid(ctx, '#0c0705', 0.7)
        ctx.move_to(-w / 2, yy)
        ctx.line_to(w / 2, yy)
        ctx.stroke()
        ctx.set_line_width(h * 0.022)
        solid(ctx, '#b07c4a', 0.22)
        ctx.move_to(-w / 2, yy - h * 0.042)
        ctx.line_to(w / 2, yy - h * 0.042)
        ctx.stroke()
        ctx.restore()

    # uprights at the corners
    for sx in (-1, 1):
        ctx.rectangle(sx * w / 2 - (w * 0.075 if sx > 0 else 0), -h, w * 0.075, h)
        solid(ctx, '#452b19', 0.8)
        ctx.fill()

    # the top lip catches the sun
    ctx.save()
    ctx.set_line_width(w * 0.022)
    solid(ctx, '#ffb871', 0.55)
    ctx.move_to(-w / 2, -h)
    ctx.line_to(w / 2, -h)
    ctx.stroke()
    ctx.restore()

    heap(ctx, 0, -h, w, palette)
    ctx.restore()


def paint_crates(ctx):
    # the whole group sits in one pool of shade
    ctx.save()
    ctx.set_source(radial(ctx, W * 0.5, DOCK_TOP + H * 0.1, 10, W * 0.8, [
        (0.0, '#0e0806', 0.5), (0.6, '#0e0806', 0.22), (1.0, '#0e0806', 0.0),
    ]))
    ctx.rectangle(0, DOCK_TOP - 40, W, H - DOCK_TOP)
    ctx.fill()
    ctx.restore()

    # each crate holds one or two kinds, the way a real stall is stacked
    def palette(*idx):
        return [FRUIT_COLOURS[i] for i in idx]

    base = DOCK_TOP + H * 0.075
    crate(ctx, W * 0.16, base + 30, W * 0.30, H * 0.105, palette(2, 4), -0.02)
    crate(ctx, W * 0.84, base + 34, W * 0.31, H * 0.11, palette(1, 5), 0.025)
    crate(ctx, W * 0.03, base + H * 0.082, W * 0.26, H * 0.095, palette(0, 7), 0.01)
    crate(ctx, W * 0.97, base + H * 0.088, W * 0.27, H * 0.1, palette(3, 6), -0.015)
    crate(ctx, W * 0.5, base - H * 0.012, W * 0.25, H * 0.085, palette(7, 0), 0.0)

    # a few pieces rolled loose across the planks
    for _ in range(6):
        x = random.uniform(W * 0.06, W * 0.94)
        y = random.uniform(DOCK_TOP + H * 0.15, H * 0.96)
        depth = (y - DOCK_TOP) / (H - DOCK_TOP)
        r = 15 + 24 * depth
        light, dark = random.choice(FRUIT_COLOURS)
        ctx.save()
        ctx.set_source(radial(ctx, x + r * 0.1, y + r * 0.7, r * 0.1, r * 1.8, [
            (0.0, '#0b0604', 0.6), (1.0, '#0b0604', 0.0),
        ]))
        ctx.arc(x + r * 0.1, y + r * 0.6, r * 1.8, 0, math.tau)
        ctx.fill()
        ctx.restore()
        blob(ctx, x, y, r, light, dark, 0.66, 0.5)


# ------------------------------------------------------------- atmosphere

def paint_air(ctx):
    # warm haze gathering at the horizon
    fill_rect(ctx, 0, HORIZON - H * 0.1, W, H * 0.2,
              linear(ctx, 0, HORIZON - H * 0.1, 0, HORIZON + H * 0.1, [
                  (0.0, '#ffc78a', 0.0), (0.5, '#ffc78a', 0.26), (1.0, '#ffc78a', 0.0),
              ]))

    # vignette, so the board sits on something calm
    ctx.save()
    ctx.set_source(radial(ctx, W * 0.5, H * 0.45, H * 0.22, H * 0.82, [
        (0.0, '#000000', 0.0), (0.55, '#06080f', 0.18), (1.0, '#04060c', 0.62),
    ]))
    ctx.rectangle(0, 0, W, H)
    ctx.fill()
    ctx.restore()


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'img/dock.jpg'
    surface = cairo.ImageSurface(cairo.FORMAT_RGB24, W, H)
    ctx = cairo.Context(surface)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)

    paint_sky(ctx)
    sun_x, _ = paint_sun(ctx)
    paint_headland(ctx)
    paint_sea(ctx, sun_x)
    paint_dock(ctx)
    paint_crates(ctx)
    paint_air(ctx)

    buf = io.BytesIO()
    surface.write_to_png(buf)
    buf.seek(0)
    img = Image.open(buf).convert('RGB')
    img.save(out, 'JPEG', quality=82, optimize=True, progressive=True)
    print('wrote %s  %dx%d' % (out, W, H))


if __name__ == '__main__':
    main()
