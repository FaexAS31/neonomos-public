# TASKS 011 — AI Integration

## Dependencias

- Spec 009 (Data Foundation) completada
- Spec 010 (Knowledge Graph) completada

---

## Fase 0 — Prerequisitos

- [ ] **T0.1** Verificar que jurisprudencia esta vinculada a articulos
  ```sql
  SELECT COUNT(*) FROM article_jurisprudence;  -- debe ser > 3000
  SELECT COUNT(*) FROM legal_concepts;         -- debe ser > 500
  ```

- [ ] **T0.2** Verificar presupuesto OpenAI disponible para streaming
  - GPT-4o-mini: ~$0.15/1M input tokens, ~$0.60/1M output tokens
  - Estimacion: 100 explicaciones/dia × ~2K tokens = ~$0.15/dia

---

## Fase 1 — Schema y migracion

- [ ] **T1.1** Crear migracion `15_ai_integration`
  - Tabla `article_explanations`: id, article_id (FK CASCADE), mode, content, model, token_count, created_at. UNIQUE(article_id, mode)
  - Tabla `jurisprudence_summaries`: id, jurisprudence_id (FK CASCADE UNIQUE), content, model, created_at
  - Columna `search_vector tsvector` en articles
  - Poblar search_vector: `UPDATE articles SET search_vector = to_tsvector('spanish', ...)`
  - GIN index en search_vector
  - Trigger para mantener search_vector actualizado en INSERT/UPDATE

- [ ] **T1.2** Actualizar `prisma/schema.prisma`
  - Modelo ArticleExplanation
  - Modelo JurisprudenceSummary
  - Campo `searchVector` en Article (Unsupported("tsvector")?)
  - Relacion Article → ArticleExplanation[]
  - Relacion Jurisprudence → JurisprudenceSummary (optional 1:1)
  - Dependencias: T1.1

- [ ] **T1.3** `npx prisma generate` y verificar build
  - Dependencias: T1.2

- [ ] **T1.4** Ejecutar migracion
  - Dependencias: T1.3

---

## Fase 2 — Utilidades AI compartidas

- [ ] **T2.1** Crear `src/lib/ai-prompts.ts`
  - Exportar constantes de prompts: EXPLAIN_PROMPT, SIMPLIFY_PROMPT, PRACTICAL_PROMPT, FOLLOWUP_PROMPT
  - Exportar JURIS_SUMMARY_PROMPT, JURIS_IMPLICATIONS_PROMPT
  - Funcion `buildExplainPrompt(article, relations, jurisprudence, mode, question?)`
  - Funcion `buildJurisSummaryPrompt(tesis, mode)`

- [ ] **T2.2** Crear `src/lib/ai-stream.ts`
  - Funcion `createAIStream(prompt, model?)`: Retorna ReadableStream con SSE format
  - Manejo de errores: catch OpenAI errors, emit error event
  - Token counting (approximate) para tracking
  - Modelo default: gpt-4o-mini
  - Lazy OpenAI client (reusar patron de embeddings.ts)

---

## Fase 3 — Explicacion de articulos

- [ ] **T3.1** Crear `src/app/api/articulos/[id]/explicar/route.ts`
  - POST handler
  - Auth: requireAuth con requireSubscription: true
  - Rate limit: 5 req/min (key: `explain`)
  - Body: `{ mode: "explain" | "simplify" | "practical" | "followup", question?: string }`
  - Zod validation
  - Cache check: si ArticleExplanation existe para (articleId, mode) y mode != "followup", retornar de cache
  - Si no cached: cargar articulo + relaciones + jurisprudencia vinculada
  - Construir prompt con contexto
  - Stream respuesta
  - Guardar en cache despues de completar (fire-and-forget para no bloquear stream)
  - Dependencias: T2.1, T2.2

- [ ] **T3.2** Crear `src/components/article-explainer.tsx`
  - useReducer: idle → loading → streaming → done → error
  - Tabs: Explicar | Simplificar | Practica
  - Area de streaming con cursor parpadeante
  - Input de followup (solo visible en estado done)
  - Boton de collapse/expand
  - Fetch con ReadableStream reader para SSE parsing
  - Dependencias: T3.1

- [ ] **T3.3** Integrar ArticleExplainer en ArticleViewer
  - Agregar entre ArticleSummary y content section
  - Collapsible por default (no ocupa espacio hasta que el usuario lo abre)
  - Pasar articleId como prop
  - Dependencias: T3.2

- [ ] **T3.4** Test manual de explicacion
  - Probar con 5 articulos de distintas leyes
  - Verificar streaming, cache, followup, rate limit
  - Dependencias: T3.3

---

## Fase 4 — Resumen de jurisprudencia

- [ ] **T4.1** Crear `src/app/api/jurisprudencia/[id]/resumir/route.ts`
  - POST handler
  - Auth: requireAuth
  - Rate limit: 5 req/min (key: `juris-summary`)
  - Body: `{ mode: "summary" | "implications" }`
  - Cache check contra jurisprudence_summaries
  - Stream respuesta
  - Guardar en cache
  - Dependencias: T2.1, T2.2

