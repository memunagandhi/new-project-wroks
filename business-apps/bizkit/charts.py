"""Tiny server-side charts: line and horizontal bar, drawn as inline SVG. No JavaScript, no external libraries.

A chart spec on a dashboard looks like
  {"title": "...", "kind": "line", "sql": "SELECT x, series, value ...", "format": "money", "series_order": ["Facebook", ...]}
  {"title": "...", "kind": "bars", "sql": "SELECT label, value ...",     "format": "pct",   "none_text": "no conversions"}
Every label that comes from the database is escaped. Series are told apart by colour AND line style (solid, dashed, dotted, dash-dot),
so the chart still works for people who cannot tell the colours apart. Hovering a point shows its exact value (SVG <title>).
"""
import math
import re
from datetime import date
from html import escape

from markupsafe import Markup

DASHES = ["", "7 4", "2 4", "9 3 2 3"]
W, H, ML, MR, MT, MB = 720, 270, 62, 18, 14, 36


STEPS = (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10)
BW = 380          # bar charts are drawn narrow so their text stays readable inside small cards


def axis_top(v):
    """Top of a 4-interval axis whose tick step is a round number (1, 1.5, 2, 2.5, 3, 4, 5, 6, 8 x 10^n), at least v."""
    if v <= 0:
        return 4
    raw = v / 4
    exp = 10 ** math.floor(math.log10(raw))
    for m in STEPS:
        if m * exp >= raw - 1e-9:
            return round(m * exp * 4, 10)


def fmt_value(v, kind, currency):
    if v is None:
        return ""
    if kind == "money":
        return f"{currency}{v:,.0f}" if abs(v) >= 1000 else f"{currency}{v:,.2f}"
    if kind == "pct":
        return f"{v:.2f}%"
    return f"{v:,.0f}" if float(v).is_integer() else f"{v:,.2f}"


def short(v, kind, currency):
    """Compact axis label: 15k, 1.2L (lakh) for money; plain otherwise."""
    pre = currency if kind == "money" else ""
    suf = "%" if kind == "pct" else ""
    if kind == "money" and v >= 100000:
        return f"{pre}{v / 100000:g}L"
    if v >= 1000:
        return f"{pre}{v / 1000:g}k{suf}"
    return f"{pre}{v:g}{suf}"


def nice_day(x):
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(x)):
        return date.fromisoformat(x).strftime("%d %b")
    return str(x)


def _frame(title, desc, body, height, width=W):
    return (f'<svg class="chartsvg" viewBox="0 0 {width} {height}" role="img" aria-labelledby="t d" preserveAspectRatio="xMidYMid meet">'
            f'<title id="t">{escape(title)}</title><desc id="d">{escape(desc)}</desc>{body}</svg>')


