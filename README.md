# Neonomos

A legal workspace built for litigating lawyers in Baja California, Mexico. The platform provides access to 481 federal and state laws, 310,000+ tesis de jurisprudencia from the SCJN, streaming AI explanations of legal articles, case organization, and a reform alert system.

> **Public portfolio version.** This repository contains the full source code for architecture and technology review. The application does not run without valid environment variables. No real credentials are included. See `.env.example` for required configuration.

Live at [neonomos.com.mx](https://neonomos.com.mx)

---

## Features

- Full-text and semantic search over 481 laws (164 Baja California state + 317 federal)
- 310,000+ tesis de jurisprudencia indexed from the SCJN, searchable by relevance
- Article explanations streamed in real time (4 modes: explain, simplify, practical, follow-up)
- Reform alerts by email when subscribed laws are updated
- Case workspace (expedientes) for organizing arguments and sources
- Argument builder with AI-assisted drafts and status tracking
- Practice area configuration to personalize the workspace
- 14-day trial, Stripe subscription at $300 MXN/month

---

## Tech Stack

### Frontend
- Next.js 16 + React 19 + TypeScript 5
- Tailwind CSS v4 + shadcn/ui
- Server components by default; client components for interactive features
- SSE for streaming AI responses, abort on client disconnect

### Backend
- PostgreSQL 16 + pgvector on Hetzner CPX21
- Prisma 7 with `@prisma/adapter-pg` driver adapter for PgBouncer
- PgBouncer (port 6432) for serverless connection pooling
- NextAuth v4: Credentials + Google OAuth (conditional on env vars)
- Upstash Redis for sliding-window rate limiting, with in-memory fallback

### AI and Search
- OpenAI GPT-4o-mini for article explanations and argument drafts
- `text-embedding-3-small` (1536-dim) for semantic search via cosine distance
- Three-layer embedding cache: in-memory (30min) + Postgres (24h) + OpenAI API
- Daily AI budget per user (50 calls/day) with graceful degradation to full-text search

### Data Pipeline
- Python 3.12 scraper: httpx, BeautifulSoup4, PyMuPDF, psycopg3, structlog, click
- Document classifier: TEXT_PDF, SCANNED_PDF, HTML_RESPONSE, CORRUPT_PDF, EMPTY_RESPONSE
- OCR fallback via PyMuPDF + Tesseract for scanned PDFs
- Cross-reference detection: enumerations, ranges ("artículos 10 al 25"), & separators
- PostgreSQL advisory locks per code_id to prevent parallel scrape conflicts
- 195 unit tests + 8 integration tests against real PostgreSQL + pgvector

### Infrastructure
- Vercel (serverless frontend + API routes)
- Hetzner CPX21 (3 vCPU, 4GB RAM, PostgreSQL + PgBouncer)
- GitHub Actions weekly cron scraper with SSH tunnel, per-jurisdiction retry, and post-scrape SQL validation
- Sentry for error tracking and performance
- Resend for transactional email and reform alerts

---

## Architecture

```
Browser
  |
  +-- Vercel (serverless)
        |
        +-- Next.js App Router (RSC + API Routes)
              |
              +-- Auth:     NextAuth v4 (JWT, 14-day trial)
              +-- DB:       Prisma 7 + PgBouncer -> PostgreSQL/pgvector
              +-- Cache:    Upstash Redis (rate limits, sliding window)
              +-- AI:       OpenAI (GPT-4o-mini, SSE stream)
              +-- Email:    Resend
              +-- Payments: Stripe

GitHub Actions (weekly cron)
  |
  +-- SSH Tunnel -> Hetzner
        |
        +-- Python Scraper
              |
              +-- scrape -> classify -> parse -> diff
                        -> embed -> upsert -> notify -> cross-refs
```

---

## Project Structure

```
src/
  app/
    api/           # 56 API route handlers
    app/           # Protected workspace pages (requires auth + subscription)
    auth/          # Login, register, password reset
  components/      # 35 custom components + 13 shadcn/ui
  lib/             # 22 utility modules (auth, db, ai, stripe, email, embeddings...)
  hooks/           # 8 custom React hooks
  contexts/        # 3 React contexts (expediente, legal-codes, sidebar)
  middleware.ts    # Route protection: JWT + email verified + active subscription

prisma/
  schema.prisma    # 37 models, 2 enums, 26 migrations

scraper/
  src/             # Python scraper package
  tests/           # 195 unit + 8 integration tests

specs/             # 13 feature specifications (001-013)
docs/              # Architecture, roadmap, and infrastructure docs
```

---

## Key Data Models

| Model | Purpose |
|---|---|
| `User` | Auth, Stripe subscription, trial state |
| `LegalCode` + `Article` | 481 laws, articles with version history |
| `ArticleVersion` | Reform diffs with valid_from / valid_to |
| `Jurisprudencia` | 310K+ tesis with pgvector embeddings |
| `Expediente` + `CaseArgument` | Litigation case workspace |
| `Notification` + `NotificationFailure` | Reform alerts + dead-letter queue |
| `ArticleExplanation` | Cached AI explanations by article + mode |
| `UsageEvent` | 12 behavioral event types (search, explanation, argument...) |
| `EmbeddingCache` | L2 Postgres cache for semantic queries |

---

## Security Patterns

- All routes gated by `requireAuth()` returning `{ session }` or `{ response: 401/403 }`
- Per-endpoint rate limits (3-60 req/min depending on criticality)
- Register rate limited to 3/IP/min to prevent trial farming
- AI daily budget per user (50 calls/day) prevents token drain
- SSE streams abort on client disconnect via `request.signal`
- CSP, HSTS (2yr + preload), X-Frame-Options DENY, Permissions-Policy in `next.config.ts`

---

## Running Locally

```bash
# Install dependencies
npm install

# Copy env template and fill in values
cp .env.example .env.local

# Run Prisma migrations
npx prisma migrate dev

# Start dev server
npm run dev
```

The scraper requires Python 3.12 and optionally Tesseract for OCR:

```bash
cd scraper
pip install -e ".[dev]"
pytest
```

---

## License

All rights reserved. This repository is published for portfolio and architecture review purposes only.
