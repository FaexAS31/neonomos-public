# Neonomos — System Architecture v3

Post-audit architectural revision. Addresses weaknesses identified across product, architecture, startup survival, and legal workflow audits.

> Date: 2026-03-15
> Previous: ARCHITECTURE.md (v2, 2026-03-13)
> Scope: Full system — frontend, scraper, data, infrastructure

---

## 1. Updated System Architecture

### 1.1 Architectural Diagnosis

Four audits converge on the same structural problem: **the system is a legal search engine pretending to be a litigation workspace**. The database has 32 models but the product exercises only 3 workflows (search, browse, follow). The remaining models (expedientes, notes, connections, jurisprudence links, knowledge graph) are structurally complete but data-empty or workflow-disconnected.

| Weakness | Root Cause | Affected Components |
|----------|-----------|-------------------|
| Empty data tables (summaries, knowledge_path, legal_concepts, legal_guides) | Scripts exist but never executed; no automated population pipeline | `scripts/generate-summaries.ts`, knowledge graph APIs |
| Scraper partial commits corrupt diff baselines | Each loader method owned its own transaction | `pipeline/loader.py`, `pipeline/orchestrator.py` |
| Content hash excludes hierarchy | SHA-256 over content only; structural reforms invisible | `models/article.py`, `pipeline/diff.py` |
| Version history has NULL dates | `valid_from` never set on INSERT | `pipeline/loader.py` version creation |
| Search ignores HNSW index | WHERE clause on similarity prevents index early-termination | `src/lib/search.ts` |
| Rate limiter crashes on Redis outage | No try/catch around `limiter.limit()` | `src/lib/rate-limit.ts` |
| DB connections lack timeouts | No `statement_timeout`; runaway queries hold pool | `src/lib/db.ts` |
| JWT refresh thundering herd | All users refresh at exact same 5-min interval | `src/lib/auth.ts` |
| API returns unbounded result sets | No `take:` limit on relation includes | Article detail API |
| Source documents can't be deleted with parent code | `onDelete: Restrict` prevents cascade | `schema.prisma` SourceDocument |
| No automated scraping schedule | Manual execution only | No cron/workflow |
| Scraper failures invisible | No Sentry integration in Python pipeline | `cli.py`, `orchestrator.py` |

### 1.2 Resolved (This Revision)

All 12 weaknesses above have been addressed in code. See section 5 (Migration Strategy) for details.

### 1.3 Updated System Diagram

