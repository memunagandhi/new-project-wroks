"""Hybrid retrieval (BM25 + TF-IDF vectors, merged by reciprocal rank fusion) and a rule-based SEO content brief.

No live search data is used: there is no search volume, ranking or competitor information.
All length and density figures are rules of thumb that this tool applies; they are not search engine requirements.
"""
import json
import math
import os
import re
from collections import Counter

import numpy as np

KB_PATH = os.path.join(os.path.dirname(__file__), "kb.json")
STOP = set("""a an and are as at be by can do for from how i if in into is it of on or that the their they this to was we what when where which who why will with you your""".split())
TITLE_RANGE, DESC_RANGE, DENSITY_RANGE = (55, 60), (150, 170), (1.0, 5.0)
INTENTS = ("informational", "commercial", "transactional", "navigational")


def load_kb(path=KB_PATH):
    with open(path, encoding="utf-8") as f:
        kb = json.load(f)
    ids = [n["id"] for n in kb]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate note ids in the knowledge base.")
    return kb


def stem(w):
    for suf in ("ations", "ation", "ers", "er", "ing", "ies", "ed", "es", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


def toks(text):
    return [stem(w) for w in re.findall(r"[a-z0-9]+", text.lower()) if w not in STOP and len(w) > 1]


def note_text(n):
    return f"{n['title']} {n['title']} {' '.join(n['tags'])} {n['text']}"   # title and tags weigh a little more


# ---------------------------------------------------------------- retrieval
class Retriever:
    def __init__(self, kb):
        self.kb = kb
        self.docs = [toks(note_text(n)) for n in kb]
        n = len(self.docs)
        self.avgdl = sum(len(d) for d in self.docs) / n
        self.df = Counter(t for d in self.docs for t in set(d))
        self.vocab = {t: i for i, t in enumerate(sorted(self.df))}
        self.idf = np.array([math.log((1 + n) / (1 + self.df[t])) + 1 for t in sorted(self.df)])
        self.mat = np.vstack([self._vec(d) for d in self.docs])

    def _vec(self, tokens):
        v = np.zeros(len(self.vocab))
        for t, c in Counter(tokens).items():
            if t in self.vocab:
                v[self.vocab[t]] = (1 + math.log(c)) * self.idf[self.vocab[t]]
        nrm = np.linalg.norm(v)
        return v / nrm if nrm else v

    def bm25(self, q, k1=1.5, b=0.75):
        n, out = len(self.docs), []
        for d in self.docs:
            tf, s = Counter(d), 0.0
            for t in set(q):
                if tf[t]:
                    idf = math.log(1 + (n - self.df[t] + 0.5) / (self.df[t] + 0.5))
                    s += idf * tf[t] * (k1 + 1) / (tf[t] + k1 * (1 - b + b * len(d) / self.avgdl))
            out.append(s)
        return out

    def search(self, query, top_k=5, mode="hybrid", rrf_k=60):
        """Return ranked notes with each retriever's rank, the fused score and the final cosine."""
        q = toks(query)
        if not q:
            raise ValueError("Enter a keyword with at least one meaningful word.")
        bm = self.bm25(q)
        cos = (self.mat @ self._vec(q)).tolist()
        order = lambda sc: sorted(range(len(sc)), key=lambda i: (-sc[i], i))
        bm_rank = {i: r + 1 for r, i in enumerate(order(bm))}
        cos_rank = {i: r + 1 for r, i in enumerate(order(cos))}
        fused = {i: (1 / (rrf_k + bm_rank[i]) if mode in ("hybrid", "bm25") and bm[i] > 0 else 0) +
                    (1 / (rrf_k + cos_rank[i]) if mode in ("hybrid", "vector") and cos[i] > 0 else 0) for i in range(len(self.kb))}
        cand = [i for i in order(list(fused.values())) if fused[i] > 0][: max(top_k * 2, top_k)]
        final = sorted(cand, key=lambda i: (-cos[i], -fused[i], i))[:top_k]   # re-score the fused shortlist by cosine
        return [{"note": self.kb[i], "bm25_rank": bm_rank[i], "vector_rank": cos_rank[i], "rrf": round(fused[i], 5), "cosine": round(cos[i], 3)} for i in final]


# ---------------------------------------------------------------- intent and brief
def classify_intent(keyword):
    k = keyword.lower()
    rules = [
        ("transactional", r"\b(buy|price|prices|cheap|order|shop|sale|discount|deal|near me|online store|for sale|cost)\b", "buying words"),
        ("navigational", r"\b(login|log in|sign in|official|website|contact|customer service|app download)\b", "brand or login words"),
        ("commercial", r"\b(best|top|review|reviews|vs|versus|compare|comparison|alternative|alternatives|which)\b", "comparison words"),
        ("informational", r"\b(how|what|why|when|guide|tips|ideas|meaning|examples?|tutorial|learn|difference)\b", "question or guide words"),
    ]
    for intent, pat, why in rules:
        if re.search(pat, k):
            return intent, f"Matched {why}."
    return "informational", "No buying, comparison or brand words found, so it is treated as informational."


FORMATS = {
    "informational": ("Guide or how-to article", "800 to 1,500 words", "Open with a 40 to 60 word direct answer, then steps, examples and a short FAQ."),
    "commercial": ("Comparison or buyer's guide", "1,000 to 1,800 words", "Use a comparison table and clear criteria. A list or table suits a snippet."),
    "transactional": ("Product or category page", "300 to 600 words of supporting copy plus product details", "Keep price, availability, delivery and returns visible. Add unique copy about materials, fit or use."),
    "navigational": ("Brand or contact landing page", "Short, clear page", "Make the official page and key links easy to find."),
}
MODIFIERS = {"informational": "Guide", "commercial": "Compared", "transactional": "Online", "navigational": ""}


def titlecase(s):
    return " ".join(w if w.isupper() else w.capitalize() for w in s.split())


def cut_words(s, n):
    if len(s) <= n:
        return s
    return s[:n].rsplit(" ", 1)[0].rstrip(" ,.-:;|")


EXTENSIONS = {
    "informational": ["Steps, Examples and Common Mistakes", "Steps and Examples", "Steps and Tips", "Tips and Examples", "Examples"],
    "commercial": ["Pros, Cons and Who It Suits", "Pros and Cons", "Compared Side by Side", "Compared"],
    "transactional": ["Fabric, Fit and Care Details", "Fit and Care Details", "Delivery and Returns", "Shop Online"],
    "navigational": ["Official Page and Contact", "Official Page"],
}


def meta_title(keyword, brand, intent):
    """Keyword first, then a descriptive extension, then the brand; aim for the 55-60 character range."""
    kw, b, (lo, hi) = titlecase(keyword.strip()), brand.strip(), TITLE_RANGE
    opts = []
    for ext in EXTENSIONS[intent]:
        opts.append(f"{kw}: {ext}" + (f" | {b}" if b else ""))
        opts.append(f"{kw}: {ext}")
    opts += ([f"{kw} | {b}"] if b else []) + [kw]
    in_range = [o for o in opts if lo <= len(o) <= hi]
    if in_range:
        return in_range[0]
    fits = [o for o in opts if len(o) <= hi]
    return max(fits, key=len) if fits else cut_words(kw, hi)


def meta_description(keyword, intent, brand=""):
    kw = keyword.strip().lower()
    parts = {
        "informational": [f"Learn about {kw} in plain language.", "Get a clear answer first, then the steps, examples and common mistakes to avoid.", "Read the guide and find what you need quickly."],
        "commercial": [f"Compare {kw} side by side.", "See the criteria that matter, the pros and cons of each option and who each one suits.", "Read the comparison before you decide."],
        "transactional": [f"Shop {kw} online.", "See materials, sizing and care details, with delivery and returns explained before you order.", "Browse the range today."],
        "navigational": [f"Find the official page for {kw}.", "Get to the right place quickly, with contact and sign-in links in one spot.", "Visit us now."],
    }[intent]
    desc = ""
    for p in parts:
        nxt = (desc + " " + p).strip()
        if len(nxt) > DESC_RANGE[1]:
            break
        desc = nxt
    if len(desc) < DESC_RANGE[0] and brand:
        extra = f" From {brand.strip()}."
        if len(desc + extra) <= DESC_RANGE[1]:
            desc += extra
    return desc


def outline(keyword, intent):
    kw = keyword.strip()
    T = titlecase(kw)
    if intent == "informational":
        h1 = f"{T}: a plain-language guide" if not re.match(r"(?i)(how|what|why|when)", kw) else titlecase(kw.rstrip("?")) + "?"
        h2 = [("Short answer", []), ("Step by step", ["Before you start", "The main steps", "Checking the result"]), ("Common mistakes", []), ("Examples", []), ("Frequently asked questions", [])]
    elif intent == "commercial":
        h1 = f"{T}: compared"
        h2 = [("How we compare them", ["Criteria", "What we left out"]), ("Comparison table", []), ("Pros and cons of each option", []), ("Which one suits whom", []), ("Frequently asked questions", [])]
    elif intent == "transactional":
        h1 = f"{T}"
        h2 = [("Shop the range", []), ("How to choose", ["Materials", "Fit and sizing", "Care"]), ("Delivery and returns", []), ("Related categories", []), ("Frequently asked questions", [])]
    else:
        h1 = f"{T}"
        h2 = [("Official page and links", []), ("Contact and support", [])]
    return {"h1": h1, "sections": [{"h2": a, "h3": b} for a, b in h2]}


def related_keywords(keyword, intent):
    kw = keyword.strip().lower()
    mods = {"informational": ["guide", "tips", "for beginners", "examples", "common mistakes"], "commercial": ["best", "vs", "reviews", "alternatives", "comparison"],
            "transactional": ["online", "price", "near me", "delivery", "returns"], "navigational": ["login", "contact", "official site", "support", "app"]}[intent]
    return [f"{kw} {m}" if m not in ("best",) else f"best {kw}" for m in mods]


SECTION_QUERIES = {
    "Search intent and format": lambda kw, intent: f"{intent} intent page format",
    "Meta title and description": lambda kw, intent: "title length unique meta description",
    "Headings": lambda kw, intent: "h1 heading hierarchy structure",
    "Keyword use": lambda kw, intent: "keyword density natural related terms stuffing",
    "Extra advice for this intent": lambda kw, intent: {
        "informational": "featured snippet direct answer faq questions",
        "commercial": "comparison table pros cons criteria honest",
        "transactional": "product category unique copy duplicate delivery returns",
        "navigational": "navigational brand official contact login"}[intent],
}


def ground(retriever, keyword, intent, per_section=2, mode="hybrid", rrf_k=60):
    """Retrieve the best-practice notes for each section of the brief (retrieve first, then write)."""
    seen, out = set(), []
    for section, make in SECTION_QUERIES.items():
        for h in retriever.search(make(keyword, intent), top_k=per_section, mode=mode, rrf_k=rrf_k):
            if h["note"]["id"] in seen:
                continue
            seen.add(h["note"]["id"])
            out.append({**h, "section": section})
    return out


def build_brief(keyword, brand, retriever, top_k=2, mode="hybrid", rrf_k=60):
    keyword = (keyword or "").strip()
    if not keyword:
        raise ValueError("Enter a keyword or topic.")
    intent, why = classify_intent(keyword)
    hits = ground(retriever, keyword, intent, per_section=top_k, mode=mode, rrf_k=rrf_k)
    fmt, words, snippet = FORMATS[intent]
    title, desc, ol = meta_title(keyword, brand, intent), meta_description(keyword, intent, brand), outline(keyword, intent)
    slug = "-".join(re.findall(r"[a-z0-9]+", keyword.lower()))
    brief = {"keyword": keyword, "brand": brand, "intent": intent, "intent_reason": why, "format": fmt, "word_count": words, "snippet_advice": snippet,
             "meta_title": title, "meta_description": desc, "outline": ol, "related": related_keywords(keyword, intent), "grounding": hits,
             "serp": {"title": title, "url": f"example.com › {slug}", "description": desc}}
    brief["checks"] = brief_checks(brief)
    return brief


def brief_checks(b):
    t, d = len(b["meta_title"]), len(b["meta_description"])
    h1_count = 1   # the outline always carries exactly one H1
    return [
        {"name": "Meta title length", "value": t, "ok": TITLE_RANGE[0] <= t <= TITLE_RANGE[1], "target": f"{TITLE_RANGE[0]}-{TITLE_RANGE[1]} characters"},
        {"name": "Meta description length", "value": d, "ok": DESC_RANGE[0] <= d <= DESC_RANGE[1], "target": f"{DESC_RANGE[0]}-{DESC_RANGE[1]} characters"},
        {"name": "Keyword first in the title", "value": b["meta_title"].lower().startswith(b["keyword"].lower()), "ok": b["meta_title"].lower().startswith(b["keyword"].lower()), "target": "keyword at the start"},
        {"name": "Exactly one H1", "value": h1_count, "ok": h1_count == 1, "target": "1"},
    ]


# ---------------------------------------------------------------- draft checker
def keyword_density(draft, keyword):
    words = re.findall(r"[a-z0-9']+", draft.lower())
    kw = re.findall(r"[a-z0-9']+", keyword.lower())
    if not kw:
        raise ValueError("Enter a keyword first.")
    if len(words) < 50:
        return {"words": len(words), "occurrences": 0, "density": None, "label": "too short", "note": "Paste at least 50 words to measure density."}
    occ = sum(1 for i in range(len(words) - len(kw) + 1) if words[i:i + len(kw)] == kw)
    dens = round(100 * occ * len(kw) / len(words), 2)
    lo, hi = DENSITY_RANGE
    label = "low" if dens < lo else "optimal" if dens <= hi else "stuffing risk"
    return {"words": len(words), "occurrences": occ, "density": dens, "label": label,
            "note": f"{dens}% means the phrase makes up {dens}% of the words. The tool treats {lo}–{hi}% as a comfortable range; this is a rule of thumb, not a search engine rule."}


def brief_markdown(b):
    L = [f"# SEO content brief: {b['keyword']}", "", f"- **Search intent:** {b['intent']} ({b['intent_reason']})", f"- **Suggested format:** {b['format']}, typically {b['word_count']}", f"- **Snippet advice:** {b['snippet_advice']}", "",
         "## Meta", f"- **Title ({len(b['meta_title'])} characters):** {b['meta_title']}", f"- **Description ({len(b['meta_description'])} characters):** {b['meta_description']}", "",
         "## Heading outline", f"- H1: {b['outline']['h1']}"]
    for s in b["outline"]["sections"]:
        L.append(f"  - H2: {s['h2']}")
        L += [f"    - H3: {h}" for h in s["h3"]]
    L += ["", "## Related keyword ideas (suggested variations, no search-volume data)"] + [f"- {r}" for r in b["related"]]
    L += ["", "## Best-practice notes that grounded this brief"] + [f"- **{g['section']} · {g['note']['title']}** ({g['note']['id']}): {g['note']['text']}" for g in b["grounding"]]
    L += ["", "_Rules of thumb only. No live search data was used._"]
    return "\n".join(L) + "\n"
