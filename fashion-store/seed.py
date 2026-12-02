"""Fictional demo catalogue: 12 products in three categories, with sizes and stock, and two style guides."""

CATEGORIES = {
    "mens": {"name": "Men's", "theme": "#1f4e79", "banner": "Kurtas, shirts and easy everyday layers.", "faq": [
        ("How do I choose my kurta size?", "Measure your chest and compare it with the size notes on the product page. If you are between sizes, choose the larger one for a relaxed fit."),
        ("Can I return a kurta?", "This demo store does not define a returns policy. A real store must state its returns and exchange rules clearly on this page."),
        ("How should I wash cotton kurtas?", "Follow the care label. As a general rule, wash cotton in cool water with similar colours and dry it in the shade.")]},
    "womens": {"name": "Women's", "theme": "#8a2f5b", "banner": "Kurtis, tops and flowing separates.", "faq": [
        ("How do I find the right size?", "Use your bust and waist measurements with the size notes on the product page, and choose the larger size for a looser fit."),
        ("What does block print mean?", "Block printing stamps colour onto fabric with carved wooden blocks, so small variations between pieces are normal."),
        ("Are the colours exactly as shown?", "Screens differ, and handmade prints vary slightly, so colours may look a little different in person.")]},
    "accessories": {"name": "Accessories", "theme": "#7a5a12", "banner": "Stoles, bags and small pieces to finish an outfit.", "faq": [
        ("What size are the bags?", "Each bag page lists its approximate dimensions, so you can check it suits what you carry."),
        ("Do accessories come in sizes?", "Most accessories are one size, and the page says so."),
        ("How should I care for a stole?", "Follow the care label, and as a general rule hand wash gently and dry flat in the shade.")]},
}
ART_STYLES = ["Block print", "Hand-painted", "Embroidered", "Plain"]
SIZES = {"mens": ["S", "M", "L", "XL"], "womens": ["S", "M", "L", "XL"], "accessories": ["One size"]}
# (slug, name, category, art_style, price, discount, trending, description, colours, stock)
PRODUCTS = [
    ("indigo-block-print-kurta", "Indigo Block Print Kurta", "mens", "Block print", 1899, 10, 9, "A cotton kurta with an indigo block print and a relaxed fit.", ("#1f3a68", "#7fa3d9"), 8),
    ("white-linen-kurta", "White Linen Kurta", "mens", "Plain", 1699, 0, 7, "A straight linen kurta in white, light for warm days.", ("#6b6f78", "#e9eaee"), 10),
    ("embroidered-festive-kurta", "Embroidered Festive Kurta", "mens", "Embroidered", 2999, 15, 8, "A festive kurta with thread embroidery at the neckline.", ("#5b1f2e", "#c98a96"), 5),
    ("hand-painted-shirt", "Hand-painted Cotton Shirt", "mens", "Hand-painted", 2199, 5, 6, "A cotton shirt with a small hand-painted motif.", ("#3a5f4f", "#a8c9b7"), 6),
    ("block-print-kurti", "Block Print Kurti", "womens", "Block print", 1499, 20, 10, "A knee-length kurti with a floral block print.", ("#a8456f", "#f0b8cf"), 9),
    ("plain-cotton-kurti", "Plain Cotton Kurti", "womens", "Plain", 999, 0, 5, "A simple everyday kurti in soft cotton.", ("#7a6f3d", "#e6dca3"), 12),
    ("embroidered-anarkali", "Embroidered Anarkali", "womens", "Embroidered", 3499, 10, 7, "A flared anarkali with embroidery on the yoke.", ("#4a2d6b", "#b9a0d9"), 4),
    ("hand-painted-tunic", "Hand-painted Tunic", "womens", "Hand-painted", 1799, 0, 4, "A loose tunic with a hand-painted border.", ("#2f6b6b", "#9fd3d0"), 7),
    ("cotton-stole", "Cotton Stole", "accessories", "Plain", 599, 0, 6, "A light cotton stole with a tasselled edge.", ("#b07a1f", "#f1d79a"), 20),
    ("block-print-stole", "Block Print Stole", "accessories", "Block print", 799, 10, 8, "A stole with a small block print in two colours.", ("#7a2e2e", "#e3a4a4"), 15),
    ("jute-tote-bag", "Jute Tote Bag", "accessories", "Plain", 899, 0, 5, "A sturdy jute tote with a cotton lining.", ("#7a6a4a", "#d9caa0"), 14),
    ("embroidered-potli", "Embroidered Potli Bag", "accessories", "Embroidered", 1299, 0, 3, "A small potli bag with thread embroidery.", ("#8a1f3a", "#e89aab"), 10),
]
POSTS = [
    ("how-to-style-a-block-print-kurta", "How to style a block print kurta", "Simple ways to wear a block print kurta for work, family occasions and weekends.", ["womens", "mens"],
     [("Can I wear a block print kurta to work?", "Yes. Choose a quieter print, pair it with plain trousers and keep accessories simple."), ("What should I pair with a bold print?", "Plain bottoms in a matching or neutral colour let the print stand out.")]),
    ("choosing-a-stole-for-every-season", "Choosing a stole for every season", "What to look for in a stole for warm and cool weather, and how to care for it.", ["accessories"],
     [("Which fabric is best for summer?", "Light cotton breathes well and is comfortable in warm weather."), ("How do I keep a stole from creasing?", "Fold it loosely and store it flat, and follow the care label when washing.")]),
]


def seed(db, now):
    for i, (slug, name, cat, style, price, disc, trend, desc, cols, qty) in enumerate(PRODUCTS, 1):
        db.execute("INSERT INTO products (slug, name, category, art_style, price, discount, trending, description, image, created_at, active) VALUES (?,?,?,?,?,?,?,?,?,?,1)",
                   (slug, name, cat, style, price, disc, trend, desc, f"placeholder:{cols[0]},{cols[1]}", f"2026-11-{10 + i:02d} 10:00"))
        for sz in SIZES[cat]:
            db.execute("INSERT INTO stock (product_id, size, qty) VALUES (?,?,?)", (i, sz, qty))
