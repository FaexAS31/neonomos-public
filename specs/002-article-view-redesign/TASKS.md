# TASKS 002 — Article View Redesign

## Pre-requisitos (schema + tipos)

- [x] **T0.1** Crear migracion: `ALTER TABLE articles ADD COLUMN summary TEXT; ALTER TABLE articles ADD COLUMN knowledge_path JSONB;`
- [x] **T0.2** Actualizar Prisma schema: agregar `summary String?` y `knowledgePath Json? @map("knowledge_path")` a model Article
- [x] **T0.3** Regenerar Prisma client: `npx prisma generate`
- [x] **T0.4** Extender `ArticleDetail` en `src/types/index.ts` con `summary` y `knowledgePath`
- [x] **T0.5** Agregar tipos `KnowledgePath`, `LegalRequirement`, `CaseInterpretation` en `src/types/index.ts`

## API / Data layer

- [x] **T1.1** Modificar `/api/articulos/[id]` — incluir `summary` y `knowledge_path` en el SELECT
- [x] **T1.2** Modificar `useArticle` hook — mapear `summary` y `knowledgePath` del response (no changes needed — hook passes through JSON directly)

## Componentes nuevos

- [x] **T2.1** Crear `src/components/article-summary.tsx`
  - Props: `summary: string | null`
  - Si null: mostrar placeholder "Resumen en preparacion"
  - Si existe: renderizar texto con estilo destacado
  - Colapsable con default abierto
  - Dependencias: T0.4

- [x] **T2.2** Crear `src/components/guided-knowledge-path.tsx`
  - Props: `knowledgePath: KnowledgePath | null`
  - Si null: mostrar placeholder "Analisis en preparacion"
  - Si existe: renderizar subsecciones colapsables
  - Subsecciones:
    - Concepto central (abierto por default)
    - Requisitos legales (cerrado por default)
    - Interpretaciones (cerrado, placeholder si vacio)
    - Significado jurisprudencial (cerrado, placeholder si vacio)
  - Linea conectora vertical entre subsecciones
  - Iconos distintos por seccion
  - Dependencias: T0.4, T0.5

## Modificaciones

- [x] **T3.1** Modificar `src/components/article-viewer.tsx`
  - Insertar `<ArticleSummary>` despues del vigency bar, antes del Content Card
  - Insertar `<GuidedKnowledgePath>` despues del Content Card, antes de RelationsSection
  - No mover ni cambiar nada existente
  - Dependencias: T2.1, T2.2

- [x] **T3.2** Reformar `RelationsSection` dentro de article-viewer.tsx
  - Reducir collapse threshold de 6 a 4
  - Cambiar grid de 2-col a lista simple (1 columna)
  - Agregar snippet mas largo (line-clamp-3 en vez de line-clamp-2)
  - Ordenar por relevancia si weight/confidence disponibles
  - Dependencias: ninguna (independiente)

## Pipeline de generacion (batch)

- [x] **T4.1** Crear script `scripts/generate-summaries.ts` (o Python en scraper/)
  - Query articulos sin summary
  - Llamar OpenAI GPT-4o-mini con prompt estructurado
  - Guardar summary + knowledge_path en tabla articles
  - Batch de 50 articulos por ejecucion (configurable via --limit=N)
  - Rate limiting entre llamadas (500ms delay)
  - Logging de progreso y errores
  - --dry-run flag para testing
  - Dependencias: T0.1, T0.2, T0.3

- [ ] **T4.2** Test: ejecutar script con 5 articulos de prueba y validar output
- [ ] **T4.3** Ejecutar script completo para todos los articulos

## Testing manual

- [ ] **T5.1** Articulo CON summary — resumen visible con estilo destacado
- [ ] **T5.2** Articulo SIN summary — placeholder "Resumen en preparacion"
- [ ] **T5.3** Articulo CON knowledge_path — subsecciones visibles y colapsables
- [ ] **T5.4** Articulo SIN knowledge_path — placeholder "Analisis en preparacion"
- [ ] **T5.5** Knowledge path con requisitos vacios — seccion muestra estado vacio
- [ ] **T5.6** Knowledge path con interpretaciones vacias — placeholder "Proximamente"
- [ ] **T5.7** RelationsSection — maximo 4 visibles inicialmente
- [ ] **T5.8** Mobile responsive — todo legible y usable en movil
- [ ] **T5.9** Notes panel — sigue funcionando sin conflicto
- [ ] **T5.10** Bookmark — sigue funcionando sin conflicto
- [ ] **T5.11** Performance — no degradacion visible al cargar articulo

## Orden de implementacion

```
T0.1 → T0.2 → T0.3 (schema + prisma)
         ↓
T0.4 + T0.5 (tipos)
    ↓           ↓
T1.1 + T1.2   T2.1 + T2.2 (API + componentes, en paralelo)
         ↓
       T3.1 (integrar en article-viewer)
         ↓
       T3.2 (reformar RelationsSection — independiente)
         ↓
       T4.1 → T4.2 → T4.3 (pipeline de generacion)
         ↓
       T5.1 - T5.11 (testing)
```

## Notas

- T3.2 (RelationsSection) se puede hacer en paralelo con todo lo demas
- T4.x (pipeline) se puede hacer despues del deploy de UI — los placeholders manejan el caso null
- La UI funciona correctamente con datos vacios (todo muestra placeholders)
- No se necesita feature flag — los campos null producen placeholders naturalmente

## Estado de implementacion

**Core completo** (T0.1-T0.5, T1.1-T1.2, T2.1-T2.2, T3.1-T3.2, T4.1). TSC y ESLint sin errores. Prisma client regenerado.

Archivos creados:
- `prisma/migrations/07_article_summary_knowledge/migration.sql`
- `src/components/article-summary.tsx` — resumen colapsable, fondo azul, placeholder si null
- `src/components/guided-knowledge-path.tsx` — 4 subsecciones con linea conectora vertical, iconos por seccion
- `scripts/generate-summaries.ts` — batch GPT-4o-mini (`--limit=N`, `--dry-run`)

Archivos modificados:
- `prisma/schema.prisma` — `summary String?`, `knowledgePath Json?`
- `src/types/index.ts` — `KnowledgePath`, `LegalRequirement`, `CaseInterpretation`, `ArticleDetail` extendido
- `src/app/api/articulos/[id]/route.ts` — retorna summary + knowledgePath
- `src/components/article-viewer.tsx` — integra ArticleSummary y GuidedKnowledgePath; RelationsSection reformada (threshold 4, 1-col, clamp-3)

Pendientes:
- **T4.2**: Ejecutar script con 5 articulos de prueba — requiere DB + OPENAI_API_KEY
- **T4.3**: Ejecutar para todos los articulos — post-validacion de T4.2
- **T5.x**: Testing manual — requiere app corriendo con DB y migracion 07 aplicada
