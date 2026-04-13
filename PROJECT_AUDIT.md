# Neonomos — Project Audit v2

Auditoria completa del proyecto Neonomos, plataforma SaaS de navegacion normativa para abogados litigantes de Baja California.

**Fecha**: 2026-03-10
**Version auditada**: Pre-launch MVP (post-hardening)
**Alcance**: Full codebase (frontend, scraper, schema, config, deps, security)

---

## Executive Summary

Neonomos is a well-architected pre-launch MVP that has undergone significant hardening since the initial audit (2026-03-09). The codebase now includes CI/CD, Sentry monitoring, env validation, error boundaries, password reset, Stripe Customer Portal, and 106 total tests (51 Vitest + 55 pytest).

**Overall Score: 3.2 / 5.0** (up from 2.5 in v1 audit)

| Domain | Score | Change | Key Finding |
|--------|:-----:|:------:|-------------|
| Code quality (frontend) | 3.5 | +0.5 | Clean patterns, env validation, error boundaries. 2 issues: missing try-catch in DELETE /follows, unsafe type cast |
| Code quality (scraper) | 2.5 | — | Broad exception handling, 14% test coverage, dead code (numerals.py), N+1 in relation upsert |
| Data integrity | 2.5 | +0.5 | Zero-article safety check added. But: Article.codeId still no FK, silent article skip on upsert failure |
| Security | 4.0 | +0.5 | Password reset, Sentry, env validation, CSP updated. Missing: Upstash pair validation, NEXTAUTH_SECRET length check |
| Observability | 2.5 | +2.0 | Sentry integrated, health endpoint, CI/CD. Still missing: structured logging, APM dashboards |
| Test coverage | 2.5 | +2.0 | 51 Vitest + 55 pytest. But: scraper pipeline/loader (528 lines) has ZERO tests |
| Documentation | 4.0 | +1.5 | All 10 docs updated with correct counts. README accurate (24 models, 12 migrations, 34 routes) |
| Product completeness | 2.5 | — | Summaries NULL, jurisprudence empty, no email alerts, no onboarding |
| Deployment readiness | 3.5 | +1.5 | CI/CD, env validation, health check, Sentry. Missing: staging, preview deploys |

---

## 1. Frontend Audit

### 1.1 Issues Found

| # | Severity | File | Line | Issue |
|---|----------|------|------|-------|
| F1 | HIGH | `src/app/api/follows/route.ts` | 75-99 | DELETE method missing try-catch — Prisma `deleteMany()` failure unhandled |
| F2 | MEDIUM | `src/app/api/articulos/[id]/route.ts` | 110 | Unsafe double-cast: `knowledgePath as unknown as KnowledgePath` — bypasses type checker |
| ~~F3~~ | ~~MEDIUM~~ | `src/app/api/auth/forgot-password/route.ts` | — | ~~Password reset email NOT sent~~ **RESOLVED** (2026-03-13) — Resend integration in `src/lib/email.ts` |
| F4 | LOW | `src/app/api/articulos/[id]/route.ts` | 80 | Magic number: 90-day "recently reformed" threshold hardcoded |

### 1.2 Resolved Since v1

| Issue | Status |
|-------|--------|
| 13 empty catch blocks (H1) | **RESOLVED** — all now log errors |
| No CI/CD (H8) | **RESOLVED** — GitHub Actions |
| Zero frontend tests (H9) | **RESOLVED** — 51 Vitest tests |
| No error boundaries (H10) | **RESOLVED** — reusable ErrorBoundary component |
| No env validation (H4) | **RESOLVED** — Zod schema in `src/lib/env.ts` |
| No health endpoint (M10) | **RESOLVED** — `/api/health` |
| Webhook idempotency (C1) | **RESOLVED** — Redis dedup |
| No password reset (L8) | **RESOLVED** — token-based flow |
| No cancellation UI (4.4) | **RESOLVED** — Stripe Customer Portal |

### 1.3 Clean Areas

- All API routes use `requireAuth()` + rate limiting
- Zod validation on all request bodies
- Raw SQL properly parameterized (no injection risk)
- No `@ts-ignore` or `@ts-expect-error`
- No stale console.log debugging
- All hooks, components, and utils are actively imported
- AbortController cleanup in effects
- Proper Suspense boundaries for `useSearchParams()`

