# SPEC 011 — AI Integration (Integracion de IA Funcional)

## Objetivo

El sistema usa AI para exactamente una cosa: generar embeddings para busqueda semantica. La vision requiere que la IA explique articulos, resuma jurisprudencia, extraiga conceptos en runtime, y analice documentos subidos por el usuario. Esta spec convierte las capacidades de IA de un pipeline batch a un servicio interactivo.

**Diferencia clave**: Spec 010 usa AI en pipelines batch (extraccion de conceptos, generacion de guias). Esta spec agrega capacidades AI interactivas en tiempo real para el usuario.

## Dependencias

- **Spec 009 completada**: Datos de jurisprudencia cargados, resumenes generados
- **Spec 010 completada**: Conceptos extraidos, temas clasificados, guias generadas

## Decisiones de Diseno

| Decision | Opcion elegida | Alternativa descartada | Razon |
|----------|---------------|----------------------|-------|
| Modelo de explicacion | GPT-4o-mini (streaming) | GPT-4o | Costo 15x menor; calidad suficiente para explicaciones |
| Streaming | Server-Sent Events (SSE) | WebSocket | SSE es unidireccional (suficiente), nativo en fetch API, sin infraestructura extra |
| Caching de explicaciones | Guardar en DB (article_explanations) | Solo cache en memoria | Las explicaciones son deterministas por articulo; reusar ahorra costo y latencia |
| Rate limit AI | 5 explicaciones/min/usuario | Sin limite | OpenAI cuesta dinero; prevenir abuso sin afectar uso legitimo |
| Contexto de explicacion | Articulo + relaciones + jurisprudencia | Solo texto del articulo | Con contexto, la explicacion es mas rica y precisa |
| Modelo de busqueda | Hybrid (semantic + keyword) | Solo semantic | Busqueda de frases exactas falla con solo embeddings |

---

## Feature 1 — Explicacion interactiva de articulos

### Problema actual

`ArticleSummary` muestra un resumen estatico pre-generado (spec 009). Pero el usuario no puede:
- Hacer preguntas sobre el articulo
- Pedir explicacion en lenguaje mas simple
- Preguntar sobre aplicacion practica
- Entender terminos tecnicos especificos

### Solucion

Boton "Explicar este articulo" en `ArticleViewer` que abre un panel con explicacion streaming y posibilidad de followup.

### API

**POST /api/articulos/[id]/explicar**

```typescript
Request: {
  mode: "explain" | "simplify" | "practical" | "followup";
  question?: string;  // required for followup mode
}

Response: ReadableStream (SSE)
  data: { type: "chunk", content: "..." }
  data: { type: "done", explanationId: "..." }
  data: { type: "error", message: "..." }
```

**Rate limit**: 5 req/min per user (key: `explain`)

### Prompts por modo

```typescript
const EXPLAIN_PROMPTS = {
  explain: `Eres un abogado mexicano experto explicando un articulo de ley a un colega litigante.

Articulo {articleNum} del {codeName}:
---
{content}
---

Contexto adicional:
- Ubicacion: {hierarchyPath}
- Relaciones: {relatedArticles}
- Jurisprudencia relevante: {linkedJurisprudence}

Explica este articulo de forma clara y completa. Incluye:
1. Que establece (en lenguaje llano)
2. A quien aplica
3. Consecuencias practicas
4. Conexion con articulos relacionados (si relevante)
5. Interpretacion jurisprudencial (si hay jurisprudencia vinculada)

Usa lenguaje profesional pero accesible. Responde en espanol.`,

  simplify: `Simplifica el siguiente articulo de ley mexicana al maximo.
Usa lenguaje que cualquier persona sin formacion juridica pueda entender.
No uses jerga legal. Usa ejemplos cotidianos si es posible.

{content}`,

  practical: `Dado el siguiente articulo de ley mexicana, explica:
1. En que situacion practica un litigante en Baja California aplicaria este articulo
2. Que pasos procesales implica
3. Que documentos o pruebas se necesitarian
4. Plazos relevantes (si los hay)
5. Errores comunes al aplicar este articulo

{content}

Contexto: {hierarchyPath}, {codeName}`,
};
```

### Caching de explicaciones

