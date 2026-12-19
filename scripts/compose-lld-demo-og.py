#!/usr/bin/env python3
"""
Composes 1200x630 Editorial Monograph Open Graph preview cards for all LLD mini-labs
from raw #interactive-demo crops stored in /tmp/lld-demo-raw/<slug>.png.
"""

import os
import re
import sys
import tempfile
import textwrap
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONTENT_LLD_DIR = os.path.join(ROOT_DIR, "apps", "web", "src", "content", "lld")
OUT_DIR = os.path.join(ROOT_DIR, "apps", "web", "public", "og", "lld-demos")
RAW_DIR = os.path.join(tempfile.gettempdir(), "lld-demo-raw")

W, H = 1200, 630
BG = (250, 249, 245)       # #faf9f5 Warm Paper
BORDER = (220, 217, 206)   # #dcd9ce
BORDER_MUTED = (201, 197, 184)
INK = (24, 24, 23)         # #181817
MUTED = (94, 93, 88)       # #5e5d58
ACCENT = (194, 89, 63)     # #c2593f
ACCENT_SOFT = (243, 234, 229)

CARD_COPY = {
    "api-rate-limiter": (
        "API Rate Limiter",
        "Token Bucket, Sliding Window & Leaky Bucket strategies with live burst throttling.",
    ),
    "bloom-filter-design": (
        "Bloom Filter",
        "Probabilistic bit-array membership testing with Double Hashing & MurmurHash3.",
    ),
    "book-my-show-design": (
        "BookMyShow Engine",
        "Concurrent seat locking, TTL expiry holds & deadlock-free cinema booking.",
    ),
    "cache-lld": (
        "Extensible Cache",
        "LRU / LFU eviction policies & Caffeine-style async ring buffer with worker drain.",
    ),
    "logging-framework-lld": (
        "Logging Framework",
        "Flyweight registry, O(1) level filtering, bounded AsyncAppender & TEXT/JSON sinks.",
    ),
    "parking-spot-lld": (
        "Parking Lot System",
        "Multi-floor spot allocation, dynamic fare strategies & live gate trajectories.",
    ),
    "search-auto-complete": (
        "Search Autocomplete",
        "Prefix trie ranking, ingestion batching & time-decay popularity strategies.",
    ),
    "splitwise-lld": (
        "Splitwise Engine",
        "Zero-penny-drift splits, canonical lock ordering & curved debt relationship graph.",
    ),
    "task-management-system": (
        "Task Management",
        "Layered DDD board, Cache-Aside LRU store & isolated observer event fan-out.",
    ),
    "vending-machine-lld": (
        "Vending Machine",
        "Cashless UPI QR payment flow, 5-state FSM, retries & DLQ refund recovery.",
    ),
}


def load_font(candidates, size):
    for p in candidates:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


