"""Streamlit app: keyword -> SEO content brief, grounded in 25 curated best-practice notes.   streamlit run app.py"""
import html

import streamlit as st

import core

PRESETS = ["(type your own)", "how to wash wool knitwear", "best linen shirts", "buy cotton kurta online", "sustainable fashion care guide", "brand login"]

st.set_page_config(page_title="SEO brief builder", page_icon="📝", layout="wide")


@st.cache_resource
def retriever():
    return core.Retriever(core.load_kb())


st.title("SEO content brief builder")
st.caption("Retrieve first, then write: BM25 and TF-IDF vector search over 25 best-practice notes, merged by reciprocal rank fusion. "
           "No live search data: there is no search volume, ranking or competitor information. Lengths and densities are rules of thumb, not search engine requirements.")

with st.sidebar:
    st.header("Retrieval settings")
    mode = st.selectbox("Retrieval mode", ["hybrid", "bm25", "vector"], help="Hybrid merges BM25 and vector rankings with reciprocal rank fusion.")
    per_section = st.slider("Notes per brief section", 1, 3, 2)
    rrf_k = st.slider("RRF constant", 10, 100, 60)
    st.header("Engine")
    st.radio("Brief writer", ["Built-in rule-based (no API key)"], index=0, help="Other writers (hosted or local language models) are not included in this version.")

preset = st.selectbox("Pick a preset topic", PRESETS)
keyword = st.text_input("Keyword or topic", value="" if preset == PRESETS[0] else preset, max_chars=120)
brand = st.text_input("Brand name (optional)", max_chars=40)
draft = st.text_area("Optional: paste a draft to check keyword density", height=140, max_chars=20000)
go = st.button("Build brief", type="primary")

if go:
    try:
        brief = core.build_brief(keyword, brand, retriever(), top_k=per_section, mode=mode, rrf_k=rrf_k)
    except ValueError as e:
        st.error(str(e))
        st.stop()
    st.session_state["brief"] = brief
    st.session_state["draft_result"] = core.keyword_density(draft, keyword) if draft.strip() else None

brief = st.session_state.get("brief")
if brief:
    c1, c2 = st.columns(2)
    with c1:
        st.subheader("Search intent")
        st.markdown(f"**{brief['intent'].capitalize()}**. {brief['intent_reason']}")
        st.markdown(f"**Suggested format:** {brief['format']}, typically {brief['word_count']}.")
        st.markdown(f"**Snippet advice:** {brief['snippet_advice']}")
        st.subheader("Meta tags")
        st.markdown(f"**Title** ({len(brief['meta_title'])} characters)")
        st.code(brief["meta_title"], language=None)
        st.markdown(f"**Description** ({len(brief['meta_description'])} characters)")
        st.code(brief["meta_description"], language=None)
        st.subheader("Checks")
        for c in brief["checks"]:
            st.markdown(f"{'✅' if c['ok'] else '⚠️'} **{c['name']}:** {c['value']} (target {c['target']})")
    with c2:
        st.subheader("Heading outline")
        lines = [f"- **H1:** {brief['outline']['h1']}"]
        for s in brief["outline"]["sections"]:
            lines.append(f"  - **H2:** {s['h2']}")
            lines += [f"    - H3: {h}" for h in s["h3"]]
        st.markdown("\n".join(lines))
        st.subheader("Related keyword ideas")
        st.caption("Suggested variations only. No search-volume data.")
        st.markdown("\n".join(f"- {r}" for r in brief["related"]))
        st.subheader("Search result preview")
        sp = brief["serp"]
        st.html(f"<div style='font-family:Arial,sans-serif;background:#202124;padding:14px;border-radius:8px;max-width:600px'>"
                f"<div style='color:#bdc1c6;font-size:13px'>{html.escape(sp['url'])}</div>"
                f"<div style='color:#8ab4f8;font-size:20px;line-height:1.3'>{html.escape(sp['title'])}</div>"
                f"<div style='color:#bdc1c6;font-size:14px'>{html.escape(sp['description'])}</div></div>")

    st.subheader("Best-practice notes that grounded this brief")
    for g in brief["grounding"]:
        with st.expander(f"{g['section']} · {g['note']['title']} ({g['note']['id']})"):
            st.write(g["note"]["text"])
            st.caption(f"BM25 rank {g['bm25_rank']} · vector rank {g['vector_rank']} · fused score {g['rrf']} · cosine {g['cosine']}")

    dr = st.session_state.get("draft_result")
    if dr:
        st.subheader("Keyword density check")
        if dr["density"] is None:
            st.info(dr["note"])
        else:
            st.markdown(f"**{dr['label'].upper()}**: {dr['occurrences']} use(s) in {dr['words']} words = {dr['density']}%")
            st.caption(dr["note"])

    md = core.brief_markdown(brief)
    st.download_button("Download brief as Markdown", md, file_name="seo-brief.md", mime="text/markdown")
    with st.expander("Copy the whole brief"):
        st.code(md, language="markdown")
