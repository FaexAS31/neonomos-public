# Neonomos — Known Limitations

Inventario de deuda tecnica, limitaciones y observaciones de seguridad con niveles de severidad.

---

## Deuda tecnica

### HIGH — Debe resolverse antes o inmediatamente despues del launch

| ID | Problema | Detalle | Archivos | Esfuerzo |
|----|----------|---------|----------|----------|
| H1 | ~~**No hay CI/CD**~~ | ~~RESUELTO (spec 006)~~ — GitHub Actions: lint + build + test (frontend + scraper) | `.github/workflows/ci.yml` | **HECHO** |
| H2 | **Frontend tests limitados** | ~51 tests Vitest + @testing-library/react (6 archivos). Scraper tiene 178 unit + 8 integration tests | `src/lib/__tests__/`, `src/components/__tests__/` | Expandir cobertura frontend |
| H3 | ~~**README desactualizado**~~ | ~~RESUELTO~~ — Actualizado con 24 modelos, 12 migraciones, 34 rutas API, file tree completo | `README.md` | **HECHO** |
| H4 | **Dependencias muertas** | `d3-force`, `@types/d3-force` y `@testing-library/jest-dom` en package.json — codigo eliminado o nunca importado | `package.json` | 15 minutos |
| H5 | ~~**Missing FK: Article.codeId**~~ | ~~RESUELTO~~ — Migration 12 applied to prod (2026-03-19) | `schema.prisma` | **HECHO** |
| H6 | ~~**Missing FK: UserFollow.codeId**~~ | ~~RESUELTO~~ — Migration 12 applied to prod (2026-03-19) | `schema.prisma` | **HECHO** |
| H7 | ~~**Scraper test coverage 14%**~~ | ~~RESUELTO~~ — `pipeline/loader.py` y `pipeline/orchestrator.py` ahora tienen 69+ tests (178 total scraper). Cobertura de transaction safety, SAVEPOINT, valid_from, hierarchy hash, source_document dedup, embedding resilience | `scraper/tests/test_loader.py`, `scraper/tests/test_orchestrator.py` | **HECHO** |

### MEDIUM — Debe resolverse en los primeros 1-3 meses

| ID | Problema | Detalle | Archivos | Esfuerzo |
|----|----------|---------|----------|----------|
| M1 | **article-viewer.tsx monolitico** | 738 lineas en un solo componente. Mezcla vigencia, formato, relaciones, notas | `src/components/article-viewer.tsx` | 4-6 horas |
| M2 | ~~**Sin validacion de .env**~~ | ~~RESUELTO (spec 006)~~ — Zod schema en `src/lib/env.ts`, fail-fast al importar | `src/lib/env.ts` | **HECHO** |
| M3 | **Summaries no generados** | Columnas `summary` y `knowledge_path` son NULL en todas las filas. Migration 07 aplicada pero script nunca ejecutado | `scripts/generate-summaries.ts` | 1 hora (ejecucion) |
| M4 | **CIDH no cargado** | Tabla `cidh_cases` vacia. Scraper listo pero nunca ejecutado vs produccion | `scraper/src/scrapers/cidh_scraper.py` | 30 minutos (ejecucion) |
| M5 | **SJF bloqueado** | API de tesis judiciales devuelve 401. Necesita inspeccion manual con Chrome DevTools | `specs/003/research/` | Variable |
| M6 | **Sin email de alertas** | Spec 004 genera notificaciones in-app pero no envia emails. Resend planificado pero no implementado | — | 4-6 horas |
| M7 | **Dual DB stack** | Prisma para queries ORM + raw SQL para pgvector. Dos patrones de acceso a DB coexisten | `src/lib/db.ts`, `src/lib/search.ts`, `src/lib/embeddings.ts` | Aceptado (tradeoff consciente) |
| M8 | **search-results.tsx deprecated** | Componente existe pero ya no se importa (reemplazado por grouped-results.tsx) | `src/components/search-results.tsx` | 5 minutos (borrar) |
| M9 | **Upstash pair validation gap** | Upstash Redis URL y TOKEN validados independientemente como opcionales. Si solo uno esta seteado, `rate-limit.ts` crashea en non-null assertion | `src/lib/env.ts:14-15` | 10 min (`.refine()`) |
| M10 | **NEXTAUTH_SECRET sin longitud minima** | Validado como `z.string().min(1)` — deberia ser `.min(32)` para garantizar entropia | `src/lib/env.ts:7` | 5 min |
| M11 | ~~**N+1 en relation upsert**~~ | ~~RESUELTO~~ — Batch-loaded article ID lookup + executemany | `scraper/src/pipeline/loader.py` | **HECHO** |
| M12 | ~~**Dead code: numerals.py**~~ | ~~RESUELTO~~ — Deleted | — | **HECHO** |
| M13 | **SJF scraper accede a privados** | Usa `HttpClient._rate_limit()` y `._client.post()` — rompe encapsulacion del HttpClient | `scraper/src/scrapers/sjf_scraper.py:161-163` | 30 min |
| M14 | ~~**Missing indexes**~~ | ~~RESUELTO~~ — migration 13 | `schema.prisma` | **HECHO** |
| M15 | ~~**No concurrent scrape protection**~~ | ~~RESUELTO~~ — PostgreSQL advisory lock per code_id in orchestrator | `scraper/src/pipeline/orchestrator.py` | **HECHO** |
| M16 | ~~**Embedding failures crash pipeline**~~ | ~~RESUELTO~~ — 3x retry with backoff, returns None on failure, articles upserted without embeddings. Backfill via `jm-scrape reembed` | `scraper/src/pipeline/embeddings.py` | **HECHO** |
| M17 | ~~**Source document dedup race**~~ | ~~RESUELTO~~ — Unique index on (legal_code_id, checksum), ON CONFLICT upsert | `prisma/schema.prisma`, `loader.py` | **HECHO** |
| M18 | ~~**Notification failures silently lost**~~ | ~~RESUELTO~~ — DLQ table `notification_failures` + retry consumer `POST /api/notifications/retry` with exponential backoff (5 attempts). Wired into CI/CD | `loader.py`, `orchestrator.py`, `src/app/api/notifications/retry/route.ts`, migration 25 | **HECHO** |
| M19 | ~~**CIDH positional column indices**~~ | ~~RESUELTO~~ — Replaced `cells[1]`/`cells[2]` with semantic detection (ficha link search + longest-text heuristic + date pattern scan) | `scraper/src/scrapers/cidh_scraper.py` | **HECHO** |
| M20 | ~~**Embedding cache no cleanup**~~ | ~~RESUELTO~~ — `jm-scrape cleanup-cache --ttl-hours N` CLI command. Runs in CI/CD post-scrape | `scraper/src/cli.py`, `.github/workflows/scrape.yml` | **HECHO** |
| M21 | ~~**All scraper tests mocked**~~ | ~~RESUELTO~~ — 8 integration tests against real PostgreSQL + pgvector via Docker Compose. Covers ON CONFLICT, SAVEPOINT, vector cast, source_document dedup, version dedup, advisory locks | `scraper/tests/integration/test_loader_db.py` | **HECHO** |
| M22 | **Scanned PDFs need Tesseract** | Some BC reglamentos are scanned image PDFs (no text layer). OCR fallback via PyMuPDF+Tesseract implemented but requires `apt install tesseract-ocr tesseract-ocr-spa` on server | `scraper/src/parsers/pdf_extractor.py`, `docs/SERVER_OPS.md` | 5 min (server install) |

