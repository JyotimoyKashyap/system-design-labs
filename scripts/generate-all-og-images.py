#!/usr/bin/env python3
"""
Generate Editorial Monograph Open Graph (OG) preview images (1200x630)
for every Lab, LLD, Note, Learning entry, Section hub, and the Portfolio Home.

Mirrors the canonical tokens in `packages/ui/src/tokens.ts` and `tokens.css`:
- Warm Paper canvas (#faf9f5), Pure Sheet (#ffffff), 1px hairlines (#dcd9ce)
- 0px architectural corners and flat hairline elevation (zero drop shadows)
- Brand Spine (4-stop vertical gradient) + Editorial Ink Fade wordmark
- Serif display headings, clean sans deck copy, tracked tabular monospace metadata

Incremental by default:
- Skips existing images unless the source markdown or this generator script
  is newer than the output PNG.
- Supports `--force` to re-generate all images.
"""

import argparse
import glob
import json
import os
import re
from PIL import Image, ImageDraw, ImageFont

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_DIR = os.path.join(ROOT_DIR, "apps", "web")
PUBLIC_OG_DIR = os.path.join(WEB_DIR, "public", "og")
CONTENT_DIR = os.path.join(WEB_DIR, "src", "content")
FONTS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fonts")
SCRIPT_MTIME = os.path.getmtime(os.path.abspath(__file__))

WIDTH = 1200
HEIGHT = 630

# ============================================================================
# EDITORIAL MONOGRAPH TOKENS (mirrored from packages/ui/src/tokens.ts)
# ============================================================================
BG_CANVAS = (250, 249, 245)      # #faf9f5 Warm Paper
BG_SURFACE = (255, 255, 255)     # #ffffff Pure Sheet
BG_SURFACE_ALT = (242, 240, 232) # #f2f0e8 Tonal Surface Alt
INK_PRIMARY = (24, 24, 23)       # #181817 Ink Primary
INK_SECONDARY = (48, 47, 44)     # #302f2c Ink Secondary
INK_MUTED = (94, 93, 88)         # #5e5d58 Ink Muted
INK_SUBTLE = (122, 120, 112)     # #7a7870 Ink Subtle
BORDER_SUBTLE = (220, 217, 206)  # #dcd9ce 1px hairline border
BORDER_MUTED = (201, 197, 184)   # #c9c5b8 Muted hairline
ACCENT = (194, 89, 63)           # #c2593f Terracotta accent
ACCENT_SOFT = (243, 234, 229)    # #f3eae5 Soft clay

BRAND_SPINE_STOPS = [
    (0.00, (47, 93, 140)),   # #2F5D8C Blue
    (0.45, (46, 111, 87)),   # #2E6F57 Emerald
    (0.80, (194, 89, 63)),   # #C2593F Terracotta
    (1.00, (229, 180, 105)), # #E5B469 Warm Gold
]

BADGE_PALETTES = {
    "terracotta": {
        "bg": ACCENT_SOFT,
        "fg": ACCENT,
        "border": (224, 179, 166),
    },
    "blue": {
        "bg": (238, 242, 245),
        "fg": (47, 93, 140),
        "border": (173, 192, 212),
    },
    "emerald": {
        "bg": (237, 244, 239),
        "fg": (46, 111, 87),
        "border": (171, 197, 187),
    },
    "purple": {
        "bg": (243, 238, 246),
        "fg": (109, 89, 122),
        "border": (197, 189, 208),
    },
    "amber": {
        "bg": (247, 242, 228),
        "fg": (140, 100, 9),
        "border": (223, 208, 167),
    },
    "ink": {
        "bg": INK_PRIMARY,
        "fg": BG_CANVAS,
        "border": INK_PRIMARY,
    },
    "outline": {
        "bg": BG_CANVAS,
        "fg": INK_MUTED,
        "border": BORDER_SUBTLE,
    },
}


# ============================================================================
# TYPOGRAPHY HELPERS
# ============================================================================
def _load_first_font(candidates, size, variation_fn=None):
    for path in candidates:
        if path and os.path.exists(path):
            try:
                font = ImageFont.truetype(path, size)
                if variation_fn:
                    try:
                        variation_fn(font)
                    except Exception:
                        pass
                return font
            except Exception:
                continue
    return ImageFont.load_default()


