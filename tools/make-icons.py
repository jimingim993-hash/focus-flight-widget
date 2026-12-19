#!/usr/bin/env python3
"""포커스 플라이트 아이콘 생성 — build/icon.png · icon.ico · tray.png, app/icons/*.png"""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
BUILD = ROOT / "build"
ICONS = ROOT / "app" / "icons"
BUILD.mkdir(exist_ok=True)
ICONS.mkdir(parents=True, exist_ok=True)

S = 1024
SS = 2  # supersample
W = S * SS


def vertical_gradient(size, stops):
    w, h = size
    img = Image.new("RGB", (1, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        # stops: [(0.0, (r,g,b)), ...]
        for i in range(len(stops) - 1):
            t0, c0 = stops[i]
            t1, c1 = stops[i + 1]
            if t0 <= t <= t1:
                k = (t - t0) / max(1e-9, t1 - t0)
                px[0, y] = tuple(int(round(c0[j] + (c1[j] - c0[j]) * k)) for j in range(3))
                break
    return img.resize((w, h))


def rounded_mask(size, radius):
    m = Image.new("L", size, 0)
    d = ImageDraw.Draw(m)
    d.rounded_rectangle([0, 0, size[0] - 1, size[1] - 1], radius=radius, fill=255)
    return m


def plane_layer(size, scale, color=(255, 255, 255, 255), angle=45):
    """위에서 본 여객기를 오른쪽으로 그린 뒤 angle 만큼 반시계로 회전."""
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    cx, cy = size / 2, size / 2

    def P(x, y):
        return (cx + x * scale, cy + y * scale)

    # 동체
    d.polygon([
        P(-0.98, 0.02), P(-0.86, 0.085), P(-0.4, 0.115), P(0.5, 0.115),
        P(0.86, 0.075), P(1.0, 0.0), P(0.86, -0.075), P(0.5, -0.115),
        P(-0.4, -0.115), P(-0.86, -0.085), P(-0.98, -0.02)
    ], fill=color)
    # 주익 (위·아래)
    for sgn in (1, -1):
        d.polygon([
            P(0.26, sgn * 0.1), P(0.08, sgn * 0.52), P(-0.14, sgn * 0.98),
            P(-0.34, sgn * 0.98), P(-0.22, sgn * 0.5), P(-0.14, sgn * 0.1)
        ], fill=color)
    # 꼬리날개
    for sgn in (1, -1):
        d.polygon([
            P(-0.6, sgn * 0.07), P(-0.75, sgn * 0.4), P(-0.93, sgn * 0.4),
            P(-0.84, sgn * 0.07)
        ], fill=color)
    # 엔진 (날개 밑 작은 포드)
    for sgn in (1, -1):
        ex, ey = P(-0.02, sgn * 0.5)
        rx, ry = scale * 0.075, scale * 0.045
        d.ellipse([ex - rx, ey - ry, ex + rx, ey + ry], fill=color)
    return layer.rotate(angle, resample=Image.BICUBIC)


def make_icon(maskable=False):
    # 배경 하늘 그라데이션
    if maskable:
        bg = vertical_gradient((W, W), [
            (0.0, (34, 110, 200)), (0.45, (90, 167, 236)),
            (0.8, (189, 226, 252)), (1.0, (233, 246, 255)),
        ]).convert("RGBA")
        mask = Image.new("L", (W, W), 255)
    else:
        bg = vertical_gradient((W, W), [
            (0.0, (34, 110, 200)), (0.45, (90, 167, 236)),
            (0.8, (189, 226, 252)), (1.0, (233, 246, 255)),
        ]).convert("RGBA")
        mask = rounded_mask((W, W), int(W * 0.225))

    # 구름 (아래쪽 옅게)
    cloud = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cloud)
    for (cx, cy, rx, ry, op) in [
        (0.18, 0.84, 0.24, 0.075, 140), (0.40, 0.88, 0.22, 0.065, 120),
        (0.80, 0.86, 0.22, 0.07, 120),
    ]:
        cd.ellipse([W * (cx - rx), W * (cy - ry), W * (cx + rx), W * (cy + ry)], fill=(255, 255, 255, op))
    cloud = cloud.filter(ImageFilter.GaussianBlur(W * 0.02))
    bg.alpha_composite(cloud)

    # 기내 창 테두리 링 (은은하게)
    ring = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring)
    pad = W * 0.135
    rd.rounded_rectangle([pad, pad, W - pad, W - pad], radius=W * 0.28, outline=(255, 255, 255, 70), width=int(W * 0.018))
    bg.alpha_composite(ring)

    # 비행기 (그림자 + 흰색)
    scale = W * (0.30 if not maskable else 0.26)
    shadow = plane_layer(W, scale, (8, 42, 86, 90))
    shadow = shadow.filter(ImageFilter.GaussianBlur(W * 0.012))
    bg.alpha_composite(shadow, (0, int(W * 0.025)))
    plane = plane_layer(W, scale, (255, 255, 255, 255))
    bg.alpha_composite(plane)

    # 붉은 탑승권 점 하나 (포인트)
    dot = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dot)
    r = W * 0.035
    dx, dy = W * 0.76, W * 0.24
    dd.ellipse([dx - r, dy - r, dx + r, dy + r], fill=(255, 255, 255, 235))
    dd.ellipse([dx - r * 0.62, dy - r * 0.62, dx + r * 0.62, dy + r * 0.62], fill=(201, 48, 74, 255))
    bg.alpha_composite(dot)

    out = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    out.paste(bg, (0, 0), mask)
    return out.resize((S, S), Image.LANCZOS)


icon = make_icon(False)
maskable = make_icon(True)

icon.resize((512, 512), Image.LANCZOS).save(ICONS / "icon-512.png")
icon.resize((192, 192), Image.LANCZOS).save(ICONS / "icon-192.png")
maskable.resize((512, 512), Image.LANCZOS).save(ICONS / "icon-512-maskable.png")

icon.resize((256, 256), Image.LANCZOS).save(BUILD / "icon.png")
icon.save(BUILD / "icon.ico", format="ICO", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])

# 트레이 아이콘 — 투명 배경 위 흰 비행기 + 하늘 타일 (32px)
tray = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
tbg = vertical_gradient((64, 64), [(0.0, (46, 128, 214)), (1.0, (140, 200, 245))]).convert("RGBA")
tray.paste(tbg, (0, 0), rounded_mask((64, 64), 14))
tplane = plane_layer(64, 64 * 0.31, (255, 255, 255, 255))
tray.alpha_composite(tplane)
tray.resize((32, 32), Image.LANCZOS).save(BUILD / "tray.png")

print("icons written:")
for p in [BUILD / "icon.png", BUILD / "icon.ico", BUILD / "tray.png", ICONS / "icon-192.png", ICONS / "icon-512.png", ICONS / "icon-512-maskable.png"]:
    print(" ", p.relative_to(ROOT), p.stat().st_size)