```prisma
model ArticleExplanation {
  id        String   @id @default(uuid())
  articleId String   @map("article_id")
  article   Article  @relation(fields: [articleId], references: [id], onDelete: Cascade)
  mode      String   @db.VarChar(20)
  content   String   @db.Text
  model     String   @db.VarChar(50)
  tokenCount Int     @default(0) @map("token_count")
  createdAt DateTime @default(now()) @map("created_at")

  @@unique([articleId, mode])
  @@map("article_explanations")
  @@index([articleId])
}
```

**Estrategia de cache**:
- Primera solicitud: genera via OpenAI, guarda en DB, stream al cliente
- Solicitudes subsecuentes: retorna de DB (no streaming, respuesta inmediata)
- Invalidacion: cuando `article.contentHash` cambia (reforma detectada por scraper)
- `followup` mode nunca se cachea (preguntas son unicas)

### UI Component

```
┌──────────────────────────────────────────┐
│ ArticleViewer                            │
│ ┌──────────────────────────────────────┐ │
│ │ [Resumen] ← ArticleSummary (static) │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ ┌──────────────────────────────────────┐ │
│ │ 🤖 Explicacion IA                    │ │
│ │ ┌──────────────────────────────────┐ │ │
│ │ │ [Explicar] [Simplificar] [Prac.] │ │ │
│ │ └──────────────────────────────────┘ │ │
│ │                                      │ │
│ │ (streaming text appears here)        │ │
│ │ ...                                  │ │
│ │                                      │ │
│ │ ┌──────────────────────────────────┐ │ │
│ │ │ Pregunta de seguimiento...   [→] │ │ │
│ │ └──────────────────────────────────┘ │ │
│ └──────────────────────────────────────┘ │
│                                          │
│ [Content] [Knowledge Path] [Relations]   │
└──────────────────────────────────────────┘
```

Componente: `ArticleExplainer`
- Estado: `useReducer` con actions: request, chunk, done, error, reset
- Tabs para modos: Explicar | Simplificar | Practica
- Input para followup con boton de envio
- Indicador de streaming (cursor parpadeante)
- Collapse/expand para no ocupar espacio permanente

---

## Feature 2 — Resumen de jurisprudencia

### Problema actual

Las tesis SCJN tienen texto tecnico denso. El `rubro` es el titulo pero no explica la interpretacion de forma accesible.

### Solucion

Cuando el usuario ve una tesis vinculada a un articulo (en la nueva seccion de jurisprudencia de ArticleViewer, spec 012), puede solicitar un resumen interactivo.

### API

**POST /api/jurisprudencia/[id]/resumir**

```typescript
Request: { mode: "summary" | "implications" }

Response: ReadableStream (SSE)
```

**Prompt de resumen**:

```typescript
const JURIS_SUMMARY_PROMPT = `Resume la siguiente tesis de jurisprudencia mexicana para un abogado litigante en Baja California.

Registro: {registroDigital}
Tipo: {tipo} ({tipoDescription})
Rubro: {rubro}
Texto: {texto}

Incluye:
1. Que establece la tesis (1-2 oraciones)
2. Criterio juridico clave
3. Implicaciones practicas para litigantes
4. Si es jurisprudencia (binding) o tesis aislada (persuasive)

Responde en espanol, lenguaje profesional pero claro.`;
```

### Caching

```prisma
model JurisprudenceSummary {
  id               String   @id @default(uuid())
  jurisprudenceId  String   @unique @map("jurisprudence_id")
  jurisprudence    Jurisprudence @relation(fields: [jurisprudenceId], references: [id], onDelete: Cascade)
  content          String   @db.Text
  model            String   @db.VarChar(50)
  createdAt        DateTime @default(now()) @map("created_at")

  @@map("jurisprudence_summaries")
}
```

---

## Feature 3 — Busqueda hibrida (semantic + keyword)

### Problema actual

La busqueda actual es 100% semantica (embedding cosine). Esto falla para:
- Frases exactas: "suspension del acto reclamado" no siempre matchea semanticamente
- Numeros de articulo en texto libre: "cuando aplica el articulo 123 bis"
- Nombres propios: "Ley de Amparo"
- Combinaciones tecnicas: "fraccion II del articulo 107"

### Solucion

Busqueda hibrida que combina:
1. **Semantic search** (existente): embedding cosine similarity
2. **Keyword search** (nuevo): PostgreSQL full-text search con `ts_vector`

### Migracion