### LOW — Nice to have, resolver cuando haya tiempo

| ID | Problema | Detalle | Archivos | Esfuerzo |
|----|----------|---------|----------|----------|
| L1 | **Sin Docker** | No hay Dockerfile ni docker-compose para desarrollo local | — | 4-8 horas |
| L2 | **Sin CONTRIBUTING.md** | No hay guia para contribuidores | — | 2 horas |
| L3 | **Sin CHANGELOG.md** | No hay registro de cambios | — | 1 hora (setup) |
| L4 | **Sin scraper README** | El directorio `scraper/` no tiene README propio | `scraper/` | 1 hora |
| L5 | **L1 cache no compartido** | Cache in-memory de embeddings se pierde en cold starts de serverless. Cada instancia tiene su propio cache | `src/lib/embeddings.ts` | Aceptado (L2 Postgres compensa) |
| L6 | **Sin admin panel** | No hay dashboard para monitorear usuarios, scraping, errores | — | 16-24 horas |
| L7 | ~~**Sin indice HNSW**~~ | ~~RESUELTO~~ — Indice HNSW creado (migracion 16). Query optimizado para ANN search con post-filtro en TypeScript | `src/lib/search.ts` | **HECHO** |
| L8 | ~~**Sin password reset**~~ | ~~RESUELTO~~ — Token-based flow (1h TTL, bcrypt 12, transaccional) | `src/app/api/auth/forgot-password/`, `reset-password/` | **HECHO** |
| L9 | ~~**Sin OAuth**~~ | ~~RESUELTO~~ — Google OAuth implemented (migration 24, conditional on env vars) | `src/components/oauth-buttons.tsx` | **HECHO** |
| L10 | ~~**Sin onboarding**~~ | ~~RESUELTO~~ — 3-step OnboardingWizard (practice areas → follow laws → create case) | `src/components/onboarding-wizard.tsx` | **HECHO** |
| L11 | **Types stale** | `src/types/index.ts` aun define GraphNode, GraphEdge, GraphStats (grafo eliminado) | `src/types/index.ts` | 15 minutos |

---

## Observaciones de seguridad

### Controles positivos

| Control | Detalle | Archivo |
|---------|---------|---------|
| Password hashing | bcrypt con 12 rounds | `src/app/api/auth/register/route.ts` |
| HSTS | max-age=63072000 (2 anos) + includeSubDomains + preload | `next.config.ts` |
| X-Frame-Options | DENY (previene clickjacking) | `next.config.ts` |
| Stripe webhook verification | `stripe.webhooks.constructEvent()` con firma | `src/app/api/stripe/webhook/route.ts` |
| Rate limiting distribuido | Upstash Redis sliding window, fallback in-memory | `src/lib/rate-limit.ts` |
| Route protection | Middleware redirige `/app/*` sin JWT a login | `src/middleware.ts` |
| Permissions-Policy | Deshabilita camera, microphone, geolocation | `next.config.ts` |
| CSP | Restrictivo excepto unsafe-inline (ver abajo) | `next.config.ts` |

