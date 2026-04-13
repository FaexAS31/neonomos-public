# Spec 006 — Tasks

## Phase 1 — Critical Fixes
- [x] T1.1 — C3: DB pool configuration (db.ts)
- [x] T1.2 — C2: STRIPE_PRICE_ID validation (checkout/route.ts)
- [x] T1.3 — C1: Stripe webhook idempotency (webhook/route.ts)
- [x] T1.4 — C4: Savepoints in upsert_relations() (loader.py)
- [x] T1.5 — C5: Missing commit in alert_generator (alert_generator.py)

## Phase 2 — Error Observability
- [x] T2.1 — H1+H3: Add logging to 13 empty catch blocks

## Phase 3 — Environment & Config Safety
- [x] T3.1 — H4: Create env validation module (env.ts)
- [x] T3.2 — H7: Reduce JWT maxAge to 7 days (auth.ts)
- [x] T3.3 — M5: Increase session refresh interval to 15 min (auth.ts)

## Phase 4 — Hook & Component Resilience
- [x] T4.1 — H2: AbortController in 3 hooks
- [x] T4.2 — H10: Create reusable ErrorBoundary
- [x] T4.3 — H10: Wrap critical components
- [x] T4.4 — M2: Notification bell rollback on error

## Phase 5 — API Validation & Endpoints
- [x] T5.1 — M1: Zod validation for follows route
- [x] T5.2 — M10: Health check endpoint
- [x] T5.3 — M8: Invoke cleanupEmbeddingCache() from health check

## Phase 6 — Scraper Hardening
- [x] T6.1 — H6: Context manager for pymupdf
- [x] T6.2 — H5: Reduce connection churn in ArticleLoader
- [x] T6.3 — M3: Alert generator deduplication

## Phase 7 — CI/CD, Tests, Cleanup
- [x] T7.1 — M9: Remove dead dependencies (d3-force)
- [x] T7.2 — H8: CI/CD pipeline (.github/workflows/ci.yml)
- [x] T7.3 — H9: Minimal frontend tests (vitest)