def get_display_font(size: int, weight: int = 500) -> ImageFont.FreeTypeFont:
    candidates = [
        os.path.join(FONTS_DIR, "Newsreader-Medium.ttf"),
        os.path.join(FONTS_DIR, "Newsreader.ttf"),
        "/System/Library/Fonts/NewYork.ttf",
        "/System/Library/Fonts/Supplemental/Georgia Bold.ttf" if weight >= 600 else "/System/Library/Fonts/Supplemental/Georgia.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf",
    ]

    def apply_var(font):
        axes = font.get_variation_axes()
        if not axes:
            return
        vals = []
        for axis in axes:
            name = axis.get("name", b"").decode("utf-8", errors="ignore").lower()
            lo, hi = axis["minimum"], axis["maximum"]
            if "optical" in name or "opsz" in name:
                vals.append(max(lo, min(hi, size)))
            elif "weight" in name or "wght" in name:
                vals.append(max(lo, min(hi, weight)))
            else:
                vals.append(axis["default"])
        font.set_variation_by_axes(vals)

    return _load_first_font(candidates, size, apply_var)


def get_sans_font(size: int, weight: int = 400) -> ImageFont.FreeTypeFont:
    candidates = [
        os.path.join(FONTS_DIR, "InstrumentSans-Regular.ttf"),
        os.path.join(FONTS_DIR, "InstrumentSans.ttf"),
        "/System/Library/Fonts/SFNS.ttf",
        "/System/Library/Fonts/HelveticaNeue.ttc",
        "/System/Library/Fonts/Helvetica.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    ]

    def apply_var(font):
        axes = font.get_variation_axes()
        if not axes:
            return
        vals = []
        for axis in axes:
            name = axis.get("name", b"").decode("utf-8", errors="ignore").lower()
            lo, hi = axis["minimum"], axis["maximum"]
            if "optical" in name or "opsz" in name:
                vals.append(max(lo, min(hi, size)))
            elif "weight" in name or "wght" in name:
                vals.append(max(lo, min(hi, weight)))
            else:
                vals.append(axis["default"])
        font.set_variation_by_axes(vals)

    return _load_first_font(candidates, size, apply_var)


def get_mono_font(size: int, weight: int = 500) -> ImageFont.FreeTypeFont:
    candidates = [
        os.path.join(FONTS_DIR, "JetBrainsMono-Medium.ttf"),
        os.path.join(FONTS_DIR, "JetBrainsMono.ttf"),
        "/System/Library/Fonts/SFNSMono.ttf",
        "/System/Library/Fonts/Menlo.ttc",
        "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
    ]

    def apply_var(font):
        axes = font.get_variation_axes()
        if not axes:
            return
        vals = []
        for axis in axes:
            name = axis.get("name", b"").decode("utf-8", errors="ignore").lower()
            lo, hi = axis["minimum"], axis["maximum"]
            if "weight" in name or "wght" in name or "yaxs" in name:
                vals.append(max(lo, min(hi, weight)))
            else:
                vals.append(axis["default"])
        font.set_variation_by_axes(vals)

    return _load_first_font(candidates, size, apply_var)


def clean_text(text: str) -> str:
    """Normalize whitespace and strip non-renderable emoji glyphs."""
    if not text:
        return ""
    cleaned = re.sub(r"[\U00010000-\U0010ffff\u2600-\u27bf\ufe0f]", "", str(text))
    return re.sub(r"\s+", " ", cleaned).strip()


def measure_tracked_text(text: str, font: ImageFont.ImageFont, tracking: float) -> float:
    if not text:
        return 0.0
    width = sum(font.getlength(ch) for ch in text)
    if len(text) > 1:
        width += tracking * (len(text) - 1)
    return width


def draw_tracked_text(
    draw: ImageDraw.ImageDraw,
    xy: tuple,
    text: str,
    font: ImageFont.ImageFont,
    fill: tuple,
    tracking: float = 0.0,
):
    x, y = xy
    if tracking == 0:
        draw.text((x, y), text, font=font, fill=fill)
        return
    cursor_x = float(x)
    for ch in text:
        draw.text((cursor_x, y), ch, font=font, fill=fill)
        cursor_x += font.getlength(ch) + tracking


def wrap_text(text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words = clean_text(text).split()
    lines = []
    current = []
    for word in words:
        candidate = " ".join(current + [word])
        if font.getlength(candidate) <= max_width:
            current.append(word)
        else:
            if current:
                lines.append(" ".join(current))
                current = [word]
            else:
                lines.append(word)
                current = []
    if current:
        lines.append(" ".join(current))
    return lines


def truncate_lines(lines: list[str], max_lines: int, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    if len(lines) <= max_lines:
        return lines
    clipped = lines[:max_lines]
    last = clipped[-1].rstrip(".,;:- ")
    while last and font.getlength(last + "...") > max_width:
        parts = last.rsplit(" ", 1)
        if len(parts) == 1:
            last = last[:-1]
        else:
            last = parts[0]
    clipped[-1] = (last + "...") if last else "..."
    return clipped


# ============================================================================
# EDITORIAL GRAPHIC PRIMITIVES
# ============================================================================
def interpolate_stops(t: float, stops: list[tuple]) -> tuple:
    t = max(0.0, min(1.0, t))
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        if t <= t1:
            local = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
            return tuple(int(round(c0[k] + (c1[k] - c0[k]) * local)) for k in range(3))
    return stops[-1][1]


def draw_brand_spine(img: Image.Image, x: int, y: int, width: int, height: int):
    spine = Image.new("RGB", (width, height))
    px = spine.load()
    for row in range(height):
        t = row / max(1, height - 1)
        color = interpolate_stops(t, BRAND_SPINE_STOPS)
        for col in range(width):
            px[col, row] = color
    img.paste(spine, (x, y))


def draw_brand_wordmark(img: Image.Image, x: int, y: int, text: str, font: ImageFont.ImageFont):
    """Render Editorial Ink Fade gradient wordmark (muted -> ink -> terracotta)."""
    tmp_draw = ImageDraw.Draw(img)
    bbox = tmp_draw.textbbox((0, 0), text, font=font)
    tw = max(1, int(bbox[2] - bbox[0]) + 6)
    th = max(1, int(bbox[3] - bbox[1]) + 8)

    mask = Image.new("L", (tw, th), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.text((-bbox[0], -bbox[1]), text, font=font, fill=255)

    grad = Image.new("RGB", (tw, th))
    gpx = grad.load()
    fade_stops = [
        (0.00, INK_MUTED),
        (0.48, INK_PRIMARY),
        (1.00, ACCENT),
    ]
    for col in range(tw):
        c = interpolate_stops(col / max(1, tw - 1), fade_stops)
        for row in range(th):
            gpx[col, row] = c

    img.paste(grad, (x, y), mask)
    return th


def draw_pill(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    font: ImageFont.ImageFont,
    palette_key: str = "outline",
    tracking: float = 1.1,
    px: int = 12,
    py: int = 7,
    dot_color: tuple = None,
) -> tuple[int, int]:
    """Draw a 0px-radius 1px-hairline Editorial Monograph badge or tag."""
    pal = BADGE_PALETTES.get(palette_key, BADGE_PALETTES["outline"])
    label = clean_text(text)
    tw = measure_tracked_text(label, font, tracking)
    ref_sample = "HG" if label.isupper() else "Hg"
    ref_box = draw.textbbox((0, 0), ref_sample, font=font)
    vis_h = ref_box[3] - ref_box[1]

    dot_w = 12 if dot_color else 0
    bw = int(round(tw + px * 2 + dot_w))
    bh = int(round(vis_h + py * 2))

    draw.rectangle([x, y, x + bw, y + bh], fill=pal["bg"], outline=pal["border"], width=1)

    text_x = x + px
    if dot_color:
        dot_size = 6
        dot_y = y + (bh - dot_size) // 2
        draw.rectangle([text_x, dot_y, text_x + dot_size, dot_y + dot_size], fill=dot_color)
        text_x += dot_w

    text_y = y + py - ref_box[1]
    draw_tracked_text(draw, (text_x, text_y), label, font, pal["fg"], tracking=tracking)
    return bw, bh


# ============================================================================
# FRONTMATTER PARSER
# ============================================================================
def parse_frontmatter(text: str) -> dict:
    data = {}
    lines = text.strip().split("\n")
    current_key = None
    for line in lines:
        line_clean = line.strip()
        if not line_clean or line_clean.startswith("#"):
            continue
        if ":" in line_clean and not line_clean.startswith("-"):
            parts = line_clean.split(":", 1)
            k = parts[0].strip()
            v = parts[1].strip()
            if v.startswith("[") and v.endswith("]"):
                try:
                    items = json.loads(v)
                except Exception:
                    items = [x.strip().strip("'\"") for x in v[1:-1].split(",") if x.strip()]
                data[k] = items
                current_key = None
            elif (v.startswith('"') and v.endswith('"')) or (v.startswith("'") and v.endswith("'")):
                data[k] = v[1:-1]
                current_key = None
            elif v.lower() == "true":
                data[k] = True
                current_key = None
            elif v.lower() == "false":
                data[k] = False
                current_key = None
            elif v:
                data[k] = v
                current_key = None
            else:
                data[k] = []
                current_key = k
        elif line_clean.startswith("-") and current_key:
            item = line_clean[1:].strip().strip("'\"")
            if isinstance(data.get(current_key), list):
                data[current_key].append(item)
    return data


# ============================================================================
# CARD RENDERER (1200x630 EDITORIAL MONOGRAPH)
# ============================================================================
def render_card(
    category_badge: str,
    badge_palette: str,
    sub_badge: str,
    eyebrow: str,
    title: str,
    description: str,
    tags: list,
    url_path: str,
    out_path: str,
    footer_right: str = "Edition V · Editorial Monograph",
    sub_badge_palette: str = "outline",
    sub_badge_dot: tuple = None,
):
    img = Image.new("RGB", (WIDTH, HEIGHT), BG_CANVAS)
    draw = ImageDraw.Draw(img)

    # 1. Pure Sheet inner card framed by 1px subtle hairline (0px radius, 0px shadow)
    SHEET_X0, SHEET_Y0 = 28, 24
    SHEET_X1, SHEET_Y1 = WIDTH - 28, HEIGHT - 24
    draw.rectangle([SHEET_X0, SHEET_Y0, SHEET_X1, SHEET_Y1], fill=BG_SURFACE, outline=BORDER_SUBTLE, width=1)

    PAD_X = 44
    INNER_X0 = SHEET_X0 + PAD_X
    INNER_X1 = SHEET_X1 - PAD_X
    CONTENT_W = INNER_X1 - INNER_X0

    # 2. Top Header: BrandMark (Vertical Spine + Editorial Ink Fade Wordmark)
    BRAND_Y = SHEET_Y0 + 30
    draw_brand_spine(img, INNER_X0, BRAND_Y, width=10, height=44)

    font_wordmark = get_display_font(22, weight=500)
    font_brand_sub = get_mono_font(10, weight=500)
    draw_brand_wordmark(img, INNER_X0 + 24, BRAND_Y + 2, "JYOTIMOY KASHYAP", font_wordmark)
    draw_tracked_text(
        draw,
        (INNER_X0 + 24, BRAND_Y + 30),
        "SYSTEMS & ARCHITECTURE",
        font_brand_sub,
        INK_MUTED,
        tracking=1.5,
    )

    # Top-right category & metadata badges
    font_badge = get_mono_font(11, weight=500)
    curr_x = INNER_X1
    badge_y = BRAND_Y + 8

    if sub_badge:
        clean_sub = clean_text(sub_badge).upper()
        sub_tw = measure_tracked_text(clean_sub, font_badge, 1.1)
        dot_extra = 12 if sub_badge_dot else 0
        bw_sub = int(round(sub_tw + 24 + dot_extra))
        curr_x -= bw_sub
        draw_pill(
            draw,
            curr_x,
            badge_y,
            clean_sub,
            font_badge,
            palette_key=sub_badge_palette,
            tracking=1.1,
            px=12,
            py=6,
            dot_color=sub_badge_dot,
        )
        curr_x -= 10

    if category_badge:
        clean_cat = clean_text(category_badge).upper()
        cat_tw = measure_tracked_text(clean_cat, font_badge, 1.1)
        bw_cat = int(round(cat_tw + 24))
        curr_x -= bw_cat
        draw_pill(
            draw,
            curr_x,
            badge_y,
            clean_cat,
            font_badge,
            palette_key=badge_palette,
            tracking=1.1,
            px=12,
            py=6,
        )

    # Header 1px hairline rule
    HEADER_RULE_Y = SHEET_Y0 + 98
    draw.line([(INNER_X0, HEADER_RULE_Y), (INNER_X1, HEADER_RULE_Y)], fill=BORDER_SUBTLE, width=1)

    # 3. Editorial Body: Eyebrow + Display Title + Sans Deck
    EYEBROW_Y = HEADER_RULE_Y + 30
    font_eyebrow = get_mono_font(12, weight=500)
    draw_tracked_text(
        draw,
        (INNER_X0, EYEBROW_Y),
        clean_text(eyebrow).upper(),
        font_eyebrow,
        ACCENT,
        tracking=1.8,
    )

    # Dynamic serif title sizing so short and long titles sit harmoniously
    TITLE_Y = EYEBROW_Y + 30
    FOOTER_RULE_Y = SHEET_Y1 - 66
    TAGS_Y = FOOTER_RULE_Y - 52
    MAX_DESC_BOTTOM = TAGS_Y - 22

    clean_title = clean_text(title)
    chosen_title_font = None
    chosen_title_lines = []
    chosen_line_h = 0

    for candidate_size, line_gap, max_lines in [(52, 10, 2), (46, 9, 2), (40, 8, 3), (36, 8, 3)]:
        f_title = get_display_font(candidate_size, weight=500)
        lines = wrap_text(clean_title, f_title, CONTENT_W)
        if len(lines) <= max_lines:
            chosen_title_font = f_title
            chosen_title_lines = lines
            chosen_line_h = candidate_size + line_gap
            break

    if chosen_title_font is None:
        chosen_title_font = get_display_font(36, weight=500)
        chosen_line_h = 44
        chosen_title_lines = truncate_lines(wrap_text(clean_title, chosen_title_font, CONTENT_W), 3, chosen_title_font, CONTENT_W)

    curr_y = TITLE_Y
    for line in chosen_title_lines:
        draw.text((INNER_X0, curr_y), line, font=chosen_title_font, fill=INK_PRIMARY)
        curr_y += chosen_line_h

    # Description (Deck / Subheading)
    font_desc = get_sans_font(21, weight=400)
    desc_y = curr_y + 14
    desc_line_h = 31
    desc_max_w = min(CONTENT_W, 960)
    avail_h = max(desc_line_h, MAX_DESC_BOTTOM - desc_y)
    max_desc_lines = max(1, min(3, avail_h // desc_line_h))
    desc_lines = truncate_lines(wrap_text(description, font_desc, desc_max_w), max_desc_lines, font_desc, desc_max_w)

    for line in desc_lines:
        draw.text((INNER_X0, desc_y), line, font=font_desc, fill=INK_MUTED)
        desc_y += desc_line_h

    # 4. Tag Strip (0px radius, 1px hairline border, Surface Alt)
    font_tag = get_mono_font(12, weight=400)
    tag_x = INNER_X0
    clean_tags = [clean_text(t) for t in tags if clean_text(t)]
    for tag_text in clean_tags[:5]:
        tw = measure_tracked_text(tag_text, font_tag, 0.3)
        bw = int(round(tw + 20))
        if tag_x + bw > INNER_X1:
            break
        draw_pill(
            draw,
            tag_x,
            TAGS_Y,
            tag_text,
            font_tag,
            palette_key="outline",
            tracking=0.3,
            px=10,
            py=6,
        )
        tag_x += bw + 8

    # 5. Footer Bar
    draw.line([(INNER_X0, FOOTER_RULE_Y), (INNER_X1, FOOTER_RULE_Y)], fill=BORDER_SUBTLE, width=1)

    font_footer = get_mono_font(13, weight=500)
    font_footer_sub = get_mono_font(12, weight=400)
    FOOTER_TEXT_Y = FOOTER_RULE_Y + 23
    full_url = f"jyotimoykashyap.me/{url_path}".rstrip("/")
    draw_tracked_text(draw, (INNER_X0, FOOTER_TEXT_Y), full_url, font_footer, INK_PRIMARY, tracking=0.2)

    right_clean = clean_text(footer_right)
    rt_w = measure_tracked_text(right_clean, font_footer_sub, 0.2)
    draw_tracked_text(
        draw,
        (int(round(INNER_X1 - rt_w)), FOOTER_TEXT_Y + 1),
        right_clean,
        font_footer_sub,
        INK_SUBTLE,
        tracking=0.2,
    )

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img.save(out_path, format="PNG", optimize=True)


# ============================================================================
# INCREMENTAL CHECK & COLLECTION PROCESSING
# ============================================================================
def should_generate(source_file: str, out_path: str, force: bool) -> bool:
    if force or not os.path.exists(out_path):
        return True
    out_mtime = os.path.getmtime(out_path)
    if SCRIPT_MTIME > out_mtime:
        return True
    if source_file and os.path.exists(source_file):
        return os.path.getmtime(source_file) > out_mtime
    return False


def learning_badge_palette(category: str) -> str:
    return {
        "Visual": "terracotta",
        "Concept": "emerald",
        "Algorithm": "purple",
        "Clipping": "amber",
        "System": "blue",
    }.get(category, "purple")


def process_content_files(force: bool = False):
    generated_count = 0
    skipped_count = 0

    # 1. LLD Collection
    lld_files = sorted(glob.glob(os.path.join(CONTENT_DIR, "lld", "*.md")))
    for f in lld_files:
        slug = os.path.splitext(os.path.basename(f))[0]
        out_path = os.path.join(PUBLIC_OG_DIR, "lld", f"{slug}.png")

        if not should_generate(f, out_path, force):
            skipped_count += 1
            continue

        with open(f, "r", encoding="utf-8") as fp:
            content = fp.read()
        m = re.search(r"^---\s*\n(.*?)\n---", content, re.DOTALL)
        if not m:
            continue
        fm = parse_frontmatter(m.group(1))
        title = fm.get("title", slug.replace("-", " ").title())
        desc = fm.get("description", "Object-oriented Low-Level Design and concurrency patterns.")
        tags = fm.get("designPatterns") or fm.get("tags") or ["Object-Oriented Design", "Concurrency"]
        language = fm.get("language", "Java / TypeScript")
        difficulty = fm.get("difficulty", "Medium")

        render_card(
            category_badge="LOW-LEVEL DESIGN",
            badge_palette="terracotta",
            sub_badge=f"{language} · {difficulty}",
            eyebrow=f"OBJECT-ORIENTED CASE STUDY · {fm.get('publishedAt', 'SPECIFICATION')}",
            title=title,
            description=desc,
            tags=tags,
            url_path=f"lld/{slug}",
            out_path=out_path,
        )
        print(f"  + Generated: lld/{slug}.png")
        generated_count += 1

    # 2. Labs Collection
    lab_files = sorted(glob.glob(os.path.join(CONTENT_DIR, "labs", "*.md")))
    for f in lab_files:
        slug = os.path.splitext(os.path.basename(f))[0]
        out_path = os.path.join(PUBLIC_OG_DIR, "labs", f"{slug}.png")

        if not should_generate(f, out_path, force):
            skipped_count += 1
            continue

        with open(f, "r", encoding="utf-8") as fp:
            content = fp.read()
        m = re.search(r"^---\s*\n(.*?)\n---", content, re.DOTALL)
        if not m:
            continue
        fm = parse_frontmatter(m.group(1))
        title = fm.get("title", slug.replace("-", " ").title())
        desc = fm.get("description", "Interactive visual simulation of distributed systems protocols.")
        tag = fm.get("tag", "Simulation")
        category = fm.get("category", "Distributed Systems")

        render_card(
            category_badge="INTERACTIVE LAB",
            badge_palette="terracotta",
            sub_badge="LIVE SIMULATION",
            sub_badge_palette="emerald",
            sub_badge_dot=(46, 111, 87),
            eyebrow=f"INTERACTIVE PLAYGROUND · {category}",
            title=title,
            description=desc,
            tags=[tag, "Distributed Systems", "In-Browser Simulation"],
            url_path=f"labs/{slug}",
            out_path=out_path,
        )
        print(f"  + Generated: labs/{slug}.png")
        generated_count += 1

    # 3. Notes Collection
    note_files = sorted(glob.glob(os.path.join(CONTENT_DIR, "notes", "*.md")))
    for f in note_files:
        slug = os.path.splitext(os.path.basename(f))[0]
        out_path = os.path.join(PUBLIC_OG_DIR, "notes", f"{slug}.png")

        if not should_generate(f, out_path, force):
            skipped_count += 1
            continue

        with open(f, "r", encoding="utf-8") as fp:
            content = fp.read()
        m = re.search(r"^---\s*\n(.*?)\n---", content, re.DOTALL)
        if not m:
            continue
        fm = parse_frontmatter(m.group(1))
        title = fm.get("title", slug.replace("-", " ").title())
        desc = fm.get("description", "Deep dive engineering note on architecture and systems thinking.")
        raw_tags = fm.get("tags") or ["Distributed Systems", "Architecture"]
        tags = [f"#{t.lstrip('#')}" for t in raw_tags]
        read_min = fm.get("readTimeMinutes")
        sub = f"{read_min} MIN READ" if read_min else fm.get("category", "SYSTEMS")

        render_card(
            category_badge="ENGINEERING NOTE",
            badge_palette="blue",
            sub_badge=sub,
            eyebrow=f"SYSTEM DESIGN NOTES · {fm.get('publishedAt', 'MONOGRAPH')}",
            title=title,
            description=desc,
            tags=tags,
            url_path=f"notes/{slug}",
            out_path=out_path,
        )
        print(f"  + Generated: notes/{slug}.png")
        generated_count += 1

    # 4. Learning Collection (.md and .mdx)
    learning_files = sorted(
        glob.glob(os.path.join(CONTENT_DIR, "learning", "*.md"))
        + glob.glob(os.path.join(CONTENT_DIR, "learning", "*.mdx"))
    )
    for f in learning_files:
        slug = os.path.splitext(os.path.basename(f))[0]
        out_path = os.path.join(PUBLIC_OG_DIR, "learning", f"{slug}.png")

        if not should_generate(f, out_path, force):
            skipped_count += 1
            continue

        with open(f, "r", encoding="utf-8") as fp:
            content = fp.read()
        m = re.search(r"^---\s*\n(.*?)\n---", content, re.DOTALL)
        if not m:
            continue
        fm = parse_frontmatter(m.group(1))
        title = fm.get("title", slug.replace("-", " ").title())
        desc = fm.get("description", "Curated mental models, algorithms, and engineering clippings.")
        cat = str(fm.get("category", "Concept"))
        raw_tags = fm.get("tags") or [cat]
        tags = [f"#{t.lstrip('#')}" for t in raw_tags]
        read_min = fm.get("readTimeMinutes")
        author = fm.get("author")
        sub = f"{read_min} MIN READ" if read_min else fm.get("publishedAt", "")
        eyebrow = f"LEARNING VAULT · {cat.upper()}" + (f" · {author.upper()}" if author else "")

        render_card(
            category_badge=cat.upper(),
            badge_palette=learning_badge_palette(cat),
            sub_badge=sub,
            eyebrow=eyebrow,
            title=title,
            description=desc,
            tags=tags,
            url_path=f"learning/{slug}",
            out_path=out_path,
        )
        print(f"  + Generated: learning/{slug}.png")
        generated_count += 1

    # 5. Section Hub Banners
    sections = [
        (
            "lld",
            "LOW-LEVEL DESIGN",
            "terracotta",
            f"{len(lld_files)} DESIGNS",
            "OBJECT-ORIENTED CASE STUDIES",
            "Low-Level Design (LLD)",
            "Clean interfaces, extensible domain models, and high-concurrency patterns modeled from first principles in Java and TypeScript.",
            ["Design Patterns", "Concurrency", "Caches", "Reservation Engines"],
        ),
        (
            "labs",
            "INTERACTIVE LABS",
            "terracotta",
            f"{len(lab_files)} SIMULATIONS",
            "INTERACTIVE PLAYGROUND",
            "Interactive Distributed Labs",
            "Explore complex distributed algorithms through interactive simulations: Raft consensus, consistent hashing, append-only logs, and bloom filters.",
            ["Raft Consensus", "Consistent Hashing", "Apache Kafka", "RabbitMQ"],
        ),
        (
            "notes",
            "ENGINEERING NOTES",
            "blue",
            f"{len(note_files)} {'NOTE' if len(note_files) == 1 else 'NOTES'}",
            "SYSTEMS ARCHITECTURE",
            "System Design Notes",
            "Technical notes, architectural explorations, and deep dives into high-scale systems trade-offs and backend design.",
            ["Scalability", "Databases", "Distributed Systems"],
        ),
        (
            "learning",
            "LEARNING VAULT",
            "purple",
            f"{len(learning_files)} ITEMS",
            "KNOWLEDGE & CLIPPINGS",
            "Learning Hub & Vault",
            "Core engineering concepts, algorithmic problem-solving patterns, and curated industry clippings synchronized from technical reading.",
            ["Concepts", "Algorithms", "System Designs", "Clippings"],
        ),
        (
            "radar",
            "ENGINEERING RADAR",
            "terracotta",
            "DAILY BROADSHEET",
            "THE SYSTEMS DISPATCH",
            "The Systems Dispatch",
            "Daily engineering broadsheet curating high-signal postmortems, distributed systems papers, and architecture write-ups from HN and engineering blogs.",
            ["Hacker News", "Postmortems", "Databases", "Architecture"],
        ),
        (
            "evolution",
            "COLOPHON",
            "terracotta",
            "EDITIONS I → V",
            "ARCHITECTURAL & VISUAL HISTORY",
            "How This Website Evolved",
            "Five architectural and visual eras that shaped System Design Labs—from a standalone PostgreSQL sandbox to today's Editorial Monograph.",
            ["Era I: Single Lab", "Era III: Brutalist", "Era V: Editorial Monograph"],
        ),
        (
            "design",
            "DESIGN SYSTEM",
            "ink",
            "SINGLE SOURCE OF TRUTH",
            "LIVING STYLE GUIDE · @REPO/UI",
            "Editorial Monograph Standards",
            "Universal Warm Paper and Warm Graphite tokens, 0px architectural corners, Ink Primary controls, and centralized typography roles.",
            ["Warm Paper #FAF9F5", "Warm Graphite #232321", "0px Geometry"],
        ),
    ]

    for sec_slug, badge_text, palette, sub_badge, eyebrow, title, desc, tags in sections:
        out_path = os.path.join(PUBLIC_OG_DIR, "sections", f"{sec_slug}.png")
        if not should_generate(None, out_path, force):
            skipped_count += 1
            continue

        render_card(
            category_badge=badge_text,
            badge_palette=palette,
            sub_badge=sub_badge,
            eyebrow=eyebrow,
            title=title,
            description=desc,
            tags=tags,
            url_path=sec_slug,
            out_path=out_path,
        )
        print(f"  + Generated: sections/{sec_slug}.png")
        generated_count += 1

    # 6. Master Home Banner
    root_og_path = os.path.join(WEB_DIR, "public", "og-image.png")
    if should_generate(None, root_og_path, force):
        render_card(
            category_badge="PORTFOLIO",
            badge_palette="terracotta",
            sub_badge="EDITION V · MONOGRAPH",
            eyebrow="ENGINEERING & ARCHITECTURE MONOGRAPH",
            title="Distributed Systems, Architecture & LLD",
            description="Interactive mental models, low-level design patterns, and high-performance backend architecture built from first principles.",
            tags=["Raft Consensus", "Consistent Hashing", "Bloom Filters", "Kafka & RabbitMQ", "Lock Striping"],
            url_path="",
            out_path=root_og_path,
            footer_right="github.com/JyotimoyKashyap · x.com/jyotimoykashyap",
        )
        print("  + Generated: public/og-image.png")
        generated_count += 1
    else:
        skipped_count += 1

    if generated_count > 0:
        print(f"Generated {generated_count} new/updated image(s). (Skipped {skipped_count} up-to-date image(s))")
    else:
        print(f"All {skipped_count} Open Graph images are already up-to-date.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Generate Editorial Monograph Open Graph preview images.")
    parser.add_argument("--force", action="store_true", help="Force regenerate all images even if they already exist.")
    args = parser.parse_args()
    process_content_files(force=args.force)