def line_chart(spec, rows, currency):
    kind = spec.get("format")
    xs = sorted({r[0] for r in rows})
    order = spec.get("series_order") or []
    names = [s for s in order if any(r[1] == s for r in rows)] + sorted({r[1] for r in rows if r[1] not in order})
    data = {(r[0], r[1]): r[2] for r in rows}
    top = axis_top(max((r[2] for r in rows if r[2] is not None), default=0))
    px = lambda i: ML + ((W - ML - MR) / 2 if len(xs) == 1 else i * (W - ML - MR) / (len(xs) - 1))
    py = lambda v: MT + (H - MT - MB) * (1 - v / top)
    g = []
    for k in range(5):
        v = top * k / 4
        g.append(f'<line class="grid" x1="{ML}" x2="{W - MR}" y1="{py(v):.1f}" y2="{py(v):.1f}"/><text class="ax" x="{ML - 8}" y="{py(v) + 4:.1f}" text-anchor="end">{escape(short(v, kind, currency))}</text>')
    step = max(1, math.ceil(len(xs) / 6))
    for i, x in enumerate(xs):
        if i % step == 0 or i == len(xs) - 1:
            g.append(f'<text class="ax" x="{px(i):.1f}" y="{H - 12}" text-anchor="middle">{escape(nice_day(x))}</text>')
    best = (None, None, -1)
    for si, name in enumerate(names):
        cls, dash = f"c{si % 4}", DASHES[si % 4]
        seg, paths, dots = [], [], []
        for i, x in enumerate(xs):
            v = data.get((x, name))
            if v is None:
                if seg: paths.append(seg); seg = []
                continue
            seg.append((px(i), py(v)))
            tip = f"{name}, {nice_day(x)}: {fmt_value(v, kind, currency)}"
            dots.append(f'<circle class="hit" cx="{px(i):.1f}" cy="{py(v):.1f}" r="6"><title>{escape(tip)}</title></circle>')
            if v > best[2]: best = (name, x, v)
        if seg: paths.append(seg)
        for p in paths:
            if len(p) == 1:
                g.append(f'<circle class="{cls} dot" cx="{p[0][0]:.1f}" cy="{p[0][1]:.1f}" r="3.5"/>')
            else:
                g.append(f'<path class="{cls} ln" d="M' + " L".join(f"{x:.1f} {y:.1f}" for x, y in p) + f'" fill="none"' + (f' stroke-dasharray="{dash}"' if dash else "") + "/>")
        g.extend(dots)
    desc = f"{len(names)} series over {len(xs)} days. " + (f"Highest point: {best[0]}, {nice_day(best[1])}, {fmt_value(best[2], kind, currency)}." if best[0] else "")
    legend = [(n, f"c{i % 4}", DASHES[i % 4]) for i, n in enumerate(names)]
    return _frame(spec["title"], desc, "".join(g), H), legend


def bar_chart(spec, rows, currency):
    kind = spec.get("format")
    order = spec.get("series_order") or []
    rows = [(str(r[0]), r[1]) for r in rows]
    top = max((v for _, v in rows if v), default=0)
    label_w = min(120, max(60, 7.4 * max((len(n) for n, _ in rows), default=5) + 10))
    rh = 38
    height = max(60, rh * len(rows) + 16)
    g, vals = [], []
    for i, (name, v) in enumerate(rows):
        y = 8 + i * rh
        cls = f"c{order.index(name) % 4}" if name in order else "c0"
        g.append(f'<text class="ax lab" x="{label_w - 8}" y="{y + 20}" text-anchor="end">{escape(name)}</text>')
        if v is None:
            g.append(f'<text class="ax na" x="{label_w + 6}" y="{y + 20}">{escape(spec.get("none_text", "no data"))}</text>')
            vals.append(f"{name}: {spec.get('none_text', 'no data')}")
            continue
        wbar = max(2, (BW - label_w - 84) * v / top) if top else 2
        text = fmt_value(v, kind, currency)
        g.append(f'<rect class="{cls} bar" x="{label_w}" y="{y + 4}" width="{wbar:.1f}" height="24" rx="4"><title>{escape(name)}: {escape(text)}</title></rect>'
                 f'<text class="val" x="{label_w + wbar + 8:.1f}" y="{y + 21}">{escape(text)}</text>')
        vals.append(f"{name}: {text}")
    return _frame(spec["title"], "; ".join(vals), "".join(g), height, BW), []


def render(spec, rows, currency):
    """Returns {"title", "svg" (Markup), "legend" [(label, css class, dash)], "wide", "empty"}."""
    rows = [tuple(r) for r in rows]
    if not rows or (spec["kind"] == "line" and all(r[2] is None for r in rows)):
        return {"title": spec["title"], "svg": "", "legend": [], "wide": spec["kind"] == "line", "empty": True, "note": spec.get("note", "")}
    svg, legend = (line_chart if spec["kind"] == "line" else bar_chart)(spec, rows, currency)
    return {"title": spec["title"], "svg": Markup(svg), "legend": legend, "wide": spec["kind"] == "line", "empty": False, "note": spec.get("note", "")}
