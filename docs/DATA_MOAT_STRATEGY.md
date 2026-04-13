# Data Moat Strategy

How Neonomos builds defensible competitive advantages through proprietary legal intelligence.

---

## Core Premise

All legislation and jurisprudence are public information. Any competitor can scrape the same 481 laws and the same SJF tesis. The raw legal text is not a moat.

The moat emerges from structured intelligence that can only be generated through the combination of platform infrastructure, user behavior, and time. A real data moat has four characteristics:

1. Competitors cannot easily replicate it.
2. It improves as the platform gains users.
3. It becomes more valuable over time.
4. It is difficult to reconstruct from public sources alone.

---

## Top 5 Data Moats

### 1. Curated Article-Jurisprudence Relevance Graph

**What it is.** A validated, scored mapping between specific statutory articles and the specific tesis or jurisprudencia that interpret, limit, expand, or contradict them. The SJF does not organize tesis by the articles they apply to. Lawyers do this work manually in their heads. Neonomos builds this graph programmatically and refines it through user behavior.

**How it is generated.**
- `juris_linker.py` creates an initial graph via embedding similarity (noisy but useful).
- Users validate links by clicking through from article pages to linked jurisprudence (`juris_click` event).
- Users reveal missing edges when they search for jurisprudence from an article page and bookmark a tesis the system did not link.
- The AI explainer receives linked `jurisprudenceRubros` as context, creating a feedback loop where better links produce better explanations, which drive more usage.
- Argument sources create explicit, lawyer-chosen article-tesis connections.

**How it compounds.** Every user researching an article adds signal to that article's jurisprudence neighborhood. As the graph densifies, AI explanations improve, which drives more usage, which adds more signal. The graph also reveals temporal patterns: which tesis are cited with which articles in which practice areas, and how relevance shifts after reforms.

**Why competitors cannot replicate it.** They can run the same embedding similarity and get the same noisy initial graph. What they cannot get is years of accumulated user behavior that refined which links are actually useful to practicing litigators.

**Data tables:** `article_jurisprudence`, `article_cidh`, `argument_sources`
**Signals captured:** `juris_click`, `relation_click`, argument source additions

---

### 2. Structured Legal Argument Corpus

**What it is.** A corpus of legal arguments organized by type (claim, defense, constitutional, procedural), linked to their statutory and jurisprudential foundations, and annotated with expert edits. No public database contains this. Legal argument structure lives in individual lawyers' briefs, which are private documents.

**How it is generated.**
- `case_arguments` captures argument type, content, status progression, and linked sources.
- AI draft generation produces structured arguments grounded in case articles and linked jurisprudence.
- When lawyers edit AI drafts, the delta between draft and final version is high-value training signal.
- Status progression (draft to review to final) indicates argument maturity.

**How it compounds.** As the corpus grows, the system identifies argument patterns: which article combinations are cited together in labor defense arguments, which constitutional arguments are common in administrative sanctions. This enables progressively better AI drafts, attracting more users who contribute more arguments.

**Why competitors cannot replicate it.** Legal arguments are private work product. A competitor starting from zero has no structured argument data. They can generate AI arguments, but without the feedback loop of expert editing and accumulated validated structures, their AI drafts remain generic.

**Data tables:** `case_arguments`, `argument_sources`
**Signals captured:** `argument_create`, `argument_edit`, `argument_status_change`, `argument_ai_generate`

---

### 3. Reform Impact Intelligence

**What it is.** Understanding what a reform actually means for practitioners. Which arguments became invalid when Article X was modified? Which jurisprudence was rendered obsolete by a structural reorganization? Which practice areas were most affected?

**How it is generated.**
- Weekly scrape pipeline detects changes and creates version records with hierarchy-aware content hashes.
- Reform alerts notify users who follow affected laws.
- The system tracks which articles users visit immediately after reform notifications (signals which changes matter).
- It observes which arguments are edited or marked "review" after a reform (signals practical impact).
- AI explanations requested on newly reformed articles signal demand for interpretation.

**How it compounds.** After years of continuous tracking, Neonomos will have the most complete temporal reconstruction of Baja California and federal legislative evolution, annotated with user behavior revealing practical significance. A competitor starting today would have the current text. They would not have three years of version history with hierarchy-aware diffs linked to research patterns.

**Why competitors cannot replicate it.** Time cannot be compressed. A competitor cannot scrape the 2024 version of a law that has since been amended. The `source_documents` table with checksum-based dedup creates a verifiable provenance chain that grows more valuable with each weekly scrape cycle.

**Data tables:** `article_versions`, `source_documents`, `reform_decrees`
**Signals captured:** `article_view` (with `source: notification` metadata), argument status changes post-reform

---

### 4. Practice-Area-Specific Citation Networks

**What it is.** The combination of cross-references between articles, jurisprudence links, and concept links, segmented by practice area. Understanding that Article 123 of the Federal Labor Law is cited alongside Articles 47-50 in labor defense cases but alongside Articles 386-390 in collective bargaining disputes.

