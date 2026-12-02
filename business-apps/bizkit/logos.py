"""Vector logos for the apps: one hand-drawn glyph per business, drawn on a rounded gradient badge. Pure SVG, no images, no scripts.

Glyphs use a 24 x 24 grid, outline style (round caps and joins), so they stay crisp at any size and take their colour from the theme.
Inside an app the badge uses the theme's CSS variables (class based, so it works under a strict content security policy).
`badge_standalone` bakes real colours in, for the favicon (/logo.svg) and the marketplace page.
"""
from markupsafe import Markup

GLYPHS = {
    # Nail polish bottle with a sparkle
    "nails": '<path d="M8.5 11h7a1.5 1.5 0 0 1 1.5 1.5v6a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 7 18.5v-6A1.5 1.5 0 0 1 8.5 11z"/><path d="M10 11V8.5h4V11"/><path d="M9.5 8.5v-5h5v5"/><path class="fill" d="M12 14.2l.8 1.8 1.8.8-1.8.8-.8 1.8-.8-1.8-1.8-.8 1.8-.8z"/>',
    # Dumbbell
    "gym": '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9v6M20.5 9v6M6.5 12h11"/>',
    # Delivery truck
    "logistics": '<path d="M2.5 6.5h10.5v9.5H2.5z"/><path d="M13 9.5h4.2l2.8 3v3.5H13z"/><circle cx="7" cy="17.8" r="1.9"/><circle cx="16.5" cy="17.8" r="1.9"/>',
    # Graduation cap
    "school": '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5v4.5c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/><path d="M22 9v6"/>',
    # Cloud with an upward arrow
    "saas": '<path d="M6.5 18.5h11a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.5 9.6a4.5 4.5 0 0 0 0 8.9z"/><path d="M12 16v-5M9.8 13l2.2-2.2 2.2 2.2"/>',
    # Lotus (yoga / fitness studio)
    "studio": '<path d="M12 4c2.5 2.5 3.5 5.5 0 11-3.5-5.5-2.5-8.5 0-11z"/><path d="M3.5 10c3.6.2 6.2 2.6 6.9 6.2-3.6-.2-6.3-2.4-6.9-6.2z"/><path d="M20.5 10c-3.6.2-6.2 2.6-6.9 6.2 3.6-.2 6.3-2.4 6.9-6.2z"/><path d="M7 19.5c3 1.2 7 1.2 10 0"/>',
    # House (property leads)
    "leads": '<path d="M3.5 11L12 4l8.5 7"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/>',
    # Megaphone (ads)
    "ads": '<path d="M4 9.5v5h3l8 4.5V5L7 9.5z"/><path d="M18 9a4 4 0 0 1 0 6"/><path d="M7 14.5l1 4.5h2.5l-1-3.8"/>',
}
# light-mode colours: gradient start, gradient end (white glyph is checked against both ends in tests/test_themes.py)
COLOURS = {
    "nails": ("#b0155f", "#7e22a8"), "gym": ("#c2410c", "#b4231a"), "logistics": ("#0b5cad", "#0e7490"), "school": ("#1d6b46", "#0f766e"),
    "saas": ("#6d3fd6", "#3b5bdb"), "studio": ("#c8323f", "#b3236b"), "leads": ("#1e3a8a", "#3730a3"), "ads": ("#0f766e", "#047857"),
}


def _glyph(slug):
    return GLYPHS.get(slug, '<circle cx="12" cy="12" r="7"/>')


def badge(slug, size=32):
    """Badge for use inside a page that has the theme variables (--accent, --accent2, --on). Styling comes from classes in style.css."""
    gid = f"lg-{slug}"
    return Markup(f'<svg class="logo" width="{size}" height="{size}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop class="g1" offset="0"/><stop class="g2" offset="1"/></linearGradient></defs>'
                  f'<rect width="48" height="48" rx="13" fill="url(#{gid})"/><g class="glyph" transform="translate(9 9) scale(1.25)">{_glyph(slug)}</g></svg>')


def badge_standalone(slug, size=48, fg="#ffffff", ids=True):
    c1, c2 = COLOURS.get(slug, ("#334155", "#475569"))
    gid = f"sg-{slug}"
    return Markup(f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient></defs>'
                  f'<rect width="48" height="48" rx="13" fill="url(#{gid})"/><g transform="translate(9 9) scale(1.25)" fill="none" stroke="{fg}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">{_glyph(slug).replace("class=" + chr(34) + "fill" + chr(34), "fill=" + chr(34) + fg + chr(34) + " stroke=" + chr(34) + "none" + chr(34))}</g></svg>')


def marketplace_mark(size=44):
    """The marketplace's own mark: four rounded tiles in different app colours."""
    cs = [COLOURS["nails"][0], COLOURS["logistics"][0], COLOURS["school"][0], COLOURS["gym"][0]]
    tiles = "".join(f'<rect x="{x}" y="{y}" width="20" height="20" rx="6" fill="{c}"/>' for (x, y), c in zip(((2, 2), (26, 2), (2, 26), (26, 26)), cs))
    return Markup(f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 48 48" aria-hidden="true" focusable="false">{tiles}</svg>')