---

## 2. Scraper Audit

### 2.1 Critical Issues

| # | Severity | File | Line | Issue |
|---|----------|------|------|-------|
| S1 | CRITICAL | `pipeline/loader.py` | 174-180 | Article upsert failure silently skipped (`continue` after broad `except Exception`). Creates orphaned versions/relations |
| ~~S2~~ | ~~CRITICAL~~ | `scrapers/sjf_scraper.py` | — | ~~Accesses private HttpClient members~~ **OUTDATED** — code only uses public methods (.get, .post, .close) |
| ~~S3~~ | ~~HIGH~~ | `pipeline/loader.py` | 250-270 | ~~N+1 queries in relation upsert~~ **RESOLVED** (2026-03-13) — replaced per-ref loop with `executemany` + `ON CONFLICT DO NOTHING` |
| S4 | HIGH | `parsers/numerals.py` | entire file | Dead code — `roman_to_int()`, `int_to_roman()`, `is_roman()` never imported anywhere |
| S5 | MEDIUM | `pipeline/orchestrator.py` | 208-212 | Non-blocking notifications use bare `except Exception` — masked failures |
| S6 | MEDIUM | `pipeline/juris_loader.py` | 42-50, 143-154 | No try-catch around `psycopg.AsyncConnection.connect()` — DB connection failures propagate uncaught |
| S7 | MEDIUM | `pipeline/loader.py` | 129-137 | No validation of embedding dimensions — if model changes from 1536-dim, silent data corruption |

### 2.2 Test Coverage (Critical Gap)

**Tested modules (6/32 = 14%)**:
- `test_article_parser.py` — normalize_article_num, sort_key
- `test_cross_references.py` — extract_cross_references
- `test_hierarchy_parser.py` — hierarchy detection
- `test_leyes_mx.py` — leyes-mx scraper
- `test_pdf_extractor.py` — PDF extraction
- `test_sjf_scraper.py` — SJF scraper (15 tests)

**ZERO test coverage on critical modules**:
1. `pipeline/loader.py` (528 lines) — **Most critical: all DB writes**
2. `pipeline/orchestrator.py` (283 lines) — Main pipeline
3. `pipeline/alert_generator.py` (129 lines) — Notifications
4. `pipeline/embeddings.py` (48 lines) — OpenAI integration
5. `pipeline/juris_loader.py` (249 lines) — Jurisprudence DB
6. `pipeline/juris_pipeline.py` (196 lines) — Jurisprudence orchestration
7. `scrapers/congreso_bc.py` (101 lines) — BC PDF scraper
8. `scrapers/diputados.py` (102 lines) — Federal PDF scraper
9. `scrapers/cidh_scraper.py` (311 lines) — CIDH scraper
10. `cli.py` (343 lines) — CLI commands

### 2.3 Resolved Since v1

| Issue | Status |
|-------|--------|
| Zero-article safety check (2.1) | **RESOLVED** — abort on 0 articles |
| Version numbering race (2.4) | **RESOLVED** — FOR UPDATE lock |
| Cross-code refs not wired (2.5) | **RESOLVED** — CROSS_CODE_RE active |
| Per-domain throttling (2.7) | **RESOLVED** — per-domain rate limiting |

---

## 3. Database Audit

### 3.1 Schema Issues

| # | Severity | Issue | Location |
|---|----------|-------|----------|
| D1 | CRITICAL | **Missing FK: Article.codeId → LegalCode.id** — allows orphaned articles. No cascade delete. String reference only | `schema.prisma:69-98` |
| D2 | HIGH | **Missing FK: UserFollow.codeId → LegalCode.id** — users can follow non-existent codes | `schema.prisma:331-345` |
| D3 | MEDIUM | Missing index on `ScrapeRun.status` — filtered in queries | `schema.prisma:173` |
| D4 | MEDIUM | Missing index on `ArticleRelation.relationType` — filtered by type | `schema.prisma:104` |
| D5 | LOW | `$queryRawUnsafe` with constant interpolation in embeddings.ts (PG_TTL_HOURS) — safe but violates principle | `embeddings.ts:45,85` |
| D6 | LOW | Unbounded String fields without `@db.VarChar(n)` constraints | Multiple models |

### 3.2 Migration Consistency