### Areas de mejora

| Observacion | Severidad | Detalle | Archivo |
|-------------|----------|---------|---------|
| Upstash pair validation | Media | URL y TOKEN validados independientemente — si solo uno esta seteado, rate limiter crashea | `src/lib/env.ts:14-15` |
| NEXTAUTH_SECRET length | Media | Validado como `.min(1)`, deberia ser `.min(32)` para entropia | `src/lib/env.ts:7` |
| CSP `unsafe-inline` | Baja | `script-src` y `style-src` permiten inline. Tipico de Next.js/Tailwind pero reduce proteccion XSS | `next.config.ts:39-40` |
| Sin CORS explicito | Info | Depende del same-origin default de Next.js. Adecuado para SPA, pero no documentado | — |
| ~~Sin validacion de .env~~ | ~~Media~~ | ~~RESUELTO — Zod schema en `src/lib/env.ts`~~ | `src/lib/env.ts` |
| JWT no revocable | Baja | JWT stateless — no se puede cerrar sesion inmediatamente (debe expirar). Tradeoff aceptado | `src/lib/auth.ts` |

---

## Riesgos de escalabilidad

| Riesgo | Umbral | Impacto | Mitigacion |
|--------|--------|---------|-----------|
| **Upstash free tier** | 500K cmds/mes (~120 usuarios) | Empieza a costar (centavos) | Upgrade automatico, costo negligible |
| ~~**pgvector brute-force**~~ | ~~RESUELTO~~ | ~~HNSW index created (migration 16, applied to prod)~~ | **HECHO** |
| **Hetzner 80GB SSD** | Expansion multi-estado (~5x datos) | Upgrade a CPX31 (160GB) | Monitorear uso de disco |
| **L1 cache serverless** | Alta concurrencia | Cada instancia tiene cache frio | L2 Postgres compensa; L1 es best-effort |
| **Embedding cache size** | Muchos queries unicos | Tabla embedding_cache crece | Cleanup periodico (funcion `cleanupEmbeddingCache()` existe) |

---

## Bugs activos (2026-03-20)

| ID | Bug | Detalle | Archivos | Severidad |
|----|-----|---------|----------|-----------|
| B1 | **Google OAuth falla post-consent** | Login con Google falla despues de que el usuario acepta los terminos de Google. El callback de NextAuth no completa el flujo. Posibles causas: (1) `NEXTAUTH_URL` no coincide con la redirect URI configurada en Google Cloud Console, (2) falta configurar authorized redirect URI `https://neonomos.com.mx/api/auth/callback/google` en Google Console, (3) el signIn callback en `auth.ts:66-100` falla al crear/buscar usuario en DB (error silenciado) | `src/lib/auth.ts` (signIn callback), `src/components/oauth-buttons.tsx`, Google Cloud Console config | **HIGH** |
| B2 | **Signup falla — password validation debil** | El registro de usuario nuevo falla. La validacion de password solo exige 8 chars minimo (`src/app/api/auth/register/route.ts:11`). Debe exigir password robusto: mayuscula, minuscula, numero, y caracter especial. Ademas, el error de signup puede estar relacionado con: (1) RESEND_API_KEY no configurada (verification email falla silenciosamente), (2) tabla `email_verifications` o campo `email_verified` faltante (ya resuelto con migraciones) | `src/app/api/auth/register/route.ts` (Zod schema linea 9-12), `src/app/auth/register/page.tsx` (frontend validation linea 37-40) | **HIGH** |

---

## Features faltantes (producto)

| Feature | Impacto en UX | Estado |
|---------|--------------|--------|
| Email de alertas de reforma | Usuarios no reciben email cuando cambia una ley que siguen | Planificado (Resend), spec 004 T7 |
| Dashboard de admin | Sin visibilidad de metricas de uso, errores, scraping | No planificado |
| ~~Password reset~~ | ~~RESUELTO~~ | Token-based, forgot-password + reset-password pages |
| ~~OAuth (Google)~~ | ~~RESUELTO~~ | Google OAuth conditional (migration 24) |
| ~~Onboarding / tour~~ | ~~RESUELTO~~ | OnboardingWizard, 3 steps, localStorage tracking |
| Jurisprudencia visible | Tablas vacias (jurisprudence, cidh_cases) — UI usa placeholders | CIDH scraper listo, SJF bloqueado |

---

## Staleness del README

**Estado**: Docs actualizado (2026-03-17). Conteos verificados:

| Concepto | Docs dicen | Real | Estado |
|----------|-----------|------|--------|
| Modelos Prisma | 37 | 37 | OK |
| Migraciones | 26 | 26 | OK |
| Scraper unit tests | 178 | 178 | OK |
| Scraper integration tests | 8 | 8 | OK |