- [ ] **T4.2** Test manual de resumen de jurisprudencia
  - Probar con 5 tesis distintas
  - Verificar que el resumen es claro y util
  - Dependencias: T4.1

---

## Fase 5 — Busqueda hibrida

- [ ] **T5.1** Verificar que search_vector esta poblado
  ```sql
  SELECT COUNT(*) FROM articles WHERE search_vector IS NOT NULL;
  -- Debe ser = total de articulos
  ```
  - Dependencias: T1.4

- [ ] **T5.2** Modificar `src/lib/search.ts`
  - Agregar funcion `hybridSearch(query, queryEmbedding, options)`
  - Implementar CTE: semantic + keyword + combined scoring
  - Pesos: 70% semantic, 30% keyword
  - Threshold: combined_score >= 0.3
  - Agregar funcion `classifyQuery(query)` para detectar tipo de query
  - Dependencias: T5.1

- [ ] **T5.3** Agregar busqueda de conceptos a search.ts
  - Funcion `searchConcepts(queryEmbedding, limit)`: busqueda semantica contra legal_concepts.embedding
  - Threshold: 0.5
  - Limit: 5 conceptos
  - Dependencias: T5.2

- [ ] **T5.4** Modificar `src/app/api/buscar/route.ts`
  - Usar classifyQuery para determinar modo
  - Llamar hybridSearch en lugar de semanticSearch
  - Agregar conceptos al response: `{ articles, concepts, query, mode }`
  - Backward-compatible: articles sigue siendo el campo principal
  - Dependencias: T5.2, T5.3

- [ ] **T5.5** Test de busqueda hibrida
  - Probar queries keyword: "articulo 123", "suspension del acto"
  - Probar queries semantic: "que pasa si robo algo"
  - Probar queries hibridas: "articulo 16 constitucional explicacion"
  - Verificar que hybrid mejora recall vs. semantic-only
  - Dependencias: T5.4

---

## Fase 6 — Enriquecimiento de knowledge paths

- [ ] **T6.1** Crear `scripts/enrich-knowledge-paths.ts`
  - Seleccionar articulos con links en article_jurisprudence
  - Para cada articulo, cargar tesis vinculadas (top 5 por relevance_score)
  - Regenerar knowledgePath con prompt enriquecido
  - Solo actualizar secciones 3 y 4 (caseInterpretations, jurisprudentialMeaning)
  - Mantener secciones 1 y 2 intactas (ya generadas en spec 009)
  - Batch de 50, rate limit 60 RPM
  - Dependencias: T0.1

- [ ] **T6.2** Ejecutar enriquecimiento en batch pequeno (50 articulos)
  ```bash
  npx tsx scripts/enrich-knowledge-paths.ts --limit 50
  ```
  - Verificar que secciones 3-4 ahora tienen contenido real
  - Dependencias: T6.1

- [ ] **T6.3** Ejecutar enriquecimiento completo
  ```bash
  npx tsx scripts/enrich-knowledge-paths.ts
  ```
  - Solo procesar articulos con jurisprudencia vinculada
  - Dependencias: T6.2

- [ ] **T6.4** Validar enriquecimiento
  ```sql
  SELECT COUNT(*) FROM articles
  WHERE knowledge_path IS NOT NULL
  AND knowledge_path::text LIKE '%caseInterpretations%'
  AND knowledge_path->>'caseInterpretations' != '[]';
  ```
  - Dependencias: T6.3

---

## Fase 7 — Validacion integral

- [ ] **T7.1** Build y tests
  ```bash
  npm run build && npm test
  ```

- [ ] **T7.2** Validar criterios de exito
  - Explicacion streaming: first byte < 3s
  - Cache hit: respuesta < 200ms
  - Busqueda hibrida: "articulo 123" encuentra resultados exactos
  - Conceptos en resultados de busqueda
  - Knowledge paths con secciones 3-4 pobladas

- [ ] **T7.3** Documentar en AUDIT.md

---

## Orden de implementacion

```
T0.1-T0.2 (prerequisitos)
    ↓
T1.1-T1.4 (schema + migracion)
    ↓
T2.1-T2.2 (utilidades compartidas)
    ↓
T3.1-T3.4 (explicacion)  ←  paralelo  →  T5.1-T5.5 (busqueda hibrida)
    ↓                                           ↓
T4.1-T4.2 (resumen juris)              T6.1-T6.4 (enrich KP)
    ↓                                           ↓
    └──────────────┬────────────────────────────┘
                   ↓
             T7.1-T7.3 (validacion)
```

## Estimacion

- Fase 0: 15 min
- Fase 1: 2 horas (migration + schema + tsvector population)
- Fase 2: 1.5 horas (prompts + streaming helper)
- Fase 3: 3 horas (API + component + integration)
- Fase 4: 1.5 horas (juris summary API + testing)
- Fase 5: 3 horas (hybrid search + concept search + API update)
- Fase 6: 4 horas (enrich script + execution, mostly waiting)
- Fase 7: 1 hora

**Total: ~16-20 horas**