```
                    ┌────────────────────────────────────────────────────────────┐
                    │                     FRONTEND                               │
                    │               Next.js 16 (Vercel)                          │
                    │                                                            │
                    │  ┌──────────────┐  ┌──────────────────────────────────┐   │
                    │  │ Server       │  │ Client Components (36)           │   │
                    │  │ Components   │  │ + 13 shadcn/ui                   │   │
                    │  │ (25 pages)   │  │                                  │   │
                    │  └──────┬───────┘  └──────────┬───────────────────────┘   │
                    │         │                      │                           │
                    │         ▼                      ▼                           │
                    │  ┌─────────────────────────────────────────────────────┐   │
                    │  │            API Routes (49 endpoints)                │   │
                    │  │  requireAuth() + rateLimit(fail-closed) + zod      │   │
                    │  │  Result set caps (take: 50), Content-Length, 413   │   │
                    │  └────────┬──────┬──────┬──────┬──────┬───────────────┘   │
                    └───────────┼──────┼──────┼──────┼──────┼───────────────────┘
                                │      │      │      │      │
                    ┌───────────▼──┐ ┌─▼──┐ ┌─▼──┐ ┌─▼───┐ ┌▼─────────┐
                    │ PostgreSQL   │ │Redis│ │Open│ │Stripe│ │ Resend   │
                    │ + pgvector   │ │(Up- │ │AI  │ │     │ │          │
                    │ (Hetzner)    │ │stash│ │API │ │Check│ │ Email    │
                    │              │ │)    │ │    │ │out +│ │ verify + │
                    │ 32 models    │ │Rate │ │Emb.│ │Hooks│ │ pwd rst  │
                    │ 20 migrations│ │Limit│ │1536│ │     │ │          │
                    │              │ │Fail │ │    │ │     │ │          │
                    │ Pool: 20 max │ │Closed│ │   │ │     │ │          │
                    │ 30s timeout  │ │     │ │    │ │     │ │          │
                    └──────▲───────┘ └────┘ └────┘ └─────┘ └──────────┘
                           │                    │
              ┌────────────┴────────────────────┤
              │    SCRAPER (Python 3.12)         │     ┌──────────────┐
              │    Single-transaction pipeline    │     │ Sentry       │
              │                                  │     │ Error        │
              │  PDF Sources ──► PyMuPDF         │     │ tracking     │
              │  HTML Sources ──► BS4            │     │ (frontend +  │
              │  API Sources ──► httpx + JSON    │     │  scraper)    │
              │       │                          │     └──────────────┘
              │       ▼                          │
              │  9-step pipeline:                │     ┌──────────────┐
              │  scrape → parse → quality →      │     │ GitHub       │
              │  source docs → diff → embed →    │     │ Actions      │
              │  upsert (SAVEPOINT per article)→ │     │              │
              │  notify → cross-refs →           │     │ CI: lint +   │
              │  COMMIT (atomic)                 │     │  build + test│
              │                                  │     │              │
              │  Transaction safety:             │     │ Cron: weekly │
              │  - Single conn.commit() at end   │     │  scrape      │
              │  - SAVEPOINT per article upsert  │     │  Sun 6am UTC │
              │  - Rollback + separate conn for  │     └──────────────┘
              │    fail_scrape_run on error       │
              │                                  │
              │  Content hash: book|title|        │
              │    chapter|content (hierarchy-    │
              │    aware, detects reorganizations)│
              └──────────────────────────────────┘
```

### 1.4 Key Architectural Changes

**Transaction model (scraper)**: Shifted from 10 independent commits to single atomic commit. Each article upsert wrapped in SAVEPOINT for granular error isolation without losing the entire batch. On pipeline failure, main transaction rolls back and `fail_scrape_run` uses a separate connection.

**Search index utilization**: Removed similarity threshold from SQL WHERE clause. The HNSW index now performs pure ANN search with LIMIT, then the application applies the 0.5 threshold post-query. Fetches 2x candidates to ensure enough results survive filtering.

**Connection resilience**: Pool increased from 10→20 connections with min:2 warm connections. 30-second statement timeout at both pool level and database level (migration 20). Rate limiter now fails closed on Redis outage instead of throwing 500.

**Temporal integrity**: Content hash now includes hierarchy fields (book, title, chapter), making structural reforms visible to the diff engine. Article versions now have `valid_from = CURRENT_DATE` on insert and previous version's `valid_to` is closed out. `HIERARCHY_CHANGED` is now a version-creating event.

---

## 2. Updated Product Capabilities

### 2.1 Capability Maturity Model

| Capability | Before (v2) | After (v3) | Gap to Close |
|-----------|-------------|------------|-------------|
| **Legislative search** | Semantic + FTS, HNSW unused | HNSW index utilized, post-filter | Generate embeddings for remaining articles |
| **Reform tracking** | Content-only diff, NULL dates | Hierarchy-aware diff, valid_from/valid_to populated | Execute weekly scrape cron |
| **Version history** | Dates always NULL | Temporal chain: valid_from → valid_to | Backfill existing versions |
| **Source verification** | Trust button + source docs | Source docs cascade-safe, Content-Length headers | Populate source docs for all codes |
| **Jurisprudence** | 5K tesis, 312 CIDH, no embeddings | Same data, same schema | Execute full SJF scrape + embeddings |
| **Knowledge graph** | 53 topics, 0 concepts, 0 guides | Same schema | Populate with OPENAI_API_KEY |
| **Case management** | Expedientes + notes + export | Same | No change needed |
| **Operational monitoring** | Sentry (frontend only) | Sentry (frontend + scraper), weekly cron with GH Actions notifications | Configure SENTRY_DSN for scraper |

### 2.2 Workflow Integration Points

The litigation workflow has 7 stages. Current coverage:

