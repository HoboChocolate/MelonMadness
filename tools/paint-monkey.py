#!/usr/bin/env python3
"""The monkey in the jungle canopy.

He is painted as three separate pictures rather than baked into the
background, because the background is cropped to fit whatever window the
game is in and nothing in it can be relied on to stay where it was put.
The three are the same monkey with a different face:

    idle   eyes open, watching
    blink  eyes shut
    grin   eyes bright, a big open smile

The game swaps between them.  Run:  python3 tools/paint-monkey.py
"""

import io
import math
import os

import cairocffi as cairo
from PIL import Image

SCALE = 2                     # drawn big for clean curves...
SAVE = 2.0 / 3.0              # ...and saved at the size it is actually shown
W, H = 420 * SCALE, 460 * SCALE

FUR_DARK = (0x3f / 255, 0x27 / 255, 0x16 / 255)
FUR = (0x6d / 255, 0x47 / 255, 0x29 / 255)
FUR_LIT = (0xa8 / 255, 0x76 / 255, 0x45 / 255)
SKIN = (0xd8 / 255, 0xa5 / 255, 0x72 / 255)
SKIN_LIT = (0xf0 / 255, 0xcb / 255, 0x9a / 255)
SKIN_DARK = (0xb0 / 255, 0x7c / 255, 0x4e / 255)
EYE_WHITE = (0xfd / 255, 0xfa / 255, 0xf2 / 255)
PUPIL = (0x26 / 255, 0x17 / 255, 0x0e / 255)
MOUTH = (0x55 / 255, 0x27 / 255, 0x1c / 255)
TONGUE = (0xd4 / 255, 0x6f / 255, 0x68 / 255)
TOOTH = (0xff / 255, 0xfa / 255, 0xee / 255)
VINE = (0x3e / 255, 0x5c / 255, 0x22 / 255)
VINE_LIT = (0x6f / 255, 0x95 / 255, 0x37 / 255)
LEAF = (0x2d / 255, 0x56 / 255, 0x1d / 255)
LEAF_LIT = (0x74 / 255, 0xb0 / 255, 0x3e / 255)


def s(v):
    return v * SCALE


def ball(ctx, cx, cy, r, dark, lit, lean=0.45):
    """A rounded shape lit from the upper left."""
    g = cairo.RadialGradient(s(cx) - s(r) * lean, s(cy) - s(r) * lean, s(r) * 0.08,
                             s(cx), s(cy), s(r) * 1.12)
    g.add_color_stop_rgb(0, *lit)
    g.add_color_stop_rgb(0.55, *[(a + b) / 2 for a, b in zip(lit, dark)])
    g.add_color_stop_rgb(1, *dark)
    ctx.set_source(g)


def ellipse(ctx, cx, cy, rx, ry, rot=0.0):
    ctx.save()
    ctx.translate(s(cx), s(cy))
    ctx.rotate(rot)
    ctx.scale(s(rx), s(ry))
    ctx.arc(0, 0, 1, 0, math.tau)
    ctx.restore()


def leaf(ctx, cx, cy, length, width, angle, lit=0.5):
    ctx.save()
    ctx.translate(s(cx), s(cy))
    ctx.rotate(angle)
    ctx.move_to(0, -s(length) / 2)
    ctx.curve_to(s(width) / 2, -s(length) * 0.2, s(width) / 2, s(length) * 0.2,
                 0, s(length) / 2)
    ctx.curve_to(-s(width) / 2, s(length) * 0.2, -s(width) / 2, -s(length) * 0.2,
                 0, -s(length) / 2)
    ctx.close_path()
    g = cairo.LinearGradient(-s(width) / 2, 0, s(width) / 2, 0)
    g.add_color_stop_rgb(0, *[c * (0.6 + 0.4 * lit) for c in LEAF_LIT])
    g.add_color_stop_rgb(1, *LEAF)
    ctx.set_source(g)
    ctx.fill_preserve()
    ctx.set_source_rgba(0, 0, 0, 0.22)
    ctx.set_line_width(s(1.4))
    ctx.stroke()
    # the midrib
    ctx.move_to(0, -s(length) * 0.46)
    ctx.line_to(0, s(length) * 0.46)
    ctx.set_source_rgba(0, 0, 0, 0.18)
    ctx.set_line_width(s(2.0))
    ctx.stroke()
    ctx.restore()