```sql
-- Agregar columna tsvector para full-text search
ALTER TABLE articles ADD COLUMN search_vector tsvector;

-- Poblar con configuracion espanol
UPDATE articles SET search_vector =
  to_tsvector('spanish', COALESCE(article_num, '') || ' ' || COALESCE(content, ''));

-- Crear GIN index
CREATE INDEX idx_articles_search_vector ON articles USING GIN (search_vector);

-- Trigger para mantener actualizado
CREATE OR REPLACE FUNCTION articles_search_vector_trigger() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('spanish', COALESCE(NEW.article_num, '') || ' ' || COALESCE(NEW.content, ''));
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER articles_search_vector_update
  BEFORE INSERT OR UPDATE ON articles
  FOR EACH ROW EXECUTE FUNCTION articles_search_vector_trigger();
```

### Algoritmo de scoring hibrido

```typescript
// src/lib/search.ts — extended

export async function hybridSearch(
  query: string,
  queryEmbedding: number[],
  options: { codeId?: string; limit?: number }
): Promise<SearchResult[]> {
  const { codeId, limit = 15 } = options;

  // Pesos: 70% semantic, 30% keyword
  const SEMANTIC_WEIGHT = 0.7;
  const KEYWORD_WEIGHT = 0.3;

  const results = await prisma.$queryRawUnsafe<RawSearchResult[]>(`
    WITH semantic AS (
      SELECT id, 1 - (embedding <=> $1::vector) AS score
      FROM articles
      WHERE embedding IS NOT NULL
      ${codeId ? 'AND code_id = $4' : ''}
      ORDER BY embedding <=> $1::vector
      LIMIT $2 * 2
    ),
    keyword AS (
      SELECT id, ts_rank(search_vector, plainto_tsquery('spanish', $3)) AS score
      FROM articles
      WHERE search_vector @@ plainto_tsquery('spanish', $3)
      ${codeId ? 'AND code_id = $4' : ''}
      ORDER BY score DESC
      LIMIT $2 * 2
    ),
    combined AS (
      SELECT
        COALESCE(s.id, k.id) AS id,
        COALESCE(s.score, 0) * ${SEMANTIC_WEIGHT} +
        COALESCE(k.score, 0) * ${KEYWORD_WEIGHT} AS combined_score
      FROM semantic s
      FULL OUTER JOIN keyword k ON s.id = k.id
    )
    SELECT
      c.id, c.combined_score * 100 AS relevance,
      a.article_num, a.content, a.book, a.title, a.chapter,
      a.hierarchy_path, a.code_id,
      lc.name AS code_name, lc.jurisdiction
    FROM combined c
    JOIN articles a ON a.id = c.id
    JOIN legal_codes lc ON lc.id = a.code_id
    WHERE c.combined_score >= 0.3
    ORDER BY c.combined_score DESC
    LIMIT $2
  `, queryEmbedding, limit, query, ...(codeId ? [codeId] : []));

  return results.map(mapToSearchResult);
}
```

### Actualizacion del endpoint /api/buscar

```typescript
// Detectar si la query es mas keyword o semantic
function classifyQuery(query: string): "keyword" | "semantic" | "hybrid" {
  // Si contiene numeros de articulo o frases entre comillas → keyword-heavy
  if (/art[íi]culo\s+\d+/i.test(query)) return "keyword";
  if (query.includes('"')) return "keyword";
  // Si es una pregunta conceptual → semantic-heavy
  if (query.length > 50 || /\?$/.test(query)) return "semantic";
  // Default: hybrid
  return "hybrid";
}
```

---

## Feature 4 — Busqueda de conceptos

### Problema actual

La busqueda solo retorna articulos. Con la capa de conocimiento (spec 010), el usuario deberia poder encontrar conceptos juridicos tambien.

### Solucion

Extender `/api/buscar` para retornar articulos Y conceptos en resultados unificados.

```typescript
// Response extendido
Response: {
  articles: SearchResult[];      // existente
  concepts: ConceptSearchResult[];  // nuevo
  query: string;
  mode: "keyword" | "semantic" | "hybrid";
}

interface ConceptSearchResult {
  id: string;
  name: string;
  slug: string;
  definition: string;
  practiceArea: string | null;
  topicName: string | null;
  relevance: number;
}
```

La busqueda de conceptos usa el mismo embedding pero contra `legal_concepts.embedding`:

```sql
SELECT id, name, slug, definition, practice_area,
  (1 - (embedding <=> $1::vector)) * 100 AS relevance
FROM legal_concepts
WHERE embedding IS NOT NULL
AND 1 - (embedding <=> $1::vector) >= 0.5
ORDER BY embedding <=> $1::vector
LIMIT 5
```

---

## Feature 5 — Contexto enriquecido para knowledge path

### Problema actual

`GuidedKnowledgePath` tiene 4 secciones, pero las secciones 3 y 4 ("Interpretaciones jurisprudenciales" y "Significado jurisprudencial") estan vacias porque se generaron sin datos de jurisprudencia.

### Solucion

Regenerar knowledge paths para articulos que ahora tienen jurisprudencia vinculada (post spec 010):

```typescript
// Script: scripts/enrich-knowledge-paths.ts
// Para cada articulo con article_jurisprudence links:
// 1. Cargar jurisprudencia vinculada
// 2. Re-generar knowledgePath con contexto jurisprudencial
// 3. Actualizar columna knowledge_path
```

Prompt enriquecido:

```typescript
const ENRICHED_KP_PROMPT = `Genera un knowledge path para el siguiente articulo, INCLUYENDO interpretacion jurisprudencial.

Articulo {articleNum} del {codeName}:
{content}

Jurisprudencia vinculada:
{linkedTesisRubros}

Retorna JSON con 4 secciones:
1. coreConcept: Concepto fundamental del articulo
2. legalRequirements: [{element, explanation}] - elementos que establece
3. caseInterpretations: [{title, reference, summary, sourceUrl}] - interpretaciones de las tesis vinculadas
4. jurisprudentialMeaning: Significado del articulo segun la jurisprudencia`;
```

---

## Migracion consolidada

```sql
-- 15_ai_integration/migration.sql

-- Table: article_explanations (cache de explicaciones AI)
CREATE TABLE article_explanations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  mode VARCHAR(20) NOT NULL,
  content TEXT NOT NULL,
  model VARCHAR(50) NOT NULL,
  token_count INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(article_id, mode)
);
CREATE INDEX idx_article_explanations_article ON article_explanations(article_id);

-- Table: jurisprudence_summaries (cache de resumenes AI)
CREATE TABLE jurisprudence_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  jurisprudence_id UUID NOT NULL UNIQUE REFERENCES jurisprudence(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  model VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Full-text search support
ALTER TABLE articles ADD COLUMN search_vector tsvector;

UPDATE articles SET search_vector =
  to_tsvector('spanish', COALESCE(article_num, '') || ' ' || COALESCE(content, ''));

CREATE INDEX idx_articles_search_vector ON articles USING GIN (search_vector);

CREATE OR REPLACE FUNCTION articles_search_vector_trigger() RETURNS trigger AS $$
BEGIN
  NEW.search_vector := to_tsvector('spanish',
    COALESCE(NEW.article_num, '') || ' ' || COALESCE(NEW.content, ''));
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER articles_search_vector_update
  BEFORE INSERT OR UPDATE ON articles
  FOR EACH ROW EXECUTE FUNCTION articles_search_vector_trigger();
```

---

## Archivos afectados

### Nuevos
- `prisma/migrations/15_ai_integration/migration.sql`
- `src/app/api/articulos/[id]/explicar/route.ts`
- `src/app/api/jurisprudencia/[id]/resumir/route.ts`
- `src/components/article-explainer.tsx`
- `src/lib/ai-prompts.ts` — centralized prompts
- `src/lib/ai-stream.ts` — SSE streaming helpers
- `scripts/enrich-knowledge-paths.ts`

### Modificados
- `prisma/schema.prisma` — ArticleExplanation, JurisprudenceSummary, Article.searchVector
- `src/lib/search.ts` — hybridSearch(), concept search
- `src/app/api/buscar/route.ts` — hybrid mode, concept results
- `src/components/article-viewer.tsx` — integrate ArticleExplainer
- `src/types/index.ts` — ConceptSearchResult

---

## Criterios de exito

1. Explicacion de articulo genera respuesta streaming en <3s first byte
2. Explicaciones cacheadas retornan en <200ms
3. Busqueda hibrida mejora recall para queries con numeros de articulo
4. `/api/buscar?q=homicidio` retorna conceptos Y articulos
5. Knowledge paths enriquecidos muestran jurisprudencia real en secciones 3-4
6. Rate limit de 5/min previene abuso sin afectar uso normal
7. Costo por explicacion: <$0.01 USD (GPT-4o-mini)
