# Neonomos — Roadmap

---

## Estado actual de specs

| Spec | Nombre | Estado | Pendiente |
|------|--------|--------|-----------|
| 001 | Research Workspace | Core completo | Testing manual (T3.1-T3.10) |
| 002 | Article View Redesign | Core completo | Ejecutar generate-summaries (T4.2-T4.3), testing manual (T5.1-T5.11) |
| 003 | Jurisprudence Scraper | CIDH + SJF implementado | **SJF bloqueado** (API 401), testing CIDH (T3.3-T3.4), frontend (T6), produccion (T7) |
| 004 | Reform Alerts | Core + integracion | Email via Resend (T7.1-T7.6), testing manual (T8.1-T8.8) |
| 005 | Exact Article Lookup | Core + UI completo | Unit tests opcionales (T1.3), testing manual (T5.1-T5.8) |
| 006 | Production Hardening | **Completo** | 22 fixes aplicados (C1-C5, H1-H10, M1-M3, M5, M8-M10) + scraper hardening (advisory locks, embedding resilience, notification DLQ, CI/CD retry/validation) |
| 007 | Export Research (PDF) | **Completo** | One-click PDF export de expedientes, 8 tests |
| 008 | Practice Areas | **Completo** | Dashboard filter chips por materia, 22 tests |

---

## Prioridades inmediatas (pre-launch)

Tareas que deben completarse antes de tener el primer usuario real.

1. ~~**Aplicar migraciones 07-11 + 19 en produccion**~~ **HECHO** (2026-03-19)
   - All 26 migrations (00-25) now applied to production
   - 18 were already applied manually; registered via `prisma migrate resolve`
   - 2 remaining (20_operational_hardening, 25_scraper_hardening) applied via `prisma migrate deploy`

2. **Ejecutar `scripts/generate-summaries.ts`**
   - Primero con 5 articulos de prueba, validar output
   - Luego pipeline completo para todos los articulos
   - Requiere: DB con migracion 07 + `OPENAI_API_KEY`

3. **Scrape completo de produccion** — EN PROGRESO (2026-03-19)
   - Pipeline validado end-to-end con `ley_amnistia_bc` (11 arts, embeddings, cross-refs, 8.5s)
   - Fixed: regex catastrophic backtracking in cross_references.py, advisory lock blocking, 7 zombie DB connections
   - **BC scrape launched** on Hetzner in tmux session `scrape` (2026-03-19 ~23:37 UTC)
     - Scraper uploaded to `~/scraper/` with venv at `~/scraper/.venv/`
     - Env vars passed inline (DATABASE_URL localhost + OPENAI_API_KEY)
     - Log: `~/scrape_bc_*.log`
     - Monitor: `ssh neonomos@YOUR_SERVER_IP "tmux attach -t scrape"`
   - Pendiente: `jm-scrape run --jurisdiction federal --full` (317 leyes) after BC completes

4. **Primer ciclo de deteccion de cambios**
   - `jm-scrape check` para validar que detecta cambios en PDFs
   - Verificar que genera notificaciones para usuarios con follows

5. **Testing manual de specs 001, 002, 004, 005**
   - Requiere app corriendo con DB poblada
   - Cubrir flujos criticos de cada spec

6. **Remover dependencias muertas**
   - `npm uninstall d3-force @types/d3-force @testing-library/jest-dom`

7. ~~**Fixes de v2 audit (P0)**~~ **HECHO**
   - ~~Add try-catch to DELETE /api/follows~~ — **HECHO** (+ console.error)
   - ~~Add `.refine()` for Upstash both-or-nothing validation~~ — **HECHO** (spec 009)
   - ~~Validate NEXTAUTH_SECRET length `.min(32)`~~ — **HECHO**
   - ~~Delete dead `scraper/src/parsers/numerals.py`~~ — **HECHO** (spec 009)

8. ~~**Migraciones de integridad (P1)**~~ **HECHO** (migrations 12-13, spec 009)
   - ~~Add FK: `Article.codeId` → `LegalCode.id`~~
   - ~~Add FK: `UserFollow.codeId` → `LegalCode.id`~~
   - ~~Add indexes on `ScrapeRun.status`, `ArticleRelation.relationType`~~

9. ~~**Fix scraper issues (P1)**~~ **HECHO**
   - ~~Fix SJF scraper to use public HttpClient methods~~ — Ya era correcto (audit outdated)
   - ~~Batch relation upsert SELECTs (fix N+1)~~ — **HECHO** (executemany + ON CONFLICT DO NOTHING)
   - ~~Batch semantic relations SELECTs (fix N+1)~~ — **HECHO** (executemany + ON CONFLICT DO NOTHING)

10. **Primer usuario real con feedback**
    - Objetivo: identificar fricciones de UX antes de launch publico