**Status**: No drift detected. All 12 migrations (00-11) match schema.prisma.

### 3.3 Raw SQL Safety

All raw SQL uses parameterized queries (`$1`, `$2` placeholders). No user input concatenated into SQL strings. **SECURE**.

### 3.4 Pool Configuration

```
max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000
```
Appropriate for serverless. Added during spec 006 hardening.

---

## 4. Configuration & Security Audit

### 4.1 Issues Found

| # | Severity | File | Issue |
|---|----------|------|-------|
| C1 | HIGH | `src/lib/env.ts:14-15` | Upstash Redis URL and TOKEN validated independently as optional. If only one is set, `rate-limit.ts` will crash on non-null assertion. Need `.refine()` to require both-or-nothing |
| C2 | MEDIUM | `src/lib/env.ts:7` | `NEXTAUTH_SECRET` validated as `z.string().min(1)` — should be `.min(32)` to enforce entropy |
| C3 | MEDIUM | `package.json` | `@testing-library/jest-dom` installed but never imported (vitest `setupFiles: []` is empty) |
| C4 | MEDIUM | `package.json` | `d3-force` + `@types/d3-force` still installed (graph code eliminated) |
| C5 | LOW | `tsconfig.json` | Missing `forceConsistentCasingInFileNames: true` |

### 4.2 Security Posture

| Control | Status | Rating |
|---------|--------|--------|
| Password hashing (bcrypt 12) | Active | Excellent |
| HSTS (2yr + preload) | Active | Excellent |
| X-Frame-Options DENY | Active | Excellent |
| Stripe webhook verification | Active + Redis idempotency | Excellent |
| Rate limiting (Upstash + fallback) | Active | Good |
| Route protection (JWT middleware) | Active | Good |
| CSP (with Sentry connect-src) | Active | Good |
| Permissions-Policy | Active | Good |
| Env validation (Zod) | Active | Good |
| Error tracking (Sentry) | Active | Good |
| Password reset (token-based) | Active | Good |
| Open redirect prevention (login) | Active | Good |

### 4.3 CI/CD

GitHub Actions workflow: lint → build (with dummy env) → vitest → pytest. Runs on push/PR. **GOOD**.

---

## 5. Dependency Audit

### Dead Dependencies (should remove)

| Package | Reason |
|---------|--------|
| `d3-force` | Graph visualization code eliminated |
| `@types/d3-force` | Types for eliminated code |
| `@testing-library/jest-dom` | Never imported; vitest setupFiles empty |

### Version Risks

| Package | Current | Risk |
|---------|---------|------|
| `typescript: "^5"` | Allows v6.x breaking changes | Pin to `~5` |
| `eslint: "^9"` | Allows v10.x breaking changes | Pin to `~9` |

---

## 6. Product Gaps

### Empty Data

| Table/Column | Status | Impact |
|--------------|--------|--------|
| `articles.summary` | NULL on all rows | Article summary section renders empty |
| `articles.knowledge_path` | NULL on all rows | Knowledge path section renders empty |
| `jurisprudence` | 0 rows | Jurisprudence feature non-functional |
| `cidh_cases` | 0 rows | CIDH feature non-functional |
| `article_jurisprudence` | 0 rows | Article-tesis linking non-functional |
| `article_cidh` | 0 rows | Article-CIDH linking non-functional |

### Missing Features

| Feature | Impact | Effort |
|---------|--------|--------|
| ~~Email for password reset~~ | ~~Token works but no email~~ | **RESOLVED** (2026-03-13) — Resend integrated |
| ~~Email verification on signup~~ | ~~No verification~~ | **RESOLVED** (2026-03-13) — migration 18, verify-email page, Resend |
| Email alerts for reforms | In-app notifications work, no email | 4-6 hrs |
| Onboarding flow | New users see empty workspace | 8-12 hrs |
| Admin dashboard | Zero operational visibility | 16-24 hrs |
| Mobile experience | 3-column workspace hidden on mobile | 4-8 hrs |
| OAuth (Google) | Only email/password | 2-4 hrs |

---

## 7. Prioritized Action Items

### P0 — Fix Before Production (this week)

