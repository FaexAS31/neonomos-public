# CLAUDE.md — Neonomos

Instructions for Claude Code when working on this project.

## Project

SaaS litigation intelligence workspace for Mexican lawyers in Baja California. 481 laws (164 BC state + 317 federal), 310K+ tesis de jurisprudencia, AI explanations, argument builder, reform alerts, and case organization.

Domain: **neonomos.com.mx** — hosted on Vercel + Hetzner PostgreSQL.

All UI is in **Spanish**. Code comments and variable names are in English.

## Stack

- **Frontend**: Next.js 16.1.6, React 19.2.3, Tailwind v4, shadcn/ui, TypeScript 5
- **Backend**: Prisma 7.4.2 + `@prisma/adapter-pg`, PostgreSQL 16/pgvector (Hetzner CPX21), NextAuth 4, Stripe, Upstash Redis, OpenAI
- **Auth**: NextAuth v4 — Credentials + Google OAuth (conditional)
- **AI**: OpenAI GPT-4o-mini (explanations, arguments), text-embedding-3-small (search, linking)
- **Monitoring**: Sentry (`@sentry/nextjs`) — error tracking and performance monitoring
- **Email**: Resend (reform alerts, verification emails)
- **Scraper**: Python 3.12 (httpx, BeautifulSoup4, PyMuPDF, psycopg3, structlog, click). OCR for scanned PDFs via PyMuPDF + Tesseract (`apt install tesseract-ocr tesseract-ocr-spa`)

## Critical patterns

### Prisma 7
- Requires driver adapter — singleton in `src/lib/db.ts` uses `@prisma/adapter-pg`
- Generated client lives at `src/generated/prisma/client`
- Import Prisma types from `@/generated/prisma/client`
- pgvector operations **must** use `prisma.$queryRaw` or `prisma.$queryRawUnsafe` — Prisma does not support the `vector` type natively

### Database connection
- `DATABASE_POOLER_URL` (PgBouncer port 6432) preferred for serverless — pool `max: 5`
- Falls back to `DATABASE_URL` (direct port 5432) for local dev — pool `max: 20`
- Auto-detected in `src/lib/db.ts`
- SSL with `rejectUnauthorized: false` for self-signed Hetzner cert

### Next.js 16
- Dynamic route params are **Promises** — always `const { id } = await params`
- Server components are the default. Only add `"use client"` when needed (hooks, interactivity, browser APIs)

### React 19
- Use `useReducer` + `dispatch` for complex state in effects (strict ESLint)
- `useSearchParams()` requires a Suspense boundary wrapper

### Lazy initialization
- OpenAI client: lazily initialized in `src/lib/embeddings.ts` and `src/lib/ai-stream.ts`
- Stripe client: lazily initialized via proxy in `src/lib/stripe.ts`
- Never instantiate these at module scope — breaks during build

### API routes
- Auth: `requireAuth()` from `src/lib/api-auth.ts` — returns `{ session }` or `{ response }` (401/403/429)
- Scraper auth: `requireScraperAuth()` validates `SCRAPER_API_KEY` Bearer token
- Rate limiting: Upstash Redis sliding window (60s). Falls back to in-memory without Upstash env vars
- Rate limit by IP for unauthenticated endpoints: `rateLimitByIp()`
- AI daily budget: `checkAIBudget()` from `src/lib/ai-budget.ts` — 50 AI calls/user/day
- All error messages in Spanish: "No autorizado", "Suscripción requerida", "Demasiadas solicitudes"
- Use zod for request body validation