---

## Corto plazo (1-3 meses post-launch)

| Tarea | Complejidad | Dependencia |
|-------|------------|-------------|
| ~~Email de alertas (Resend)~~ | ~~Media~~ | ~~**PARCIAL** — Resend integrado (`src/lib/email.ts`), verificacion + password reset usan Resend. Pendiente: alertas de reforma via email~~ |
| ~~Tests para `pipeline/loader.py`~~ | ~~Alta~~ | **RESUELTO** — 45 unit tests + 8 integration tests (real PostgreSQL + pgvector via Docker Compose) |
| ~~Tests para `pipeline/orchestrator.py`~~ | ~~Media~~ | **RESUELTO** — 21 tests (atomic commit, rollback, separate fail conn) |
| ~~Inspeccionar SJF con DevTools~~ | ~~Baja~~ | ~~**RESUELTO** — SJF scraper expandido (8 epocas, ~74K tesis, batch, incremental)~~ |
| Ejecutar CIDH scraper vs produccion | Baja | Migration 09 aplicada |
| ~~CI/CD pipeline~~ | ~~Media~~ | ~~**HECHO** (spec 006, GitHub Actions)~~ |
| ~~Validacion de `.env` al arrancar~~ | ~~Baja~~ | ~~**HECHO** (spec 006, Zod en `src/lib/env.ts`)~~ |
| ~~Actualizar README~~ | ~~Baja~~ | ~~**HECHO** (actualizado con 24 modelos, 12 migraciones, 34 rutas)~~ |

---

## Mediano plazo (3-6 meses)

| Tarea | Complejidad | Beneficio |
|-------|------------|-----------|
| ~~Indice HNSW para pgvector~~ | ~~Baja~~ | **RESUELTO** — Indice HNSW creado (migracion 16), query optimizado para ANN search |
| Buscador contextual (seleccionar texto → buscar) | Media | UX improvement |
| ~~Scraper programado (cron semanal)~~ | ~~Baja~~ | **RESUELTO** — GitHub Actions cron (Sun 6am UTC) + manual dispatch |
| Dashboard de admin | Media | Monitoreo de usuarios y scraping |
| Split de `article-viewer.tsx` (738 lineas) | Media | Mantenibilidad |
| Docker setup para desarrollo | Media | Onboarding de contributors |
| ~~Password reset flow~~ | ~~Baja~~ | ~~**HECHO** (token-based, 1h TTL, bcrypt 12)~~ |
| OAuth providers (Google) | Baja | Reduccion de friccion en registro |

---

## Aplazado / eliminado

### Aplazado (post datos reales)
- **Pineo multi-ley**: Fase premium, despues de 3+ meses de datos versionados
- **Buscador contextual**: Post 10 usuarios activos

### Eliminado de la vision
- Expansion multi-estado inmediata
- API publica / marketplace
- NLP avanzado / motor de impacto normativo
- Visualizacion de grafo normativo (codigo ya eliminado)

---

## Principios de decision

1. **El moat se construye con tiempo y datos**, no con features
2. **No construir UI sobre datos vacios**
3. Priorizar infra que **acumula valor temporal** (versionado, decretos, historial)
4. Features de **consumo** (pineo, anotaciones) van despues de features de **produccion** (scraping, deteccion de cambios)
5. **Spec-driven**: cada feature tiene SPEC.md + AUDIT.md + TASKS.md

---

## Blockers activos

| Blocker | Impacto | Resolucion |
|---------|---------|-----------|
| ~~SJF API 401~~ | ~~Spec 003 bloqueado~~ | **RESUELTO** — SJF scraper expandido (8 epocas, ~74K tesis, modo incremental, batch processing) |
| Summaries no generados | Spec 002 sin datos visibles | Ejecutar `generate-summaries.ts` |
| CIDH no ejecutado vs prod | Tabla cidh_cases vacia | Ejecutar `jm-scrape cidh` post migracion 09 |
| ~~Missing FKs (Article.codeId, UserFollow.codeId)~~ | ~~Datos huerfanos posibles~~ | **RESUELTO** — Migracion 12 (spec 009) |
| ~~Scraper test coverage 14%~~ | ~~`pipeline/loader.py` sin tests~~ | **RESUELTO** — 69+ tests para loader.py + orchestrator.py (178 total scraper) |
| ~~DELETE /follows sin try-catch~~ | ~~Prisma deleteMany failure unhandled~~ | **RESUELTO** (+ console.error logging) |
| **RESEND_API_KEY** no configurada | Emails de verificacion y password reset solo a consola | Configurar en Vercel + verificar dominio en Resend |
| ~~**Migration 18** no aplicada~~ | ~~email_verifications tabla no existe en prod~~ | **RESUELTO** — All 26 migrations applied (2026-03-19) |
