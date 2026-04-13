# TASKS 010 — Knowledge Graph Foundation

## Dependencia

Spec 009 (Data Foundation) debe estar completada antes de iniciar.

---

## Fase 0 — Prerequisitos

- [x] **T0.1** Verificar que spec 009 esta completada (parcial: juris loaded, summaries BLOCKED on API key)
- [x] **T0.2** HNSW index creado en migration 16

---

## Fase 1 — Schema y migracion

- [x] **T1.1** Crear migracion `16_knowledge_graph` (nota: fue 16, no 14 — migraciones 14-15 fueron FTS y data integrity)
  - 5 tablas: legal_topics, legal_concepts, legal_guides, concept_articles, concept_jurisprudence
  - HNSW index en articles.embedding
  - Todos los PKs/FKs como TEXT (match Prisma String @id convention)

- [x] **T1.2** Actualizar `prisma/schema.prisma` — 5 modelos + relaciones en Article y Jurisprudence

- [x] **T1.3** `npx prisma generate` — OK, 0 errores TS, 0 lint

- [x] **T1.4** `npx prisma migrate deploy` — aplicada exitosamente (2026-03-13)

---

## Fase 2 — Tipos TypeScript

- [x] **T2.1** Crear `src/types/knowledge.ts`
  - LegalConceptSummary, LegalConceptDetail, ConceptArticleLink, ConceptJurisprudenceLink
  - LegalTopicNode, LegalGuideData, GuideSection
  - Re-exportados desde `src/types/index.ts`

---

## Fase 3 — Seed de taxonomia de temas

- [x] **T3.1** Crear script `scripts/seed-topics.ts`
  - 11 areas × 3-5 subtemas = 53 topics
  - Idempotente: ON CONFLICT (slug) DO UPDATE
  - SSL fix para Supabase (uselibpqcompat=true)

- [x] **T3.2** Ejecutar seed: 53 rows en legal_topics (2026-03-13)

---

## Fase 4 — Linking jurisprudencia ↔ articulos

- [x] **T4.1** `scraper/src/pipeline/juris_linker.py` ya existe (spec 009)
- [x] **T4.2** CLI command `jm-scrape link-juris` ya existe
- [ ] **T4.3** Ejecutar linking — **BLOCKED on OPENAI_API_KEY** (necesita embeddings)
- [ ] **T4.4** Validar linking

---

## Fase 5 — Extraccion de conceptos

- [ ] **T5.1** Crear script `scripts/extract-concepts.ts` — **BLOCKED on OPENAI_API_KEY**
- [ ] **T5.2** Ejecutar extraccion batch pequeño
- [ ] **T5.3** Ejecutar extraccion completa
- [ ] **T5.4** Validar conceptos

---

## Fase 6 — Clasificacion de conceptos en temas

- [ ] **T6.1** Agregar clasificacion al script de extraccion — **BLOCKED on OPENAI_API_KEY**
- [ ] **T6.2** Ejecutar clasificacion
- [ ] **T6.3** Validar clasificacion

---

## Fase 7 — Generacion de guias

- [ ] **T7.1** Crear script `scripts/generate-guides.ts` — **BLOCKED on OPENAI_API_KEY**
- [ ] **T7.2** Ejecutar batch pequeño
- [ ] **T7.3** Ejecutar generacion completa
- [ ] **T7.4** Revisar y publicar guias

---

## Fase 8 — APIs

- [x] **T8.1** `src/app/api/conceptos/route.ts` — GET con filtros: topicId, practiceArea, q, page, limit
- [x] **T8.2** `src/app/api/conceptos/[slug]/route.ts` — detalle + articulos + juris + relacionados
- [x] **T8.3** `src/app/api/temas/route.ts` — arbol jerarquico, cache 5min
- [x] **T8.4** `src/app/api/temas/[slug]/route.ts` — detalle + conceptos + guia
- [x] **T8.5** `src/app/api/guias/[slug]/route.ts` — guia completa (solo published)

---

## Fase 8b — Frontend pages (adelantado de Spec 012)

- [x] **T8b.1** `/app/temas` — grid de 11 areas con subtemas, counts
- [x] **T8b.2** `/app/temas/[slug]` — detalle con breadcrumbs, subtemas, conceptos, guia, empty states
- [x] **T8b.3** `/app/conceptos/[slug]` — definicion, articulos vinculados, jurisprudencia, relacionados
- [x] **T8b.4** `/app/guias/[slug]` — TOC, contenido markdown, secciones, refs a articulos
- [x] **T8b.5** Header nav — "Temas" con BookOpen icon entre Jurisprudencia y Mi cuenta

---

## Fase 9 — Linking concepto ↔ jurisprudencia

- [ ] **T9.1** Linking semantico conceptos → jurisprudencia — **BLOCKED on OPENAI_API_KEY**
- [ ] **T9.2** Ejecutar linking
- [ ] **T9.3** Validar

---

## Fase 10 — Validacion integral

- [ ] **T10.1** Ejecutar tests — parcial: 51 vitest passing, 0 errores TS
- [ ] **T10.2** Validar criterios de exito (pendiente data population)
- [ ] **T10.3** Documentar en AUDIT.md

---

## Resumen de progreso (2026-03-13)

**Completado**: Fases 1, 2, 3, 8, 8b (schema, types, seed, APIs, frontend)
**Bloqueado**: Fases 4-7, 9 (requieren OPENAI_API_KEY para embeddings/extraction/generation)
**Pendiente**: Fase 10 (validacion integral despues de data population)
