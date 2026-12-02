"""Runs the real Streamlit script headlessly with Streamlit's AppTest."""
import os
import unittest

from streamlit.testing.v1 import AppTest

APP = os.path.join(os.path.dirname(__file__), "..", "app.py")


def fresh():
    return AppTest.from_file(APP, default_timeout=30).run()


class StreamlitApp(unittest.TestCase):
    def test_loads_without_error_and_shows_limits(self):
        at = fresh()
        self.assertFalse(at.exception)
        self.assertIn("No live search data", at.caption[0].value)

    def test_empty_keyword_shows_error(self):
        at = fresh()
        at.button[0].click().run()
        self.assertEqual(len(at.error), 1)
        self.assertIn("keyword", at.error[0].value.lower())

    def test_builds_a_brief_with_all_sections(self):
        at = fresh()
        at.text_input[0].set_value("how to wash wool knitwear")
        at.text_input[1].set_value("Thread & Tide")
        at.button[0].click().run()
        self.assertFalse(at.exception)
        heads = [s.value for s in at.subheader]
        for want in ["Search intent", "Meta tags", "Checks", "Heading outline", "Related keyword ideas", "Search result preview", "Best-practice notes that grounded this brief"]:
            self.assertIn(want, heads)
        codes = [c.value for c in at.code]
        self.assertTrue(any(c.startswith("How To Wash Wool Knitwear") for c in codes))
        self.assertGreaterEqual(len(at.expander), 8)

    def test_density_check_runs_when_a_draft_is_pasted(self):
        at = fresh()
        at.text_input[0].set_value("wool care")
        at.text_area[0].set_value(("Caring for wool care items takes patience. " * 3) + " ".join(["plain"] * 60))
        at.button[0].click().run()
        self.assertIn("Keyword density check", [s.value for s in at.subheader])

    def test_retrieval_settings_are_applied(self):
        at = fresh()
        at.text_input[0].set_value("best linen shirts")
        at.slider[0].set_value(1)
        at.button[0].click().run()
        self.assertFalse(at.exception)
        self.assertEqual(len(at.expander), 5 + 1)   # 1 note per section x 5 sections, plus "Copy the whole brief"


if __name__ == "__main__":
    unittest.main(verbosity=2)
