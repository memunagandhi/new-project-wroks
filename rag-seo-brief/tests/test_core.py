import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import core  # noqa: E402

R = core.Retriever(core.load_kb())


class KnowledgeBase(unittest.TestCase):
    def test_has_25_unique_notes_with_text(self):
        kb = core.load_kb()
        self.assertEqual(len(kb), 25)
        self.assertEqual(len({n["id"] for n in kb}), 25)
        for n in kb:
            self.assertTrue(n["title"] and n["text"] and n["tags"])

    def test_no_overclaiming_language_in_notes(self):
        for n in core.load_kb():
            # "no guarantee" is a disclaimer and is fine; a promise is not
            self.assertNotRegex(n["text"].lower(), r"(?<!no )\bguarantee[ds]?\b|\balways rank|\bwill rank|\bgoogle requires", n["id"])


class Retrieval(unittest.TestCase):
    def test_relevant_note_is_found_for_each_mode(self):
        for mode in ("hybrid", "bm25", "vector"):
            ids = [h["note"]["id"] for h in R.search("keyword stuffing density", top_k=3, mode=mode)]
            self.assertIn("N12", ids, mode)

    def test_hybrid_uses_both_rankers_and_cosine_order(self):
        hits = R.search("featured snippet answer", top_k=5)
        self.assertEqual(hits[0]["note"]["id"], "N11")
        cos = [h["cosine"] for h in hits]
        self.assertEqual(cos, sorted(cos, reverse=True))
        self.assertTrue(all(h["rrf"] > 0 for h in hits))

    def test_bm25_only_ignores_vector_signal(self):
        h = R.search("canonical", top_k=3, mode="bm25")
        self.assertTrue(all(R.bm25(core.toks("canonical"))[R.kb.index(x["note"])] > 0 for x in h))

    def test_rejects_empty_query(self):
        with self.assertRaises(ValueError): R.search("the of a")

    def test_deterministic(self):
        self.assertEqual(R.search("meta description length"), R.search("meta description length"))


class Intent(unittest.TestCase):
    def test_classification(self):
        self.assertEqual(core.classify_intent("how to wash wool")[0], "informational")
        self.assertEqual(core.classify_intent("best running shoes")[0], "commercial")
        self.assertEqual(core.classify_intent("buy cotton kurta online")[0], "transactional")
        self.assertEqual(core.classify_intent("acme login")[0], "navigational")
        self.assertEqual(core.classify_intent("wool")[0], "informational")


class Brief(unittest.TestCase):
    def test_title_in_range_with_keyword_first(self):
        for kw, brand in [("how to wash wool knitwear", "Thread & Tide"), ("best running shoes", "Stride"), ("buy linen kurta", "Loom & Lane")]:
            b = core.build_brief(kw, brand, R)
            self.assertTrue(55 <= len(b["meta_title"]) <= 60, (kw, b["meta_title"], len(b["meta_title"])))
            self.assertTrue(b["meta_title"].lower().startswith(kw.lower()))
            self.assertTrue(150 <= len(b["meta_description"]) <= 170, (kw, len(b["meta_description"])))

    def test_title_never_exceeds_60_and_never_cut_mid_word(self):
        b = core.build_brief("an extremely long keyword phrase about hand woven organic cotton saree care", "A Very Long Brand Name Ltd", R)
        self.assertLessEqual(len(b["meta_title"]), 60)
        self.assertNotRegex(b["meta_title"], r"[ ,:;|-]$")

    def test_exactly_one_h1_and_sections(self):
        for kw in ["how to wash wool", "best shoes", "buy kurta", "brand login"]:
            b = core.build_brief(kw, "", R)
            self.assertTrue(b["outline"]["h1"])
            self.assertGreaterEqual(len(b["outline"]["sections"]), 2)

    def test_grounding_covers_each_section_without_duplicates(self):
        b = core.build_brief("how to wash wool knitwear", "", R)
        ids = [g["note"]["id"] for g in b["grounding"]]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual({g["section"] for g in b["grounding"]}, set(core.SECTION_QUERIES))
        self.assertIn("N07", ids)        # informational page note

    def test_markdown_export_mentions_limits_and_notes(self):
        md = core.brief_markdown(core.build_brief("best linen shirts", "Stride", R))
        self.assertIn("No live search data", md); self.assertIn("## Heading outline", md); self.assertIn("(N08)", md)

    def test_requires_keyword(self):
        with self.assertRaises(ValueError): core.build_brief("  ", "", R)


class Density(unittest.TestCase):
    def test_labels_and_math(self):
        filler = " ".join(["word"] * 95)
        low = core.keyword_density(filler + " wool care", "wool care")          # 1 use, 2 words in 97 -> ~2.06%
        self.assertEqual(low["label"], "optimal"); self.assertAlmostEqual(low["density"], round(100 * 2 / 97, 2))
        none = core.keyword_density(" ".join(["word"] * 100), "wool care")
        self.assertEqual(none["label"], "low"); self.assertEqual(none["density"], 0.0)
        stuffed = core.keyword_density(("wool care " * 30) + " ".join(["x"] * 20), "wool care")
        self.assertEqual(stuffed["label"], "stuffing risk")

    def test_short_draft_is_not_measured(self):
        self.assertEqual(core.keyword_density("too short", "wool")["label"], "too short")


if __name__ == "__main__":
    unittest.main(verbosity=2)
