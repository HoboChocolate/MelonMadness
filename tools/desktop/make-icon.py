#!/usr/bin/env python3
"""Melon Madness - draws the desktop icon.

    python3 tools/desktop/make-icon.py

Writes melon-madness-<size>.png for every size a Linux desktop asks for.
The icon is a watermelon slice on the same sunset the game's background
uses, drawn rather than exported from anywhere, so it can be changed.

Needs: pip install cairocffi
"""

import math
import os
import sys

import cairocffi as cairo

SIZES = [16, 24, 32, 48, 64, 128, 256, 512]
HERE = os.path.dirname(os.path.abspath(__file__))


def rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def solid(ctx, colour, alpha=1.0):
    r, g, b = rgb(colour)
    ctx.set_source_rgba(r, g, b, alpha)


def rounded(ctx, x, y, w, h, r):
    ctx.new_sub_path()
    ctx.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    ctx.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    ctx.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    ctx.arc(x + r, y + r, r, math.pi, 1.5 * math.pi)
    ctx.close_path()


def draw(size, detail=True):
    surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    ctx = cairo.Context(surface)
    ctx.set_antialias(cairo.ANTIALIAS_BEST)
    s = size / 100.0        # work in a 100 unit square
    ctx.scale(s, s)

    # the tile: the game's sky, top to bottom
    rounded(ctx, 2, 2, 96, 96, 22)
    sky = cairo.LinearGradient(0, 0, 0, 100)
    for stop, colour in [(0.0, '#2b2a55'), (0.45, '#9c4f63'),
                         (0.75, '#e8793a'), (1.0, '#ffc877')]:
        r, g, b = rgb(colour)
        sky.add_color_stop_rgba(stop, r, g, b, 1)
    ctx.set_source(sky)
    ctx.fill_preserve()
    solid(ctx, '#2a1810', 0.55)
    ctx.set_line_width(3)
    ctx.stroke()

    if detail:
        # the low sun behind the fruit
        glow = cairo.RadialGradient(50, 44, 2, 50, 44, 34)
        for stop, colour, alpha in [(0.0, '#fff0c0', 0.85), (0.5, '#ffbe72', 0.35),
                                    (1.0, '#ff9c55', 0.0)]:
            r, g, b = rgb(colour)
            glow.add_color_stop_rgba(stop, r, g, b, alpha)
        ctx.arc(50, 44, 34, 0, math.tau)
        ctx.set_source(glow)
        ctx.fill()

    # the slice, flat side down, tilted a little
    ctx.save()
    ctx.translate(50, 60)
    ctx.rotate(-0.12)
    radius = 36

    def dome(rr, colour):
        ctx.new_path()
        ctx.arc(0, 0, rr, math.pi, 0)
        ctx.close_path()
        solid(ctx, colour)
        ctx.fill()

    # a shadow under it, so it sits on the tile
    ctx.save()
    ctx.translate(0, 2.5)
    ctx.scale(1, 0.12)
    ctx.arc(0, 0, radius * 0.8, 0, math.tau)
    solid(ctx, '#2a1008', 0.32)
    ctx.fill()
    ctx.restore()

    dome(radius, '#2f7d32')                     # rind
    if detail:
        ctx.save()
        ctx.new_path()
        ctx.arc(0, 0, radius, math.pi, 0)
        ctx.close_path()
        ctx.clip()
        solid(ctx, '#17461c', 0.5)
        for k in range(-2, 3):
            mid = math.pi + (k + 2.5) * math.pi / 5
            half = (math.pi / 5) * 0.3
            ctx.new_path()
            ctx.arc(0, 0, radius * 1.05, mid - half, mid + half)
            ctx.arc_negative(0, 0, radius * 0.82, mid + half, mid - half)
            ctx.close_path()
            ctx.fill()
        ctx.restore()

    dome(radius * 0.86, '#f2f7e6')              # pith
    dome(radius * 0.76, '#ea3b52')              # flesh

    if detail:
        flesh = cairo.LinearGradient(0, -radius, 0, 0)
        for stop, colour in [(0.0, '#ff8d97'), (1.0, '#c8162f')]:
            r, g, b = rgb(colour)
            flesh.add_color_stop_rgba(stop, r, g, b, 1)
        ctx.new_path()
        ctx.arc(0, 0, radius * 0.76, math.pi, 0)
        ctx.close_path()
        ctx.set_source(flesh)
        ctx.fill()

        solid(ctx, '#2b1109')
        for sx, sy in [(-0.42, -0.26), (0.0, -0.46), (0.42, -0.26), (-0.2, -0.1), (0.2, -0.1)]:
            ctx.save()
            ctx.translate(sx * radius, sy * radius)
            ctx.rotate(sx * 0.7)
            ctx.scale(1, 1.5)
            ctx.arc(0, 0, radius * 0.072, 0, math.tau)
            ctx.fill()
            ctx.restore()

        # a highlight across the cut
        ctx.save()
        ctx.translate(-radius * 0.26, -radius * 0.3)
        ctx.rotate(-0.4)
        ctx.scale(1, 0.32)
        ctx.arc(0, 0, radius * 0.34, 0, math.tau)
        solid(ctx, '#ffffff', 0.3)
        ctx.fill()
        ctx.restore()

    ctx.restore()
    return surface


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else HERE
    for size in SIZES:
        surface = draw(size, detail=size >= 32)
        name = os.path.join(out, 'melon-madness-%d.png' % size)
        surface.write_to_png(name)
        print('wrote', os.path.relpath(name, os.path.dirname(HERE)))


if __name__ == '__main__':
    main()