SERIF_PATHS = [
    "/System/Library/Fonts/Supplemental/Georgia.ttf",
    "/System/Library/Fonts/NewYork.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
]
SANS_PATHS = [
    "/System/Library/Fonts/Helvetica.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]
MONO_PATHS = [
    "/System/Library/Fonts/Menlo.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
]


def draw_brand_spine(draw, x, y, w=8, h=42):
    stops = [
        (0.0, (47, 93, 140)),
        (0.45, (46, 111, 87)),
        (0.8, (194, 89, 63)),
        (1.0, (229, 180, 105)),
    ]
    for i in range(h):
        t = i / max(1, h - 1)
        for j in range(len(stops) - 1):
            t0, c0 = stops[j]
            t1, c1 = stops[j + 1]
            if t0 <= t <= t1:
                u = (t - t0) / max(1e-6, t1 - t0)
                col = tuple(int(c0[k] + (c1[k] - c0[k]) * u) for k in range(3))
                draw.line([(x, y + i), (x + w - 1, y + i)], fill=col)
                break


def compose_card(slug, raw_path):
    f_wordmark = load_font(SERIF_PATHS, 18)
    f_title = load_font(SERIF_PATHS, 42)
    f_body = load_font(SANS_PATHS, 18)
    f_badge = load_font(MONO_PATHS, 12)
    f_mono = load_font(MONO_PATHS, 12)
    f_url = load_font(MONO_PATHS, 13)

    title_text, desc_text = CARD_COPY.get(slug, (slug.replace("-", " ").title(), "Interactive Low-Level Design mini-lab."))

    canvas = Image.new("RGB", (W, H), BG)
    draw = ImageDraw.Draw(canvas)

    # Outer hairline frame
    draw.rectangle([28, 28, W - 29, H - 29], outline=BORDER, width=1)

    lx = 62
    col_right = 442

    # Brand spine & wordmark
    draw_brand_spine(draw, lx, 64, 8, 42)
    draw.text((lx + 20, 64), "JYOTIMOY KASHYAP", font=f_wordmark, fill=INK)
    draw.text((lx + 20, 89), "SYSTEMS & ARCHITECTURE", font=f_mono, fill=MUTED)

    # Badge
    badge_text = "TRY IT LIVE  ·  LLD MINI-LAB"
    bbox = draw.textbbox((0, 0), badge_text, font=f_badge)
    bw = (bbox[2] - bbox[0]) + 22
    bh = 28
    by = 186
    draw.rectangle([lx, by, lx + bw, by + bh], fill=ACCENT_SOFT, outline=(224, 179, 166), width=1)
    draw.text((lx + 11, by + 7), badge_text, font=f_badge, fill=ACCENT)

    # Wrapped serif title
    title_lines = textwrap.wrap(title_text, width=13)[:2]
    ty = 236
    for line in title_lines:
        draw.text((lx, ty), line, font=f_title, fill=INK)
        ty += 48

    # Wrapped body copy
    desc_lines = textwrap.wrap(desc_text, width=33)[:3]
    dy = ty + 18
    for line in desc_lines:
        draw.text((lx, dy), line, font=f_body, fill=MUTED)
        dy += 26

    # Bottom URL
    draw.line([(lx, 514), (col_right, 514)], fill=BORDER, width=1)
    draw.text((lx, 533), "jyotimoykashyap.me/lld/", font=f_url, fill=INK)
    draw.text((lx, 555), f"{slug}/demo", font=f_url, fill=ACCENT)

    # Divider
    draw.line([(468, 56), (468, H - 56)], fill=BORDER, width=1)

    # Right framed live screenshot (fit cleanly inside 670 x 540)
    crop = Image.open(raw_path).convert("RGB")
    max_w, max_h = 664, 540
    scale = min(max_w / crop.width, max_h / crop.height)
    tw = max(1, int(round(crop.width * scale)))
    th = max(1, int(round(crop.height * scale)))
    resized = crop.resize((tw, th), Image.Resampling.LANCZOS)

    # Center vertically and horizontally inside the right slot (x: 492..1156, y: 45..585)
    rx = 492 + (max_w - tw) // 2
    ry = 45 + (max_h - th) // 2
    canvas.paste(resized, (rx, ry))
    draw.rectangle([rx - 1, ry - 1, rx + tw, ry + th], outline=BORDER_MUTED, width=1)

    out_path = os.path.join(OUT_DIR, f"{slug}.png")
    canvas.save(out_path, "PNG", optimize=True)
    print(f"Generated {out_path} ({os.path.getsize(out_path)} bytes)")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    files = sorted(f for f in os.listdir(RAW_DIR) if f.endswith(".png"))
    if not files:
        print(f"No raw screenshots found in {RAW_DIR}", file=sys.stderr)
        sys.exit(1)
    for fname in files:
        slug = fname[:-4]
        compose_card(slug, os.path.join(RAW_DIR, fname))


if __name__ == "__main__":
    main()
