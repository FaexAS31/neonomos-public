# TASKS 009 — Data Foundation

## Fase 0 — Preparacion

- [x] **T0.1** Verificar que no existen articulos huerfanos antes de agregar FKs
  - PASS — 0 orphans. 23,365 articles, 256 legal_codes.

- [x] **T0.2** Verificar estado actual de tablas de jurisprudencia
  - jurisprudence: 0, cidh_cases: 0 (empty, tables created by migration 09)

- [x] **T0.3** Verificar que `scripts/generate-summaries.ts` compila y tiene las dependencias correctas
  - Compiles OK. Requires OPENAI_API_KEY at runtime.

---

## Fase 1 — Integridad de datos (Migraciones)

- [x] **T1.1** Crear migracion `12_foreign_key_constraints`
  - FK `articles.code_id` → `legal_codes.id` (ON DELETE RESTRICT)
  - FK `reform_decrees.code_id` → `legal_codes.id` (ON DELETE RESTRICT)
  - FK `user_follows.code_id` → `legal_codes.id` (ON DELETE CASCADE)
  - Incluir orphan check guard (`DO $$ ... RAISE EXCEPTION ...`)
  - Dependencias: T0.1

- [x] **T1.2** Crear migracion `13_missing_indexes`
  - `CREATE INDEX idx_scrape_runs_status ON scrape_runs(status)`
  - `CREATE INDEX idx_article_relations_relation_type ON article_relations(relation_type)`

- [x] **T1.3** Actualizar `prisma/schema.prisma`
  - Agregar `legalCode LegalCode @relation(...)` en Article con `onDelete: Restrict`
  - Agregar `legalCode LegalCode @relation(...)` en ReformDecree con `onDelete: Restrict`
  - Agregar `legalCode LegalCode @relation(...)` en UserFollow con `onDelete: Cascade`
  - Agregar `articles`, `follows` relations en LegalCode
  - Agregar `@db.VarChar(50)` annotations on codeId fields
  - Agregar `@@index([status])` en ScrapeRun, `@@index([relationType])` en ArticleRelation
  - Dependencias: T1.1, T1.2

- [x] **T1.4** Ejecutar `npx prisma generate` y verificar compilacion
  - Dependencias: T1.3

- [x] **T1.5** Ejecutar migraciones contra base de datos
  - Fixed UUID→TEXT type mismatch in migrations 08 and 09 (DB uses TEXT for all IDs)
  - All 6 migrations applied: 08-13
  - Dependencias: T1.4

---

## Fase 2 — Bug fixes criticos

- [x] **T2.1** Fix DELETE /follows — agregar try-catch
  - Archivo: `src/app/api/follows/route.ts`
  - Envolver `deleteMany` en try-catch
  - Retornar 404 si `result.count === 0`
  - Retornar 500 en catch con mensaje en espanol

- [x] **T2.2** Fix double-cast en articulos/[id]
  - Archivo: `src/app/api/articulos/[id]/route.ts`
  - Crear funcion `validateKnowledgePath(data: unknown): KnowledgePath | null`
  - Reemplazar `as unknown as KnowledgePath` con llamada a validador
  - Type guard basico sin dependencia de zod (evitar overhead)

- [x] **T2.3** Fix Upstash env validation
  - Archivo: `src/lib/env.ts`
  - Agregar `.refine()` al schema de zod
  - Condicion: ambas variables set O ambas unset
  - Mensaje de error claro

- [x] **T2.4** Verificar que `npm run build` pasa despues de fixes
  - Build: OK. 51 tests pass.
  - Dependencias: T2.1, T2.2, T2.3

---

## Fase 3 — Carga de jurisprudencia SJF

- [x] **T3.1** Ejecutar scraper SJF en modo dry-run
  - Fixed 3 bugs: HttpClient.post() missing, _rate_limit error, comma-split for --materia
  - Dry-run OK: 10 tesis scraped from Penal (63,171 available)

- [ ] **T3.2** Ejecutar carga real SJF (batch 1 — Penal + Civil)
  - IN PROGRESS: scraping Penal (~1200 tesis so far at page 60/250)
  - Dependencias: T1.5, T3.1

- [ ] **T3.3** Ejecutar carga SJF (batch 2 — Constitucional + Laboral + Administrativo)
  ```bash
  jm-scrape sjf --materias Constitucional,Laboral,Administrativo --max-tesis 5000
  ```
  - Dependencias: T3.2

- [ ] **T3.4** Validar datos SJF
  ```sql
  SELECT tipo, COUNT(*) FROM jurisprudence GROUP BY tipo;
  SELECT COUNT(*) FROM jurisprudence WHERE embedding IS NOT NULL;
  SELECT COUNT(*) FROM jurisprudence WHERE content_hash IS NOT NULL;
  ```
  - Minimo: 1000 tesis, >90% con embedding
  - Dependencias: T3.3

---

## Fase 4 — Carga de jurisprudencia CIDH

