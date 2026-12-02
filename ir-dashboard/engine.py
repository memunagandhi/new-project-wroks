"""Built-in LOCAL engine: a two-stage ranking of candidate passages for one search question.

This is a lexical engine (words, word pairs and phrase overlap). It does NOT use neural embeddings and
it does not understand synonyms. Scores are a transparent heuristic for comparing drafts, and they do not
predict whether any search engine or AI assistant will use or cite a passage.

Stage 1 ("retrieval similarity"): TF-IDF cosine between the question and each passage (words + word pairs),
          with IDF computed over the candidate set. Gives the first ranking.
Stage 2 ("rerank score"): a second score that rewards what a good answer needs:
          0.50 coverage of the question's content words, 0.20 matching word pairs from the question,
          0.20 BM25 (normalised across the candidates), 0.10 an early sentence that already covers the question.
          Gives the new position, so you can see which passages moved up or down.
"""
import math
import re
from collections import Counter

import numpy as np

ENGINE_NAME = "local-lexical"
STOP = set("""a about above after again all also am an and any are as at be because been before being below between both but by can
could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its
just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their
them then there these they this those through to too under until up very was we were what when where which while who whom why will with
would you your""".split())
VERDICT_HIGH, VERDICT_MODERATE = 80.0, 50.0
MIN_PASSAGES, MAX_PASSAGES = 3, 10
WEIGHTS = {"coverage": 0.50, "pairs": 0.20, "bm25": 0.20, "early": 0.10}


def stem(w: str) -> str:
    """Very light suffix stripping so 'install', 'installer', 'installing' line up."""
    for suf in ("ations", "ation", "ers", "er", "ing", "ies", "ed", "es", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            return w[: -len(suf)] + ("y" if suf == "ies" else "")
    return w


def words(text: str):
    return re.findall(r"[a-z0-9]+(?:'[a-z]+)?", text.lower())


def content_terms(text: str):
    """Ordered, de-duplicated content words (original form) with their stems."""
    seen, out = set(), []
    for w in words(text):
        w = w.split("'")[0]
        if w in STOP or len(w) < 2:
            continue
        s = stem(w)
        if s not in seen:
            seen.add(s)
            out.append((w, s))
    return out


def stems(text: str):
    return [stem(w.split("'")[0]) for w in words(text) if w.split("'")[0] not in STOP and len(w) > 1]


def features(text: str):
    st = stems(text)
    return st + [f"{a}_{b}" for a, b in zip(st, st[1:])]


def tfidf_vectors(docs):
    toks = [features(d) for d in docs]
    vocab = sorted({t for ts in toks for t in ts})
    index = {t: i for i, t in enumerate(vocab)}
    n = len(docs)
    df = Counter(t for ts in toks for t in set(ts))
    idf = np.array([math.log((1 + n) / (1 + df[t])) + 1.0 for t in vocab])
    mat = np.zeros((n, len(vocab)))
    for r, ts in enumerate(toks):
        for t, c in Counter(ts).items():
            mat[r, index[t]] = (1 + math.log(c)) * idf[index[t]]
    norms = np.linalg.norm(mat, axis=1, keepdims=True)
    norms[norms == 0] = 1
    return mat / norms


def bm25(query_stems, doc_stems_list, k1=1.5, b=0.75):
    n = len(doc_stems_list)
    avgdl = sum(len(d) for d in doc_stems_list) / max(n, 1) or 1
    df = Counter(t for d in doc_stems_list for t in set(d))
    scores = []
    for d in doc_stems_list:
        tf = Counter(d)
        s = 0.0
        for q in set(query_stems):
            if tf[q] == 0:
                continue
            idf = math.log(1 + (n - df[q] + 0.5) / (df[q] + 0.5))
            s += idf * tf[q] * (k1 + 1) / (tf[q] + k1 * (1 - b + b * len(d) / avgdl))
        scores.append(s)
    return scores


def sentences(text: str):
    return [s.strip() for s in re.split(r"(?<=[.!?])\s+|\n+", text) if s.strip()]


def analyse(question: str, passages: list):
    """Return a dict: engine, top_index, top_score, verdict, rows, missing_words, suggestion."""
    question = (question or "").strip()
    passages = [(p or "").strip() for p in passages]
    q_terms = content_terms(question)
    if not question or not q_terms:
        raise ValueError("Enter a search question with at least one meaningful word.")
    if not MIN_PASSAGES <= len(passages) <= MAX_PASSAGES:
        raise ValueError(f"Provide between {MIN_PASSAGES} and {MAX_PASSAGES} passages.")
    if any(not p for p in passages):
        raise ValueError("Every passage box needs some text. Remove empty ones.")

    # stage 1
    mat = tfidf_vectors([question] + passages)
    sims = (mat[1:] @ mat[0]).tolist()
    dense_order = sorted(range(len(passages)), key=lambda i: (-sims[i], i))
    dense_rank = {i: r + 1 for r, i in enumerate(dense_order)}

    # stage 2
    q_stems = [s for _, s in q_terms]
    p_stems = [stems(p) for p in passages]
    b = bm25(q_stems, p_stems)
    bmax = max(b) or 1.0
    q_pairs = {f"{x}_{y}" for x, y in zip(q_stems, q_stems[1:])}
    scores = []
    for i, p in enumerate(passages):
        have = set(p_stems[i])
        coverage = sum(1 for s in q_stems if s in have) / len(q_stems)
        pairs_in = {f"{x}_{y}" for x, y in zip(p_stems[i], p_stems[i][1:])}
        pairs = (len(q_pairs & pairs_in) / len(q_pairs)) if q_pairs else coverage
        early = 0.0
        for s in sentences(p)[:2]:
            ss = set(stems(s))
            if q_stems and sum(1 for x in q_stems if x in ss) / len(q_stems) >= 0.5:
                early = 1.0
                break
        score = WEIGHTS["coverage"] * coverage + WEIGHTS["pairs"] * pairs + WEIGHTS["bm25"] * (b[i] / bmax) + WEIGHTS["early"] * early
        scores.append(round(100 * score, 1))
    order = sorted(range(len(passages)), key=lambda i: (-scores[i], dense_rank[i]))
    position = {i: r + 1 for r, i in enumerate(order)}

    rows = []
    for i in range(len(passages)):
        shift = dense_rank[i] - position[i]
        rows.append({
            "index": i + 1, "passage": passages[i], "similarity": round(100 * sims[i], 1), "dense_rank": dense_rank[i],
            "rerank_score": scores[i], "new_position": position[i], "shift": shift,
            "arrow": "up" if shift > 0 else "down" if shift < 0 else "same",
        })
    rows.sort(key=lambda r: r["new_position"])
    top = order[0]
    top_score = scores[top]
    verdict = "high" if top_score >= VERDICT_HIGH else "moderate" if top_score >= VERDICT_MODERATE else "low"
    have = set(p_stems[top])
    missing = [w for w, s in q_terms if s not in have]
    if missing:
        suggestion = "The top passage never uses: " + ", ".join(missing) + ". If they matter to the reader, say so in plain words near the start."
    else:
        suggestion = "The top passage uses every meaningful word from the question."
    return {"engine": ENGINE_NAME, "top_index": top + 1, "top_score": top_score, "verdict": verdict, "rows": rows,
            "missing_words": missing, "suggestion": suggestion}