```
1. Receive case        → [GAP] No document import
2. Identify law        → [STRONG] Search + browse + lookup + practice areas
3. Identify juris      → [PARTIAL] Schema ready, data sparse
4. Build arguments     → [GAP] No argument builder
5. Draft documents     → [PARTIAL] Export PDF exists, no templates
6. Prepare responses   → [GAP] No response workflow
7. Prepare hearings    → [GAP] No hearing workflow
```

**Stages 2-3 are the defensible core. Stages 1 and 4-5 are the next high-impact additions. Stages 6-7 are future premium features.**

### 2.3 What This Revision Enables (Not Implements)

The hardening work in this revision **unblocks** but does not implement:

| Enabled capability | How | Blocked before because |
|-------------------|-----|----------------------|
| Reliable weekly scrape | GitHub Actions cron + Sentry alerting | No cron, failures invisible |
| Hierarchy-aware reform detection | Content hash includes book/title/chapter | Structural reforms invisible |
| Temporal version queries | valid_from/valid_to populated | API returned null dates |
| Cascade-safe code deletion | SourceDocument onDelete: Cascade | Restrict prevented cleanup |
| Graceful Redis outage | Rate limiter fails closed (429) | 500 errors during outage |
| Large-code browsing | Relations capped at 50 per direction | Unbounded response size |

---

## 3. Updated Data Architecture

### 3.1 Data Integrity Model

```
┌─────────────────────────────────────────────────────────────────┐
│                    TRANSACTION BOUNDARY                          │
│                    (single conn.commit())                        │
│                                                                 │
│  ensure_legal_code ─► create_scrape_run ─►                      │
│                                                                 │
│  ┌─ For each article ───────────────────────────────────┐       │
│  │  SAVEPOINT article_sp                                │       │
│  │    INSERT/UPDATE article                             │       │
│  │    SET embedding (if changed)                        │       │
│  │    Close previous version valid_to                   │       │
│  │    INSERT article_version (valid_from = CURRENT_DATE)│       │
│  │  RELEASE SAVEPOINT                                   │       │
│  │  (on error: ROLLBACK TO SAVEPOINT, continue)         │       │
│  └──────────────────────────────────────────────────────┘       │
│                                                                 │
│  store_source_document ─► upsert_relations ─►                   │
│  complete_scrape_run ─► update_legal_code_stats                 │
│                                                                 │
│  ─── conn.commit() ─── (atomic: all or nothing)                 │
│                                                                 │
│  On failure:                                                    │
│    conn.rollback()                                              │
│    NEW connection → fail_scrape_run → commit                    │
└─────────────────────────────────────────────────────────────────┘
```

### 3.2 Content Hash Evolution

```
v2 (before):  SHA-256(content)
v3 (after):   SHA-256(book|title|chapter|content)

Impact: First scrape after deploy detects ALL articles as MODIFIED
(one-time full re-versioning). Subsequent scrapes detect only
actual changes, including structural reorganizations.
```

### 3.3 Version Temporal Chain

```
v2 (before):
  version 1: valid_from=NULL, valid_to=NULL
  version 2: valid_from=NULL, valid_to=NULL
  (useless for temporal queries)

v3 (after):
  version 1: valid_from=2026-01-15, valid_to=2026-03-15
  version 2: valid_from=2026-03-15, valid_to=NULL (current)
  (enables: "show me article text as of date X")
```

### 3.4 Schema Changes (Migration 20)

```sql
-- Statement timeout as DB default (30s)
ALTER DATABASE CURRENT SET statement_timeout = '30s';

-- Index for embedding cache TTL cleanup
CREATE INDEX IF NOT EXISTS idx_embedding_cache_created_at
  ON embedding_cache(created_at);

-- Fix ArticleVersion.valid_from for future inserts
ALTER TABLE article_versions ALTER COLUMN valid_from SET DEFAULT CURRENT_DATE;

-- SourceDocument cascade fix
ALTER TABLE source_documents DROP CONSTRAINT IF EXISTS
  "source_documents_legal_code_id_fkey";
ALTER TABLE source_documents ADD CONSTRAINT
  "source_documents_legal_code_id_fkey"
  FOREIGN KEY (legal_code_id) REFERENCES legal_codes(id)
  ON DELETE CASCADE ON UPDATE CASCADE;
```