**How it is generated.**
- Regex-based cross-reference discovery creates the base citation graph.
- User follows and practice area selections segment users by specialty.
- Research patterns within expedientes reveal which articles are studied together by practitioners in specific domains.
- Argument sources reveal which articles and tesis are cited together in specific argument types.

**How it compounds.** As more lawyers in each practice area use the platform, citation networks within that domain become denser and more reliable. The system can surface "lawyers who researched this article also looked at..." recommendations segmented by practice area.

**Why competitors cannot replicate it.** A competitor can build the same cross-reference graph from the same laws. They cannot build the practice-area-segmented behavioral graph without the users.

**Data tables:** `article_relations`, `article_jurisprudence`, `user_preferences` (practice areas), `case_articles`
**Signals captured:** `article_view`, `relation_click`, `search`, argument sources

---

### 5. Lawyer Research Session Intelligence

**What it is.** An implicit model of how Mexican lawyers research legal questions. When a lawyer encounters a legal problem, which articles do they look at, in what order, and what connections do they draw between them?

**How it is generated.**
- Every session generates a research trace: search query, articles viewed, articles bookmarked, notes created, connections drawn, arguments built.
- The `sessionId` in usage events links these actions into coherent research paths.
- The expediente structure groups traces by legal problem type.

**How it compounds.** Research patterns converge as more lawyers research similar problems, revealing consensus research methodology. This enables guided research workflows for junior lawyers, gap detection (articles experienced lawyers look at but the current user has not), and research completeness scoring.

**Why competitors cannot replicate it.** This is pure behavioral data. It requires both the platform and the user base. It is the most classic form of data network effect.

**Data tables:** `usage_events`, `case_articles`, `article_notes`, `case_connections`
**Signals captured:** All events with `sessionId` correlation

---

## Features That Do NOT Create Defensibility

| Feature | Why Not a Moat |
|---------|---------------|
| **Semantic search** | Any competitor with the same texts and an embedding model can build equivalent search. The embedding cache is performance optimization, not competitive advantage. |
| **Bookmarks / article saving** | Personal organization, not network intelligence. Does not improve for other users when one user bookmarks an article. |
| **Highlights and annotations** | Individual work product. Creates personal switching costs but no network effect. |
| **Pre-generated article summaries** | Reproducible by any competitor with the same articles and an API key for under $10. |
| **Source document verification** | A trust feature, not a data asset. Official sources are public. |
| **Email alerts for reforms** | Standard monitoring pattern. Any competitor scraping the same laws on the same schedule can send equivalent alerts. |
| **Onboarding wizard** | Creates a personalization moment but no lasting defensibility. |
| **CIDH case database** | 312 publicly available cases. Only becomes a moat when linked to articles through validated relevance scores (contributes to moat #1 but not independently defensible). |

---

## Behavioral Instrumentation

The moats above all depend on behavioral data. The system captures the following event types:

### Session Tracking
Every event includes a `sessionId` (generated per browser session via `sessionStorage`) that links actions into coherent research paths. This is the foundation for research session intelligence (moat #5).

### Event Types

| Event | Metadata | Moat Contribution |
|-------|----------|-------------------|
| `article_view` | articleId, articleNum, codeId, source | #4, #5 |
| `search` | query, resultCount | #5 |
| `lookup` | query, resultCount | #5 |
| `relation_click` | fromArticleId, toArticleId, relationType | #1, #4 |
| `juris_click` | articleId, jurisprudenceId, tipo, source | #1 |
| `explanation_request` | articleId, mode | #1, #3 |
| `explanation_followup` | articleId | #1 |
| `argument_create` | caseId, argumentType | #2 |
| `argument_edit` | argumentId, hasContent | #2 |
| `argument_status_change` | argumentId, from, to | #2 |
| `argument_ai_generate` | caseId, argumentType | #2 |
| `follow_toggle` | codeId, action (follow/unfollow) | #3 |

---

## Strategic Principles

### 1. Instrument Everything, Surface Nothing Prematurely
Capture comprehensive behavioral data now. Do not build recommendation features until there are at least 6 months of dense data. Premature surfacing of thin behavioral data produces bad recommendations, which erode trust.

### 2. Close the Argument Feedback Loop
The critical extension: allow users to tag arguments with outcomes (accepted, rejected, modified by court). Over time, this creates an outcome-annotated argument corpus that enables predictive models of legal argument effectiveness.

### 3. Prioritize Depth Over Breadth in BC
Dense coverage of one jurisdiction means complete citation networks, reliable research patterns, and BC-specific legislative dynamics. Expand only after BC moats are deep enough that the platform is clearly superior for BC practitioners.

### 4. Make the Knowledge Graph Behavioral, Not Editorial
Do not fill `legal_topics`, `legal_concepts`, and `legal_guides` with AI-generated content. Derive the knowledge graph from user behavior: topics from article clusters researched together, concepts from search queries leading to the same article neighborhoods, guides from canonical research paths.

### 5. Treat Every User Correction as Gold
When a user edits an AI explanation, corrects an argument draft, adds a jurisprudence link the system missed, or draws a connection the parser did not find: capture it, evaluate whether it generalizes, and if it does, update the knowledge graph. This creates an implicit editorial layer powered by collective expertise without any explicit editorial process.