- [x] **T4.1** Ejecutar scraper CIDH en modo dry-run
  - Rewrote HTML parser for actual corteidh.or.cr page structure
  - 13 new tests added. Dry-run: 15 México cases found.

- [x] **T4.2** Ejecutar carga real CIDH (México)
  - 15 cases inserted (Campo Algodonero, Radilla Pacheco, etc.)

- [x] **T4.3** Ampliar CIDH a todos los paises
  - 312 cases across 21 countries (297 new + 15 unchanged)
  - Fixed CLI to support `--country all` and pipeline/scraper to pass None filter

- [ ] **T4.4** Validar datos CIDH
  - Embeddings skipped (no OPENAI_API_KEY). 312 cases, 0 errors.
  - Pending: embeddings when OPENAI_API_KEY available

---

## Fase 5 — Generacion de resumenes y knowledge paths

- [ ] **T5.1** Revisar y validar `scripts/generate-summaries.ts`
  - Verificar que el script maneja errores por articulo (no aborta todo el batch)
  - Verificar rate limiting contra OpenAI
  - Verificar formato de output (summary TEXT, knowledgePath JSONB)

- [ ] **T5.2** Ejecutar generacion en batch pequeno (50 articulos)
  ```bash
  npx tsx scripts/generate-summaries.ts --limit 50 --offset 0
  ```
  - Validar calidad de resumenes manualmente (revisar 5-10)
  - Validar estructura de knowledgePath JSON

- [ ] **T5.3** Ejecutar generacion completa
  ```bash
  npx tsx scripts/generate-summaries.ts
  ```
  - Monitorear progreso y costo OpenAI
  - Tiempo estimado: 2-4 horas para 6500 articulos
  - Dependencias: T5.2

- [ ] **T5.4** Validar cobertura post-generacion
  ```sql
  SELECT COUNT(*) FROM articles WHERE summary IS NOT NULL;
  SELECT COUNT(*) FROM articles WHERE knowledge_path IS NOT NULL
    AND knowledge_path::text != 'null';
  ```
  - Objetivo: >95% de articulos con summary y knowledge_path
  - Dependencias: T5.3

- [ ] **T5.5** Verificar que ArticleSummary y GuidedKnowledgePath renderizan correctamente
  - Abrir 5 articulos distintos en el browser
  - Verificar que el summary aparece en la caja azul colapsable
  - Verificar que los 4 pasos del knowledge path muestran contenido
  - Dependencias: T5.4

---

## Fase 6 — Limpieza de codigo muerto

- [x] **T6.1** Eliminar `scraper/src/parsers/numerals.py`
  - Verificado: ningun archivo lo importa
  - Eliminado

- [x] **T6.2** Desinstalar `@testing-library/jest-dom`
  - Desinstalado. 51 tests pasan.

- [x] **T6.3** Actualizar MEMORY.md
  - Eliminar referencia a "stale GraphNode/GraphEdge types" (ya limpiados)
  - Eliminar referencia a "d3-force, @types/d3-force" (ya desinstalados)
  - Actualizar "Dead deps" a solo mencionar lo que quede pendiente

- [x] **T6.4** Verificar build final
  ```bash
  npm run build && npm test
  ```
  - Dependencias: T6.1, T6.2, T6.3

---

## Fase 7 — Validacion integral

- [ ] **T7.1** Ejecutar suite completa de tests
  ```bash
  npm test && cd scraper && pytest
  ```

- [ ] **T7.2** Validar criterios de exito
  - `SELECT COUNT(*) FROM jurisprudence` > 1000
  - `SELECT COUNT(*) FROM cidh_cases` > 50
  - `SELECT COUNT(*) FROM articles WHERE summary IS NOT NULL` > 6000
  - Zero orphans en articles
  - DELETE /follows retorna error apropiado en falla
  - No `as unknown as` casts en API routes
  - `numerals.py` eliminado
  - `@testing-library/jest-dom` desinstalado

- [ ] **T7.3** Documentar estado final en AUDIT.md
  - Dependencias: T7.1, T7.2

---

## Orden de implementacion

```
T0.1-T0.3 (verificacion)
    ↓
T1.1-T1.5 (migraciones FK + indexes)
    ↓
T2.1-T2.4 (bug fixes)  ←  paralelo con  →  T6.1-T6.3 (limpieza)
    ↓
T3.1-T3.4 (SJF load)  ←  paralelo con  →  T4.1-T4.4 (CIDH load)
    ↓
T5.1-T5.5 (summary generation)
    ↓
T6.4 + T7.1-T7.3 (validacion final)
```

## Estimacion

- Fase 0: 30 min
- Fase 1: 2 horas (migraciones + schema update + deploy)
- Fase 2: 1 hora (3 bug fixes + build verification)
- Fase 3: 4-6 horas (SJF scraping + embedding generation)
- Fase 4: 2-3 horas (CIDH scraping)
- Fase 5: 4-6 horas (summary generation, mostly waiting)
- Fase 6: 30 min (cleanup)
- Fase 7: 1 hora (validation)

**Total: ~15-20 horas** (mucho tiempo de espera en generacion de embeddings/resumenes)
