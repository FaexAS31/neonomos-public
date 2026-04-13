# Spec 006 — Production Hardening

## Problem Statement

`docs/PRE_RELEASE.md` identified 25 stability issues across critical (C1-C5), high (H1-H10), and medium (M1-M10) priorities. These must be resolved before production launch.

## Scope

**In scope**: 22 items — C1-C5, H1-H10, M1-M3, M5, M8-M10.

**Out of scope**:
- M4 (transient vs permanent errors) — acceptable risk
- M6 (structured logging) — separate effort
- M7 (article-viewer refactor) — separate effort
- F1-F17 (features) — each needs its own spec

## Design Decisions

1. **Env validation** (H4): Zod schema at import time. Fail-fast if required vars missing.
2. **Webhook idempotency** (C1): Redis-backed event dedup with 24h TTL. Graceful fallback if Redis unavailable.
3. **DB pool** (C3): `max: 10`, idle timeout 30s, connection timeout 5s.
4. **Error boundaries** (H10): Reusable `<ErrorBoundary>` class component wrapping critical routes.
5. **AbortController** (H2): Replace `cancelled` flag with signal-based abort for fetch effects.
6. **Health check** (M10): `/api/health` — no auth, checks DB, triggers embedding cache cleanup.
7. **CI/CD** (H8): GitHub Actions with lint+build and scraper tests.
8. **Frontend tests** (H9): Vitest with pure-function and component tests.

## Dependencies

- Phases 1-6 are independent
- Phase 7 (CI/tests) validates all prior changes
- T3.1 (env.ts) must exist before T1.2 uses it