| # | Action | File | Effort |
|---|--------|------|--------|
| 1 | Add try-catch to DELETE /api/follows | `src/app/api/follows/route.ts` | 5 min |
| 2 | Add `.refine()` for Upstash both-or-nothing validation | `src/lib/env.ts` | 10 min |
| 3 | Remove dead deps: `d3-force`, `@types/d3-force`, `@testing-library/jest-dom` | `package.json` | 5 min |
| 4 | Validate NEXTAUTH_SECRET length `.min(32)` | `src/lib/env.ts` | 5 min |
| ~~5~~ | ~~Implement email sending for password reset (Resend)~~ | — | **DONE** (2026-03-13) |

### P1 — Fix Before First Users (1-2 weeks)

| # | Action | File | Effort |
|---|--------|------|--------|
| 6 | Add FK: Article.codeId → LegalCode.id (migration 12) | `schema.prisma` | 1 hr |
| 7 | Add FK: UserFollow.codeId → LegalCode.id | `schema.prisma` | 30 min |
| ~~8~~ | ~~Fix SJF scraper to use public HttpClient methods~~ | — | **N/A** — already correct (audit outdated) |
| ~~9~~ | ~~Batch relation upsert SELECTs (fix N+1)~~ | `pipeline/loader.py` | **DONE** (2026-03-13) |
| ~~10~~ | ~~Add indexes on ScrapeRun.status, ArticleRelation.relationType~~ | `schema.prisma` | **DONE** (migration 13, spec 009) |
| 11 | Execute `scripts/generate-summaries.ts` | — | 1 hr |
| 12 | Run full production scrape (481 laws) | — | 4-6 hrs |

### P2 — Improve Within 1-3 Months

| # | Action | Effort |
|---|--------|--------|
| 13 | Write tests for `pipeline/loader.py` (528 lines, 0 tests) | 8-16 hrs |
| 14 | Write tests for `pipeline/orchestrator.py` | 4-8 hrs |
| 15 | Distinguish retriable vs fatal errors in article upsert | 2-4 hrs |
| 16 | Delete dead `parsers/numerals.py` | 5 min |
| 17 | Add embedding dimension validation (assert 1536) | 30 min |
| 18 | Email alerts via Resend (spec 004 T7) | 4-6 hrs |
| 19 | Add `forceConsistentCasingInFileNames` to tsconfig | 5 min |
| 20 | Run CIDH scraper against production | 1 hr |

---

## 8. Metrics Summary

| Metric | Value |
|--------|-------|
| **Models** | 30 Prisma + 2 enums |
| **Migrations** | 19 (00_init — 18_email_verification) |
| **API Routes** | 34 |
| **Components** | 26 custom + 13 shadcn/ui |
| **Hooks** | 8 custom |
| **Lib modules** | 17 |
| **Specs** | 8 (5 core + hardening + export + practice areas) |
| **Frontend tests** | ~51 (Vitest) |
| **Scraper tests** | 81 (pytest) |
| **Scraper modules** | 32 (6 tested = 14% coverage) |
| **Laws configured** | 481 (164 BC + 317 federal) |
| **Dead deps** | 3 (d3-force, @types/d3-force, @testing-library/jest-dom) |
| **Infra cost** | ~$46.50 USD/month |
| **Break-even** | 3 users |

---

## Documentation Index

| # | File | Content |
|---|------|---------|
| 1 | `PROJECT_AUDIT.md` | This audit report |
| 2 | `docs/PROJECT_OVERVIEW.md` | Vision, business model, features |
| 3 | `docs/TECH_STACK.md` | Full technology stack, deps |
| 4 | `docs/DATABASE_SCHEMA.md` | 24 models, ER diagram, 12 migrations |
| 5 | `docs/API_SPEC.md` | 34 endpoints, auth, cache, validation |
| 6 | `docs/ARCHITECTURE.md` | System diagram, data flows, security |
| 7 | `docs/ROADMAP.md` | Spec status, priorities, blockers |
| 8 | `docs/KNOWN_LIMITATIONS.md` | Tech debt (HIGH/MEDIUM/LOW) |
| 9 | `docs/COSTOS.md` | Cost estimation and revenue |
| 10 | `docs/SETUP.md` | Installation and deployment guide |
| 11 | `docs/PRE_RELEASE.md` | Pre-release checklist and phases |
| 12 | `README.md` | Project overview |
| 13 | `specs/README.md` | Spec index |