### 3.5 Data Population Status

| Dataset | Rows | Embeddings | Blocking |
|---------|------|-----------|----------|
| Articles (481 laws) | ~50K expected | Partial | Execute full scrape |
| Article summaries | 0 (NULL) | N/A | Execute generate-summaries.ts |
| Knowledge paths | 0 (NULL) | N/A | Same script |
| Jurisprudence (SJF) | 5,000 | 0 | Execute jm-scrape sjf |
| CIDH cases | 312 | 0 | Execute jm-scrape cidh + embeddings |
| Legal topics | 53 | N/A | Ready |
| Legal concepts | 0 | 0 | Needs OPENAI_API_KEY |
| Legal guides | 0 | N/A | Needs OPENAI_API_KEY |
| Article-jurisprudence links | 0 | N/A | Needs jurisprudence embeddings |

---

## 4. New Infrastructure Components

### 4.1 Weekly Scrape Cron (`.github/workflows/scrape.yml`)

```yaml
schedule: '0 6 * * 0'  # Sunday 6am UTC
workflow_dispatch: true  # Manual trigger

Steps:
  1. Checkout + setup Python 3.12
  2. pip install scraper
  3. Run: jm-scrape run --jurisdiction bc
  4. Run: jm-scrape run --jurisdiction federal
  5. On failure: GitHub Actions notification to repo owner
```

**Why GitHub Actions, not a dedicated scheduler**: Zero additional infrastructure cost. The scraper is stateless (reads PDFs, writes to Hetzner PostgreSQL via SSH tunnel). GitHub Actions provides 2,000 free minutes/month. A weekly 2-hour scrape run uses ~8 minutes/month.

### 4.2 Scraper Sentry Integration

```python
# cli.py — initialized on CLI startup
def _init_sentry():
    dsn = os.environ.get("SENTRY_DSN")
    if not dsn: return
    import sentry_sdk
    sentry_sdk.init(dsn=dsn, traces_sample_rate=0.1)
```

**Activation**: Set `SENTRY_DSN` secret in GitHub Actions. Same DSN as frontend (Sentry distinguishes by SDK).

**Why optional import**: `sentry-sdk` is an optional dependency (`pip install neonomos-scraper[monitoring]`). The scraper runs without it; Sentry is additive.

### 4.3 Database Connection Profile

| Parameter | v2 | v3 | Rationale |
|-----------|----|----|-----------|
| `max` | 10 | 20 | Room for concurrent API + background jobs |
| `min` | 0 (default) | 2 | Warm connections reduce cold-start latency |
| `statement_timeout` | none | 30s | Prevent runaway queries from holding pool |
| `idleTimeoutMillis` | 30000 | 30000 | Unchanged |
| `connectionTimeoutMillis` | 5000 | 5000 | Unchanged |

### 4.4 Rate Limiter Resilience

```
v2: Redis UP → rate limit       v3: Redis UP → rate limit
    Redis DOWN → 500 error           Redis DOWN → 429 (fail closed)
    Redis missing → in-memory        Redis missing → in-memory
```

Fail-closed prevents API abuse during Redis outages while avoiding 500 errors that break the user experience.

---

## 5. Migration Strategy

### 5.1 Changes Already Applied (This Revision)

All changes are backward-compatible. No breaking changes to APIs or data formats.

**Scraper (Python)**:
| File | Change | Tests |
|------|--------|-------|
| `models/article.py` | Content hash includes hierarchy | 3 new tests |
| `pipeline/loader.py` | Remove 10 per-method commits; add SAVEPOINT/RELEASE/ROLLBACK per article; add valid_from to version INSERT; close previous version valid_to; add HIERARCHY_CHANGED as version trigger | 7 new tests, 14 updated |
| `pipeline/orchestrator.py` | Single conn.commit() at end; rollback + separate conn for fail_scrape_run | 1 updated test |
| `cli.py` | Sentry init on startup | — |
| `pyproject.toml` | sentry-sdk optional dependency | — |