### Authentication
- Credentials (email/password) + Google OAuth
- Google OAuth conditional — only added if env vars exist (`GOOGLE_CLIENT_ID`)
- OAuth auto-creates user with 14-day trial and email pre-verified
- `passwordHash` is nullable (OAuth users don't have one)
- `OAuthButtons` component shared between login and register pages

### AI streaming
- SSE via `src/lib/ai-stream.ts` — creates OpenAI stream, transforms to ReadableStream
- Client disconnect aborts OpenAI call via `request.signal` (prevents token waste)
- Prompts centralized in `src/lib/ai-prompts.ts`
- Daily budget: 50 AI calls/user/day via `src/lib/ai-budget.ts`
- Semantic search falls back to full-text if budget exhausted

### Embedding cache
- L1: in-memory Map (30min TTL, 200 entries) → L2: Postgres `embedding_cache` table (24h TTL) → L3: OpenAI API
- Cache key: SHA-256 of `{model_name}:{normalized_query_text}` — includes model name so cache auto-invalidates on model change
- Model constant: `EMBEDDING_MODEL` in `src/lib/embeddings.ts`

### Behavioral instrumentation
- 12 event types with session correlation (`sessionId` via `sessionStorage`)
- Events: article_view, search, lookup, relation_click, juris_click, explanation_request, explanation_followup, argument_create, argument_edit, argument_status_change, argument_ai_generate, follow_toggle
- Hook: `useTrackEvent()` from `src/hooks/use-track-event.ts`
- Storage: `usage_events` table via `POST /api/eventos`

## File structure

```
src/app/api/          # 56 API route handlers
src/app/              # 25 pages (server components)
src/components/       # 35 custom + 13 shadcn/ui components
src/contexts/         # 3 React contexts (expediente, legal-codes, sidebar)
src/hooks/            # 8 custom hooks
src/lib/              # 22 utility modules
src/types/            # Shared types + NextAuth extensions
src/middleware.ts      # Route protection (/app/* requires JWT + email verified + subscription)
prisma/schema.prisma  # 37 models, 2 enums
scraper/              # Python scraper package (178 tests, 11 test files)
specs/                # 13 feature specifications (001-013)
docs/                 # 18 documentation files
```

## Database

- **37 Prisma models**, 26 migrations (00_init through 25_scraper_hardening)
- Article unique constraint: `@@unique([codeId, articleNum])`
- All FKs use CASCADE delete except `Feedback.articleId` (SET NULL) and `Article.sourceDocumentId` (SET NULL)
- `source_documents` stores raw PDF/HTML from scraper with checksum-based dedup via `@@unique([legalCodeId, checksum])`. Articles link via `source_document_id`
- `notification_failures` DLQ table for retrying failed reform alert notifications
- `scrape_runs.metadata` JSONB stores quality_score, embedding_failures, cross_refs, document_type, text_pages, image_only_pages per run
- `article_versions` have `valid_from`/`valid_to` for temporal reconstruction
- `article_explanations` caches AI explanations by (article_id, mode)
- `case_arguments` + `argument_sources` linked to expedientes for litigation workflow
- `notifications.delivered_at` tracks email delivery status
- `User.passwordHash` is nullable (OAuth users)
- Knowledge graph APIs: `/api/conceptos`, `/api/temas`, `/api/guias` (ready, need data population)

## Scraper

- Entry point: `jm-scrape` CLI or `npm run scrape`
- Pipeline: scrape → **classify document** → parse → **zero-article safety check** → **store source documents** → diff (hierarchy-aware SHA-256) → embed → upsert → notifications → cross-refs (intra + cross-code)
- **Concurrency control**: PostgreSQL advisory lock per code_id prevents parallel scrapes of the same law
- **Text normalization**: ALL-CAPS content → sentence case; hierarchy markers preserved; acronyms from `scraper/src/config/acronyms.yaml` (60+ entries)
- **Document classification**: `scraper/src/parsers/document_classifier.py` — classifies raw bytes before extraction: `TEXT_PDF`, `SCANNED_PDF`, `HTML_RESPONSE`, `CORRUPT_PDF`, `EMPTY_RESPONSE`, `UNKNOWN`. Classification stored in `scrape_runs.metadata` and ingestion report. HTML error pages and corrupt PDFs short-circuit without extraction attempt
- **PDF extraction tiers**: (1) PyMuPDF text → article splitting, (2) section-based fallback for gazette PDFs, (3) OCR via PyMuPDF+Tesseract for scanned image PDFs. Scanned PDFs without Tesseract installed are skipped with clear error log
- **Long text embeddings**: Articles exceeding 20K chars are chunked, embedded separately, and averaged into a single vector — no information lost
- **Embedding resilience**: OpenAI calls retry 3x with exponential backoff (5s/10s/20s). On failure, articles upserted without embeddings. Backfill later with `jm-scrape reembed`
- **Scraper statement_timeout**: Disabled (`SET statement_timeout = 0`) — bulk vector inserts with HNSW are slow
- **Transaction safety**: Single `conn.commit()` at end of pipeline. SAVEPOINT per article upsert. On failure: rollback + separate connection for `fail_scrape_run`
- **Notification DLQ**: Failed reform notifications saved to `notification_failures` table. Retry consumer at `POST /api/notifications/retry` with exponential backoff (5min→15min→45min→135min, max 5 attempts). Wired into CI/CD post-scrape
- Content hash: `SHA-256(book|title|chapter|content)` — detects structural reorganizations
- Cross-references: detects enumerations ("artículos 10, 15 y 25"), ranges ("artículos 10 al 25" → expands up to 200 intermediates), and `&` separator
- **Embedding cache cleanup**: `jm-scrape cleanup-cache --ttl-hours 48` purges stale entries. Runs in CI/CD post-scrape
- **CIDH scraper**: Semantic column detection (content-based, not positional indices) — resilient to DOM layout changes
- Weekly cron: GitHub Actions `.github/workflows/scrape.yml` (Sunday 6am UTC + manual dispatch). Includes Tesseract OCR install, SSH tunnel verification, per-jurisdiction retry (3x exponential backoff), post-scrape SQL validation, notification DLQ retry, and cache cleanup
- Resilient runner: `scraper/run_resilient.sh` — auto-retries with exponential backoff + jitter (capped at 10min), runs all 5 data activation steps

## Testing

- **Frontend**: Vitest + @testing-library/react — 6 test files, ~51 tests. Run: `npm test`
- **Scraper unit**: 195 pytest tests in `scraper/tests/` (12 test files). Run: `cd scraper && pytest`
- **Scraper integration**: 8 tests against real PostgreSQL + pgvector. Run: `docker compose -f docker-compose.test.yml up -d && pytest tests/integration/ -v` (auto-skipped if DB unavailable)
- Run lint: `npm run lint`

## Security

### Headers (next.config.ts)
CSP, HSTS (2yr + preload), X-Frame-Options DENY, Permissions-Policy. CSP allows Sentry (`*.sentry.io`), Stripe, Google OAuth in connect-src.

### API protection
- All routes require auth (`requireAuth`) or scraper auth (`requireScraperAuth`)
- Per-endpoint rate limits (3-60/min depending on criticality)
- AI daily budget: 50 calls/user/day (prevents token drain)
- SSE streams abort on client disconnect (prevents token waste)
- Register rate limited to 3/IP/minute (prevents trial farming)
- OpenAI monthly budget cap: set in OpenAI dashboard ($10/month recommended)

## Environment variables

### Required
- `DATABASE_URL` — Direct PostgreSQL connection (port 5432, for migrations, scraper)
- `DATABASE_POOLER_URL` — PgBouncer pooled connection (port 6432, for Vercel serverless)
- `NEXTAUTH_URL` — `https://neonomos.com.mx`
- `NEXTAUTH_SECRET` — 32+ char random string
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`

### Optional (features degrade gracefully without these)
- `OPENAI_API_KEY` — AI explanations, semantic search, embeddings
- `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` — rate limiting (falls back to in-memory)
- `RESEND_API_KEY` + `RESEND_FROM_EMAIL` — email delivery (falls back to console.log)
- `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` — Google OAuth (button hidden without)
- `SCRAPER_API_KEY` — post-scrape notification/delivery endpoints
- `NEXT_PUBLIC_SENTRY_DSN` — error tracking

## Data accuracy

- BC has ZERO state "codigos" — all 164 BC entries are ley/organica/constitucion
- 7 codigos exist, all federal
- Landing page shows 6 federal codes + 310K+ tesis (accurate)

## Development workflow

- Spec-driven: each feature has `specs/NNN/SPEC.md`, `AUDIT.md`, `TASKS.md`
- Completed specs: 001 (Workspace), 002 (Article View), 003 (Jurisprudence), 004 (Alerts), 005 (Lookup), 006 (Hardening), 007 (Export), 008 (Practice Areas), 010 (Litigation Workspace)
- See `docs/ROADMAP.md` for current priorities and blockers

## Key features

### AI Explanations
- Streaming via SSE: `src/lib/ai-stream.ts` with abort-on-disconnect
- 4 modes: `explain`, `simplify`, `practical`, `followup`
- Cache: `article_explanations` table by (article_id, mode) — followup not cached
- Daily budget: 50/user/day via `src/lib/ai-budget.ts`

### Argument Builder
- `case_arguments` + `argument_sources` tables linked to expedientes
- CRUD: `/api/expedientes/[id]/argumentos/...` (4 route files)
- AI draft generation: `/api/expedientes/[id]/argumentos/generar` streams SSE
- PDF export includes finalized arguments

### Reform Alert Emails
- Notification flow: scrape → POST `/api/scrape-health/notify` → POST `/api/notifications/deliver`
- Email template: `sendReformAlertEmail()` in `src/lib/email.ts`
- Wired into `.github/workflows/scrape.yml` as post-scrape steps

### Onboarding
- `OnboardingWizard`: 3-step modal (practice areas → follow laws → create first case)
- Completion tracked in localStorage (`neonomos_onboarding_done`)
- Shows once only, skippable
- `SelectionToolbar`: floating toolbar on text selection in article content

## Dead code to be aware of

- GraphNode/GraphEdge types and `scraper/src/parsers/numerals.py` were removed in spec 009
- `d3-force`, `@types/d3-force`, `@testing-library/jest-dom` removed from package.json

## Infrastructure

- **Hosting**: Vercel (free tier) + Hetzner CPX21 Hillsboro (3 vCPU, 4GB RAM, 80GB SSD, ~$8-10/month)
- **Database**: PostgreSQL 16 + pgvector + PgBouncer on Hetzner (Hillsboro, OR)
- **Domain**: neonomos.com.mx via GoDaddy → Vercel DNS
- **Connection pooling**: PgBouncer (port 6432) for serverless, direct (5432) for migrations/scraper
- **Scraper DB access**: Two modes:
  - **CI/CD**: GitHub Actions → SSH tunnel → localhost:5432 (weekly cron)
  - **Direct**: `scp` scraper to Hetzner, run in tmux with localhost DB (for full re-scrapes, bulk ops). See `docs/SERVER_OPS.md` section 10
- **Total infra cost**: ~$10/month (breaks even at 1 paying user)
- **Server setup guide**: `docs/Hetzner_SETUP.md`

## Strategic analysis (2026-03-16)

Six specialized agents audited the project:
- `docs/product_analysis.md` — Product strategy
- `docs/legal_knowledge_graph.md` — Legal ontology
- `docs/system_architecture.md` — Infrastructure audit
- `docs/ui_audit.md` — UX/UI audit
- `docs/data_moat_analysis.md` — Data defensibility
- `docs/critical_risks.md` — Red team / adversarial analysis
- `docs/DATA_MOAT_STRATEGY.md` — Data moat strategy

Key insight: `usage_events` is write-only — behavioral data is captured but no feedback loops are closed yet. Priority: close the juris_click → relevance_score loop.
