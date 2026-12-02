# Passage scorer: which draft passage best answers a search question

A password-protected Flask dashboard for comparing 3–10 candidate passages against one search question. Based on the Mosaic Webs "semantic IR dashboard" description.

```
pip install -r requirements.txt
DASHBOARD_PASSWORD="<12+ characters>" SECRET_KEY="<24+ random characters>" python app.py     # http://127.0.0.1:5000
python -m unittest discover -s tests -v                                                      # 16 tests
```
**The app refuses to start** without a password of at least 12 characters and a secret key of at least 24.

## What it does
- **Input:** one question, 3 to 10 passages (boxes can be added or removed), a "Load sample data" button.
- **Output:** top score %, which passage won, a comparison table (similarity %, dense rank, rerank score %, new position, ▲/▼ rank shift), a verdict (high from 80%, moderate from 50%, otherwise low), and the question words the top passage does not use, with a suggestion.
- **History:** every run is saved (SQLite). List page, a detail page per run, and an Excel download (`Runs` and `Passages` sheets).
- **Security:** every page and the API need sign-in; sessions last 8 hours; CSRF token on forms and the API; login rate limit (8 tries per 10 minutes); constant-time password check; open-redirect protection; no-store caching, `noindex`, CSP and frame protection; user text is escaped in pages and Excel (formula injection neutralised). Secrets come from environment variables and are never stored in the database.

## The engine (read this)
The built-in engine is **lexical**: it compares words and word pairs. It uses no neural embeddings and does not understand synonyms. Stage 1 gives a TF-IDF cosine similarity and the first ranking. Stage 2 gives a "rerank score" (50% coverage of the question's meaningful words, 20% matching word pairs, 20% BM25, 10% an early sentence that already covers the question), which sets the new position. The weights and the 80/50 thresholds are fixed rules of thumb, **not tuned or validated against search results**. Scores compare drafts; they do not predict whether any search engine or AI assistant will use or cite a passage.

The original description mentions an optional Cohere embeddings and rerank engine. That is **not included** here, because it needs an API key I did not have to test. To add it, implement the same `analyse(question, passages)` return shape in a new engine module.

## Tests
- `tests/test_app.py` (16 tests): engine behaviour, startup rules, login, CSRF, rate limit, protected routes, history, Excel export, escaping, no secrets in the database.
- `tests/ui/ui.test.js`: the browser script in jsdom (add/remove boxes, sample data, request, rendering, arrows, no HTML injection). Needs `npm i jsdom`; run `node tests/ui/ui.test.js <rendered-page.html> static/app.js`.

## Hosting notes
Use gunicorn: `gunicorn app:app` needs a module-level `app`; set `FLASK_APP`-style factory with `gunicorn "app:create_app()"`. Set `SESSION_COOKIE_SECURE=1` behind HTTPS. SQLite is wiped on Render's free tier on each deploy; move runs to Postgres (for example with SQLAlchemy) or a persistent disk before relying on the history.