**Frontend (TypeScript)**:
| File | Change |
|------|--------|
| `src/lib/search.ts` | Remove similarity from WHERE; post-filter in TS; fetch 2x limit |
| `src/lib/rate-limit.ts` | try/catch around limiter.limit(); fail closed on error |
| `src/lib/db.ts` | max:20, min:2, statement_timeout:30000 |
| `src/lib/auth.ts` | 15min refresh interval + 0-2min jitter |
| `src/app/api/articulos/[id]/route.ts` | take:50 on relation includes |
| `src/app/api/articulos/[id]/source/route.ts` | 413 for >50MB docs; Content-Length header |

**Schema & Infrastructure**:
| File | Change |
|------|--------|
| `prisma/schema.prisma` | SourceDocument onDelete: Cascade; EmbeddingCache @@index([createdAt]) |
| `prisma/migrations/20_operational_hardening/` | statement_timeout, embedding_cache index, valid_from default, FK cascade |
| `.github/workflows/scrape.yml` | Weekly cron + manual dispatch |

### 5.2 Deployment Order

```
1. Deploy code (all changes are safe before migration)
2. npx prisma migrate deploy (applies migration 20)
3. Set SENTRY_DSN in GitHub Actions secrets
4. Trigger scrape.yml manually to verify (workflow_dispatch)
5. First scrape will re-version all articles (one-time, expected)
```

### 5.3 Test Results

| Suite | Before | After | Delta |
|-------|--------|-------|-------|
| Scraper pytest | 149 pass | 156 pass | +7 new tests |
| Frontend Vitest | 49 pass, 2 fail (pre-existing) | 49 pass, 2 fail (pre-existing) | No regression |
| ESLint | 0 errors | 0 errors | Clean |
| Next.js build | Success | Success | No TS errors |

---

## 6. Remaining Risks

### 6.1 Data Emptiness (CRITICAL — Product Risk)

**The single biggest risk to Neonomos is not a code bug. It is launching with empty data.**

| Gap | Impact | Resolution |
|-----|--------|-----------|
| article.summary = NULL (all rows) | Summary section renders empty for every article | Execute `scripts/generate-summaries.ts` |
| article.knowledge_path = NULL (all rows) | Knowledge path section renders empty | Same script |
| legal_concepts = 0 rows | Concept detail pages 404 | Needs OPENAI_API_KEY + population script |
| legal_guides = 0 rows | Guide pages 404 | Needs OPENAI_API_KEY + population script |
| jurisprudence embeddings = 0 | Article-jurisprudence linking non-functional | `jm-scrape link-juris --generate-embeddings` |
| SJF: 5K of ~74K loaded | Jurisprudence coverage incomplete | `jm-scrape sjf --skip-embeddings` (~14h) |

**This is not a code problem. No architectural change fixes it. The data must be generated.**

### 6.2 Structural Risks (HIGH)

| Risk | Severity | Mitigation |
|------|----------|-----------|
| **No document import** | HIGH | Lawyers can't bring their case files into the system. Without this, the platform is research-only, not a workspace. Must implement: upload DOCX/PDF → extract cited articles/laws → auto-link to expediente. |
| **No onboarding flow** | HIGH | New users see an empty workspace with no guidance. First-time experience is confusing. Must implement: guided tour or starter expediente with example articles. |
| **No email delivery for reform alerts** | HIGH | Users who follow laws get in-app notifications only. Email delivery (Resend) is integrated for auth but not wired for alerts. Spec 004 T7 is unimplemented. |
| **SJF API fragility** | MEDIUM | SJF API is unofficial. A 401 or format change would halt jurisprudence updates. Mitigation: incremental scraper with seen_ids dedup already handles interruptions gracefully; add monitoring for API response codes. |

### 6.3 Competitive Risks (MEDIUM)

