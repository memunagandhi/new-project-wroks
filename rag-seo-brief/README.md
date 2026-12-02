# Hybrid-search RAG tool: keyword to SEO content brief

A Streamlit app that turns a keyword into an SEO content brief grounded in 25 curated best-practice notes. Based on the Mosaic Webs "hybrid-search RAG tool" description.

```
pip install -r requirements.txt
streamlit run app.py
python -m unittest discover -s tests -v     # 21 tests (core logic + the real Streamlit script via AppTest)
```

## What it does
- **Input:** a keyword or topic (typed or from presets), an optional brand name, and an optional draft to check for keyword density.
- **Output:** search intent (informational, commercial, transactional or navigational, with the reason), suggested content format and typical length, snippet advice, a meta title (55 to 60 characters, keyword first), a meta description (150 to 170 characters), a heading outline with exactly one H1, related keyword ideas, a search result preview, and the notes that grounded the brief. Download as Markdown or copy it.
- **Density checker:** counts how much of a pasted draft is the keyword phrase: low under 1%, optimal 1 to 5%, stuffing risk above 5%. These are the tool's own rules of thumb.

## How retrieval works (retrieve first, then write)
For each section of the brief (intent and format, meta, headings, keyword use, extra advice for the intent) the tool searches the 25 notes with two rankers: **BM25** and a **TF-IDF vector** cosine ranking. The two rankings are merged with **reciprocal rank fusion** (so scores do not need to be comparable), and the fused shortlist is re-scored by cosine similarity. The sidebar lets you choose hybrid, BM25 only or vector only, how many notes per section, and the RRF constant. Each grounding note shows its BM25 rank, vector rank, fused score and cosine.

## Differences from the described version (be aware)
- The vector side here is a **TF-IDF** representation computed with NumPy, not neural sentence embeddings from a model such as MiniLM in ChromaDB. It matches words and word pairs, not meaning. Swapping in a neural embedding model would only mean replacing `Retriever._vec`.
- The brief is written by **rules and templates**, so no language model and no API key are needed. Hosted or local language model options (OpenAI, Groq, Ollama) are **not included**, because I could not test them.
- The knowledge base is 25 general best-practice notes written for this project (`kb.json`). Check and edit them against your own standards.

## Limits
No live search data: no search volume, rankings or competitor pages. Title, description, word-count and density figures are rules of thumb that the tool applies; they are not search engine requirements. Generated text is a starting brief for a human writer, not finished copy, and it does not predict rankings.

## Tests
`tests/test_core.py` covers the knowledge base, each retrieval mode, rank fusion order, intent rules, title and description lengths (never cut mid-word), one H1, grounding per section, the Markdown export and the density maths. `tests/test_app.py` runs the actual Streamlit script headlessly: it loads, shows an error for an empty keyword, builds a full brief, runs the density check and applies the retrieval settings.