def limb(ctx, points, width, dark, lit):
    """A furry arm or leg: a thick stroke with a lighter edge on the sun side."""
    ctx.move_to(s(points[0][0]), s(points[0][1]))
    for i in range(1, len(points) - 1, 2):
        ctx.curve_to(s(points[i][0]), s(points[i][1]),
                     s(points[i][0]), s(points[i][1]),
                     s(points[i + 1][0]), s(points[i + 1][1]))
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_line_join(cairo.LINE_JOIN_ROUND)
    ctx.set_line_width(s(width))
    ctx.set_source_rgb(*dark)
    ctx.stroke_preserve()
    ctx.set_line_width(s(width) * 0.52)
    ctx.set_source_rgb(*lit)
    ctx.stroke()


def draw_monkey(ctx, face):
    # ---- the vine he is hanging from
    ctx.move_to(s(356), 0)
    ctx.curve_to(s(382), s(56), s(322), s(104), s(334), s(158))
    ctx.set_line_width(s(13))
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    ctx.set_source_rgb(*VINE)
    ctx.stroke_preserve()
    ctx.set_line_width(s(5))
    ctx.set_source_rgb(*VINE_LIT)
    ctx.stroke()
    leaf(ctx, 388, 40, 56, 26, 0.9, 0.8)
    leaf(ctx, 312, 98, 48, 22, -0.7, 0.5)

    # ---- tail, curling out behind him
    ctx.move_to(s(262), s(348))
    ctx.curve_to(s(360), s(384), s(382), s(288), s(330), s(252))
    ctx.curve_to(s(304), s(234), s(284), s(250), s(288), s(268))
    ctx.set_line_width(s(17))
    ctx.set_source_rgb(*FUR_DARK)
    ctx.stroke_preserve()
    ctx.set_line_width(s(7))
    ctx.set_source_rgb(*FUR)
    ctx.stroke()

    # ---- body
    ellipse(ctx, 214, 352, 86, 96)
    ball(ctx, 214, 352, 96, FUR_DARK, FUR_LIT)
    ctx.fill()
    ellipse(ctx, 212, 368, 54, 64)
    ball(ctx, 212, 368, 64, SKIN_DARK, SKIN_LIT, 0.35)
    ctx.fill()

    # ---- legs tucked under
    limb(ctx, [(170, 392), (138, 436), (176, 448)], 34, FUR_DARK, FUR)
    limb(ctx, [(258, 392), (292, 436), (254, 450)], 34, FUR_DARK, FUR)

    # ---- the arm up on the vine, and the other resting
    limb(ctx, [(282, 296), (316, 220), (330, 164)], 30, FUR_DARK, FUR)
    limb(ctx, [(158, 316), (120, 352), (142, 398)], 28, FUR_DARK, FUR)

    # hands
    ellipse(ctx, 332, 156, 20, 17, -0.3)
    ball(ctx, 332, 156, 20, SKIN_DARK, SKIN_LIT, 0.4)
    ctx.fill()
    ellipse(ctx, 142, 402, 19, 16, 0.2)
    ball(ctx, 142, 402, 19, SKIN_DARK, SKIN_LIT, 0.4)
    ctx.fill()

    # ---- ears
    for ex in (124, 296):
        ellipse(ctx, ex, 216, 36, 40)
        ball(ctx, ex, 216, 40, FUR_DARK, FUR_LIT)
        ctx.fill()
        ellipse(ctx, ex + (8 if ex < 210 else -8), 218, 20, 24)
        ball(ctx, ex, 218, 24, SKIN_DARK, SKIN_LIT, 0.3)
        ctx.fill()

    # ---- head
    ellipse(ctx, 210, 214, 96, 90)
    ball(ctx, 210, 214, 94, FUR_DARK, FUR_LIT)
    ctx.fill()

    # face mask
    ellipse(ctx, 210, 228, 72, 70)
    ball(ctx, 210, 224, 72, SKIN_DARK, SKIN_LIT, 0.3)
    ctx.fill()

    # a tuft of fur on top
    for dx, ln, ang in ((-24, 17, -0.6), (0, 21, -0.05), (22, 17, 0.5)):
        ctx.save()
        ctx.translate(s(210 + dx), s(132))
        ctx.rotate(ang)
        ctx.move_to(0, 0)
        ctx.curve_to(s(-6), s(-ln * 0.6), s(6), s(-ln * 0.8), 0, s(-ln))
        ctx.set_line_width(s(13))
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.set_source_rgb(*FUR_DARK)
        ctx.stroke()
        ctx.restore()

    # ---- brow
    ctx.save()
    ctx.set_source_rgba(*FUR_DARK, 0.5)
    ctx.set_line_width(s(7))
    ctx.set_line_cap(cairo.LINE_CAP_ROUND)
    for bx in (176, 244):
        lift = 13 if face == 'grin' else 0
        bend = 13 if face == 'grin' else 9
        ctx.move_to(s(bx - 21), s(192 - lift))
        ctx.curve_to(s(bx - 7), s(192 - lift - bend), s(bx + 7), s(192 - lift - bend),
                     s(bx + 21), s(192 - lift))
        ctx.stroke()
    ctx.restore()

    # ---- eyes
    for ex in (180, 240):
        if face == 'blink':
            ctx.save()
            ctx.set_source_rgb(*MOUTH)
            ctx.set_line_width(s(6))
            ctx.set_line_cap(cairo.LINE_CAP_ROUND)
            ctx.move_to(s(ex - 17), s(210))
            ctx.curve_to(s(ex - 6), s(221), s(ex + 6), s(221), s(ex + 17), s(210))
            ctx.stroke()
            ctx.restore()
            continue
        r = 19 if face == 'grin' else 17
        ellipse(ctx, ex, 211, r, r * 1.04)
        ctx.set_source_rgb(*EYE_WHITE)
        ctx.fill()
        ellipse(ctx, ex + 2, 212, r * 0.56, r * 0.6)
        ctx.set_source_rgb(*PUPIL)
        ctx.fill()
        ellipse(ctx, ex - 2, 206, r * 0.2, r * 0.2)
        ctx.set_source_rgba(1, 1, 1, 0.92)
        ctx.fill()
        ctx.save()           # a soft line round the eye so it sits in the face
        ellipse(ctx, ex, 211, r, r * 1.04)
        ctx.set_source_rgba(*SKIN_DARK, 0.55)
        ctx.set_line_width(s(2.2))
        ctx.stroke()
        ctx.restore()

    # ---- muzzle
    ellipse(ctx, 210, 262, 46, 32)
    ball(ctx, 210, 258, 36, SKIN_DARK, SKIN_LIT, 0.3)
    ctx.fill()

    # nostrils
    for nx in (200, 220):
        ellipse(ctx, nx, 250, 4.5, 6)
        ctx.set_source_rgba(*MOUTH, 0.75)
        ctx.fill()

    # ---- mouth
    if face == 'grin':
        ctx.save()
        ellipse(ctx, 210, 276, 34, 22)
        ctx.set_source_rgb(*MOUTH)
        ctx.fill()
        ctx.save()
        ellipse(ctx, 210, 276, 34, 22)
        ctx.clip()
        ellipse(ctx, 210, 258, 30, 11)
        ctx.set_source_rgb(*TOOTH)
        ctx.fill()
        ellipse(ctx, 210, 292, 20, 11)
        ctx.set_source_rgb(*TONGUE)
        ctx.fill()
        ctx.restore()
        ctx.restore()
    else:
        ctx.save()
        ctx.set_source_rgb(*MOUTH)
        ctx.set_line_width(s(5))
        ctx.set_line_cap(cairo.LINE_CAP_ROUND)
        ctx.move_to(s(188), s(272))
        ctx.curve_to(s(200), s(282), s(220), s(282), s(232), s(272))
        ctx.stroke()
        ctx.restore()

    # ---- a few leaves in front, so he is sitting in the canopy
    leaf(ctx, 126, 424, 150, 62, 1.25, 0.35)
    leaf(ctx, 318, 436, 160, 66, -1.1, 0.7)
    leaf(ctx, 222, 452, 130, 56, 0.2, 0.5)


def main():
    out_dir = 'img'
    os.makedirs(out_dir, exist_ok=True)
    for face in ('idle', 'blink', 'grin'):
        surface = cairo.ImageSurface(cairo.FORMAT_ARGB32, W, H)
        ctx = cairo.Context(surface)
        draw_monkey(ctx, face)
        path = os.path.join(out_dir, 'monkey-%s.png' % face)
        buf = io.BytesIO()
        surface.write_to_png(buf)
        buf.seek(0)
        img = Image.open(buf)
        img = img.resize((int(W * SAVE), int(H * SAVE)), Image.LANCZOS)
        img.save(path, optimize=True)
        print('wrote %s  %dx%d  %dkB'
              % (path, img.width, img.height, os.path.getsize(path) / 1024))


if __name__ == '__main__':
    main()