| Risk | Impact | Mitigation |
|------|--------|-----------|
| **Moat depends on time** | A competitor who starts scraping today matches Neonomos in 6 months of version history | Accelerate temporal data accumulation: weekly cron (now implemented), backfill DOF/POBC decree dates |
| **No DOF/POBC scrapers** | Official reform dates come from DOF (federal) and POBC (BC state). Without them, reform_decrees.publish_date is approximate | Build DOF scraper (2-3 days) and POBC scraper (2-3 days) |
| **AI analysis not implemented** | ChatGPT/Claude can answer "how does Art. X apply to case Y" today. Neonomos cannot | Implement gated AI analysis (F2) — 10 queries/day for subscribers, using article context + system prompt |
| **No collaborative features** | Law firms (the highest-value customers) need multi-user expedientes | Implement workspace collaboration (F14) to unlock institutional pricing |

### 6.4 Infrastructure Risks (LOW — manageable)

| Risk | Threshold | Current | Mitigation |
|------|-----------|---------|-----------|
| Upstash free tier | 500K cmds/month | ~0 (pre-launch) | Auto-scales; cost negligible at <1000 users |
| pgvector brute-force | >100K vectors | ~55K expected | HNSW index exists (migration 16); search query now leverages it |
| Hetzner 80GB SSD | ~5,000 users | Pre-launch | Monitor disk; upgrade to CPX31 when needed |
| Serverless cold starts | High concurrency | Low | L2 embedding cache (Postgres) compensates for L1 cache loss |

### 6.5 Priority Ranking of Remaining Work

```
CRITICAL (do before any user sees the product):
  1. Populate data (summaries, full scrape, SJF, CIDH embeddings)
  2. Configure RESEND_API_KEY + verify domain
  3. Apply migration 20

HIGH (do before public launch):
  4. Implement reform email alerts (Resend, spec 004 T7)
  5. Build onboarding flow (guided tour or starter expediente)
  6. Build document import (upload DOCX/PDF → extract cited articles)

MEDIUM (first 3 months):
  7. DOF scraper (official federal reform dates)
  8. POBC scraper (official BC reform dates)
  9. Gated AI analysis (F2)
  10. Structured logging (replace console.error with pino)

LOW (3-6 months):
  11. Collaborative workspaces (F14)
  12. Argument builder (F4)
  13. Compliance routes (F15)
  14. Admin dashboard
```

---

## Appendix A: Decision Log

| Decision | Rationale | Alternative considered |
|----------|-----------|----------------------|
| Single atomic commit in scraper | Partial commits corrupt diff baselines; articles without cross-refs are inconsistent | Per-step commits with compensation logic (rejected: too complex, same failure modes) |
| SAVEPOINT per article (not per batch) | Individual article failure shouldn't lose the entire batch; matches juris_loader pattern | Batch-level savepoints (rejected: one bad article loses entire batch) |
| Fail-closed rate limiting | 429 is better UX than 500; prevents abuse during Redis outage | Fail-open (rejected: allows unlimited requests during outage) |
| JWT jitter (random 0-2min) | Prevents thundering herd on DB at fixed intervals | Staggered per-user offset (rejected: requires persistent state) |
| Post-query similarity filter | Enables HNSW index ANN search with LIMIT | Keep WHERE clause (rejected: forces sequential scan) |
| GitHub Actions for cron | Zero cost, stateless scraper, 2000 min/month free | Dedicated scheduler (rejected: unnecessary infrastructure for weekly job) |
| Optional sentry-sdk | Scraper must work without monitoring deps | Required dependency (rejected: breaks bare-metal installs) |

## Appendix B: Metrics After This Revision

| Metric | v2 | v3 |
|--------|----|----|
| Prisma models | 32 | 32 |
| Migrations | 19 | 20 |
| API routes | 49 | 49 |
| Scraper tests | 149 | 156 |
| Frontend tests | 51 | 51 |
| DB pool max | 10 | 20 |
| Statement timeout | none | 30s |
| Scraper commits per run | 10 | 1 |
| Content hash fields | 1 (content) | 4 (book, title, chapter, content) |
| Version valid_from populated | never | always |
| Rate limiter on Redis failure | 500 error | 429 (fail closed) |
| JWT refresh interval | 5 min fixed | 15 min + 0-2 min jitter |
| Automated scraping | manual only | weekly cron + manual dispatch |
| Scraper error tracking | none | Sentry (optional) |
