# SPEC 010 — Knowledge Graph Foundation (Grafo de Conocimiento Juridico)

## Objetivo

Transformar el sistema de un buscador de articulos a una plataforma de conocimiento juridico. El sistema actual tiene un solo tipo de objeto de conocimiento (Article) con referencias sintacticas (regex). La vision requiere 5 tipos de objetos interconectados: articulos, jurisprudencia, conceptos legales, temas, y guias. Esta spec introduce los 3 tipos faltantes (conceptos, temas, guias) y conecta la jurisprudencia ya cargada (spec 009) a los articulos.

## Dependencias

- **Spec 009 completada**: Jurisprudencia cargada (>1000 tesis, >50 CIDH), resumenes generados, FKs en su lugar.

## Decisiones de Diseno

| Decision | Opcion elegida | Alternativa descartada | Razon |
|----------|---------------|----------------------|-------|
| Modelo de relaciones | Junction tables tipadas (Option A) | Generic KnowledgeEdge table | Prisma funciona mejor con relaciones explicitas; FK constraints garantizan integridad |
| Conceptos legales | Extraidos por AI (GPT-4o-mini) | Curados manualmente | 6500+ articulos imposible de curar; AI + revision humana es escalable |
| Taxonomia de temas | Seed curado + clasificacion AI | Taxonomia generada por AI | La estructura de alto nivel del derecho mexicano es estable y conocida |
| Guias legales | Generadas por AI por tema | Escritas manualmente | Escalabilidad; quality gate via revision manual |
| Linking jurisprudencia | Semantic similarity (embeddings) | Regex citation extraction | Las tesis no siempre citan articulos por numero; semantic matching es mas robusto |
| Threshold de linking | 0.78 cosine similarity | 0.82 (actual en semantic_relations.py) | Umbral mas bajo para capturar relaciones conceptuales, no solo textuales |

---

## Arquitectura del grafo

```
                    LegalTopic (tema)
                   /        |        \
                  /         |         \
           LegalConcept  LegalConcept  LegalConcept
              /    \        |            /    \
             /      \       |           /      \
        Article  Article  Article  Jurisprudence  Article
            \      /               |
             \    /                |
         ArticleRelation    ArticleJurisprudence
         (existing)         (existing, to populate)
```

### Entidades nuevas

```
LegalConcept ──belongs_to──> LegalTopic
LegalConcept ──derived_from──> Article[]
LegalConcept ──interpreted_by──> Jurisprudence[]
LegalTopic ──parent──> LegalTopic (self-ref, optional)
LegalTopic ──summarized_by──> LegalGuide
LegalGuide ──covers──> LegalTopic
```

---

## Data Model

### LegalConcept

Un concepto juridico extraido de articulos. Ejemplo: "homicidio calificado", "legitima defensa", "caducidad de la instancia", "principio de legalidad".

```prisma
model LegalConcept {
  id            String   @id @default(uuid())
  name          String   @db.VarChar(200)
  slug          String   @unique @db.VarChar(200)
  definition    String   @db.Text
  embedding     Unsupported("vector(1536)")?
  topicId       String?  @map("topic_id")
  topic         LegalTopic? @relation(fields: [topicId], references: [id])
  practiceArea  String?  @map("practice_area") @db.VarChar(50)
  sourceCount   Int      @default(0) @map("source_count")
  createdAt     DateTime @default(now()) @map("created_at")
  updatedAt     DateTime @updatedAt @map("updated_at")

  // Relations
  articleLinks        ConceptArticle[]
  jurisprudenceLinks  ConceptJurisprudence[]

  @@map("legal_concepts")
  @@index([topicId])
  @@index([practiceArea])
  @@index([slug])
}
```

**Campos clave**:
- `name`: Nombre canonico del concepto ("Homicidio calificado")
- `slug`: URL-friendly identifier ("homicidio-calificado")
- `definition`: Definicion sintetica generada por AI basada en los articulos fuente
- `embedding`: Para busqueda semantica de conceptos
- `topicId`: Clasificacion dentro de la taxonomia de temas
- `practiceArea`: Redundante con topic, pero util para filtrado rapido (penal, civil, etc.)
- `sourceCount`: Conteo de articulos que mencionan este concepto (para ranking)

### LegalTopic

Un tema juridico que agrupa conceptos. Jerarquico (self-referencing). Ejemplo: "Derecho Penal" > "Tipos Penales" > "Delitos contra la vida".

```prisma
model LegalTopic {
  id            String   @id @default(uuid())
  name          String   @db.VarChar(200)
  slug          String   @unique @db.VarChar(200)
  description   String?  @db.Text
  parentId      String?  @map("parent_id")
  parent        LegalTopic? @relation("TopicHierarchy", fields: [parentId], references: [id])
  children      LegalTopic[] @relation("TopicHierarchy")
  practiceArea  String   @map("practice_area") @db.VarChar(50)
  depth         Int      @default(0)
  sortOrder     Int      @default(0) @map("sort_order")
  conceptCount  Int      @default(0) @map("concept_count")
  articleCount  Int      @default(0) @map("article_count")
  createdAt     DateTime @default(now()) @map("created_at")

  // Relations
  concepts      LegalConcept[]
  guides        LegalGuide[]

  @@map("legal_topics")
  @@index([parentId])
  @@index([practiceArea])
  @@index([slug])
}
```

**Campos clave**:
- `parentId`: Self-referencing para jerarquia (max 3 niveles: area > tema > subtema)
- `practiceArea`: Link rapido a la clasificacion ya existente en practice-areas.ts
- `depth`: 0 = root (area), 1 = tema, 2 = subtema
- `sortOrder`: Para orden de display (no alfabetico)
- `conceptCount` / `articleCount`: Denormalizados para UI rapida

### LegalGuide

Una guia sintetica que explica un tema legal. Similar a un "cuadernillo" o "guia de estudio".

```prisma
model LegalGuide {
  id            String   @id @default(uuid())
  topicId       String   @map("topic_id")
  topic         LegalTopic @relation(fields: [topicId], references: [id])
  title         String   @db.VarChar(300)
  slug          String   @unique @db.VarChar(300)
  content       String   @db.Text
  sections      Json     @default("[]")
  articleCount  Int      @default(0) @map("article_count")
  status        String   @default("draft") @db.VarChar(20)
  createdAt     DateTime @default(now()) @map("created_at")
  updatedAt     DateTime @updatedAt @map("updated_at")

  @@map("legal_guides")
  @@index([topicId])
  @@index([slug])
  @@index([status])
}
```

**Campos clave**:
- `content`: Markdown del cuerpo de la guia
- `sections`: JSON array de secciones estructuradas `[{ title, content, articleRefs[] }]`
- `status`: "draft" | "published" | "archived" (quality gate antes de publicar)
- Un guide por topic (1:1 conceptual, pero modelado como 1:N para flexibilidad)

### Junction Tables

```prisma
model ConceptArticle {
  id            String   @id @default(uuid())
  conceptId     String   @map("concept_id")
  concept       LegalConcept @relation(fields: [conceptId], references: [id], onDelete: Cascade)
  articleId     String   @map("article_id")
  article       Article  @relation(fields: [articleId], references: [id], onDelete: Cascade)
  relevance     Float    @default(1.0)
  context       String?  @db.Text
  discoveryMethod String @default("ai") @map("discovery_method") @db.VarChar(20)
  createdAt     DateTime @default(now()) @map("created_at")

  @@unique([conceptId, articleId])
  @@map("concept_articles")
  @@index([articleId])
  @@index([conceptId])
}

model ConceptJurisprudence {
  id               String   @id @default(uuid())
  conceptId        String   @map("concept_id")
  concept          LegalConcept @relation(fields: [conceptId], references: [id], onDelete: Cascade)
  jurisprudenceId  String   @map("jurisprudence_id")
  jurisprudence    Jurisprudence @relation(fields: [jurisprudenceId], references: [id], onDelete: Cascade)
  relevance        Float    @default(1.0)
  context          String?  @db.Text
  discoveryMethod  String   @default("ai") @map("discovery_method") @db.VarChar(20)
  createdAt        DateTime @default(now()) @map("created_at")

  @@unique([conceptId, jurisprudenceId])
  @@map("concept_jurisprudence")
  @@index([jurisprudenceId])
  @@index([conceptId])
}
```

---

## Pipeline de extraccion de conceptos

### Paso 1: Extraer conceptos de articulos (AI batch)

Para cada articulo, GPT-4o-mini extrae 0-5 conceptos juridicos:

```typescript
const CONCEPT_EXTRACTION_PROMPT = `Eres un jurista mexicano experto. Dado el siguiente articulo de ley, extrae los conceptos juridicos clave que define, regula, o menciona.

Para cada concepto, proporciona:
- name: Nombre canonico del concepto (ej: "homicidio calificado", "legitima defensa")
- definition: Definicion breve basada en el texto del articulo (1-2 oraciones)
- relevance: 0.0-1.0 que tan central es este concepto al articulo

Reglas:
- Solo conceptos juridicos sustantivos (no "articulo", "ley", "codigo")
- Usa terminologia juridica mexicana estandar
- Maximo 5 conceptos por articulo
- Si el articulo es puramente procedimental sin conceptos sustantivos, retorna []

Articulo {articleNum} del {codeName}:
{content}

Responde en JSON: [{ "name": "...", "definition": "...", "relevance": 0.0-1.0 }]`;
```

**Estrategia de deduplicacion**:
- Normalizar nombres: lowercase, trim, remove accents for matching
- Slug generation: `slugify(name)` para unique constraint
- Si el mismo concepto aparece en multiples articulos, merge definitions (keep longest/best)
- `sourceCount` incrementa con cada articulo fuente

**Costo estimado**: ~6500 articulos * ~300 tokens/respuesta = ~2M tokens = ~$0.30 USD

### Paso 2: Clasificar conceptos en temas

Despues de extraer conceptos, clasificar cada uno en la taxonomia de temas:

```typescript
const TOPIC_CLASSIFICATION_PROMPT = `Dado el concepto juridico "{conceptName}" con definicion: "{definition}"

Clasifica en UNO de los siguientes temas:
{topicList}

Responde solo con el slug del tema.`;
```

Alternativa mas eficiente: clasificar por embedding similarity contra topic embeddings.

### Paso 3: Generar guias por tema

Para cada tema con >5 conceptos, generar una guia:

```typescript
const GUIDE_GENERATION_PROMPT = `Eres un jurista mexicano escribiendo una guia de estudio sobre "{topicName}".

Conceptos clave del tema:
{conceptList}

Articulos fuente relevantes:
{articleSummaries}

Genera una guia estructurada en secciones que explique el tema de forma clara para un abogado litigante en Baja California. Incluye:
1. Introduccion y marco legal
2. Conceptos fundamentales
3. Articulacion entre conceptos
4. Aplicacion practica
5. Jurisprudencia relevante (si disponible)

Formato: Markdown con secciones ## y referencias a articulos como [Art. {num} {code}].`;
```

---

## Linking jurisprudencia ↔ articulos

### Pipeline de vinculacion semantica

El linking se hace por embedding similarity entre tesis y articulos:

```python
# En nuevo script: scraper/src/pipeline/juris_linker.py

async def link_jurisprudence_to_articles(
    conn: AsyncConnection,
    threshold: float = 0.78,
    top_k: int = 5,
    batch_size: int = 100
):
    """
    Para cada tesis con embedding, encontrar los top-K articulos
    mas similares por cosine distance.
    """
    query = """
    INSERT INTO article_jurisprudence (id, article_id, jurisprudence_id, relevance_score, discovery_method, context)
    SELECT
        gen_random_uuid(),
        a.id,
        j.id,
        1 - (a.embedding <=> j.embedding) as score,
        'semantic',
        LEFT(j.rubro, 200)
    FROM jurisprudence j
    CROSS JOIN LATERAL (
        SELECT id, embedding
        FROM articles
        WHERE embedding IS NOT NULL
        ORDER BY embedding <=> j.embedding
        LIMIT $1
    ) a
    WHERE 1 - (a.embedding <=> j.embedding) >= $2
    ON CONFLICT (article_id, jurisprudence_id) DO UPDATE
    SET relevance_score = EXCLUDED.relevance_score
    """
    await conn.execute(query, [top_k, threshold])
```

**Mismo approach para CIDH**:

```python
async def link_cidh_to_articles(conn, threshold=0.78, top_k=5):
    query = """
    INSERT INTO article_cidh (id, article_id, cidh_case_id, relevance_score, discovery_method, context)
    SELECT
        gen_random_uuid(),
        a.id,
        c.id,
        1 - (a.embedding <=> c.embedding) as score,
        'semantic',
        LEFT(c.case_name, 200)
    FROM cidh_cases c
    CROSS JOIN LATERAL (
        SELECT id, embedding
        FROM articles
        WHERE embedding IS NOT NULL
        ORDER BY embedding <=> c.embedding
        LIMIT $1
    ) a
    WHERE 1 - (a.embedding <=> c.embedding) >= $2
    ON CONFLICT (article_id, cidh_case_id) DO UPDATE
    SET relevance_score = EXCLUDED.relevance_score
    """
    await conn.execute(query, [top_k, threshold])
```

### Optimizacion de performance

Para 1000+ tesis × 6500 articulos, el `CROSS JOIN LATERAL` con cosine distance requiere un vector index:

```sql
-- Migracion: crear HNSW index para articles
CREATE INDEX idx_articles_embedding_hnsw
ON articles USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 200);

-- Si jurisprudence crece >10K, tambien:
CREATE INDEX idx_jurisprudence_embedding_hnsw
ON jurisprudence USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 200);
```

---

## Taxonomia de temas (seed curado)

La taxonomia de nivel 0-1 es estable en derecho mexicano. Seed inicial:

```json
[
  {
    "name": "Derecho Penal",
    "slug": "derecho-penal",
    "practiceArea": "penal",
    "children": [
      {"name": "Tipos Penales", "slug": "tipos-penales"},
      {"name": "Penas y Medidas de Seguridad", "slug": "penas-medidas"},
      {"name": "Procedimiento Penal", "slug": "procedimiento-penal"},
      {"name": "Ejecucion de Sentencias", "slug": "ejecucion-sentencias"},
      {"name": "Derechos de la Victima", "slug": "derechos-victima"}
    ]
  },
  {
    "name": "Derecho Civil",
    "slug": "derecho-civil",
    "practiceArea": "civil",
    "children": [
      {"name": "Personas y Familia", "slug": "personas-familia"},
      {"name": "Bienes y Derechos Reales", "slug": "bienes-derechos-reales"},
      {"name": "Obligaciones y Contratos", "slug": "obligaciones-contratos"},
      {"name": "Sucesiones", "slug": "sucesiones"},
      {"name": "Procedimiento Civil", "slug": "procedimiento-civil"}
    ]
  },
  {
    "name": "Derecho Constitucional",
    "slug": "derecho-constitucional",
    "practiceArea": "constitucional",
    "children": [
      {"name": "Garantias Individuales", "slug": "garantias-individuales"},
      {"name": "Derechos Humanos", "slug": "derechos-humanos"},
      {"name": "Amparo", "slug": "amparo"},
      {"name": "Division de Poderes", "slug": "division-poderes"},
      {"name": "Federalismo", "slug": "federalismo"}
    ]
  },
  {
    "name": "Derecho Laboral",
    "slug": "derecho-laboral",
    "practiceArea": "laboral",
    "children": [
      {"name": "Relaciones Individuales", "slug": "relaciones-individuales"},
      {"name": "Relaciones Colectivas", "slug": "relaciones-colectivas"},
      {"name": "Seguridad Social", "slug": "seguridad-social"},
      {"name": "Procedimiento Laboral", "slug": "procedimiento-laboral"}
    ]
  },
  {
    "name": "Derecho Fiscal",
    "slug": "derecho-fiscal",
    "practiceArea": "fiscal",
    "children": [
      {"name": "Impuestos Federales", "slug": "impuestos-federales"},
      {"name": "Impuestos Estatales", "slug": "impuestos-estatales"},
      {"name": "Procedimiento Fiscal", "slug": "procedimiento-fiscal"},
      {"name": "Defensa Fiscal", "slug": "defensa-fiscal"}
    ]
  },
  {
    "name": "Derecho Mercantil",
    "slug": "derecho-mercantil",
    "practiceArea": "mercantil",
    "children": [
      {"name": "Sociedades Mercantiles", "slug": "sociedades-mercantiles"},
      {"name": "Titulos y Operaciones de Credito", "slug": "titulos-credito"},
      {"name": "Procedimiento Mercantil", "slug": "procedimiento-mercantil"}
    ]
  },
  {
    "name": "Derecho Administrativo",
    "slug": "derecho-administrativo",
    "practiceArea": "administrativo",
    "children": [
      {"name": "Acto Administrativo", "slug": "acto-administrativo"},
      {"name": "Responsabilidad Patrimonial", "slug": "responsabilidad-patrimonial"},
      {"name": "Procedimiento Administrativo", "slug": "procedimiento-administrativo"},
      {"name": "Contencioso Administrativo", "slug": "contencioso-administrativo"}
    ]
  },
  {
    "name": "Derecho Familiar",
    "slug": "derecho-familiar",
    "practiceArea": "familiar",
    "children": [
      {"name": "Matrimonio y Divorcio", "slug": "matrimonio-divorcio"},
      {"name": "Patria Potestad y Custodia", "slug": "patria-potestad"},
      {"name": "Alimentos", "slug": "alimentos"},
      {"name": "Adopcion", "slug": "adopcion"}
    ]
  },
  {
    "name": "Derecho Ambiental",
    "slug": "derecho-ambiental",
    "practiceArea": "ambiental",
    "children": [
      {"name": "Evaluacion de Impacto Ambiental", "slug": "impacto-ambiental"},
      {"name": "Recursos Naturales", "slug": "recursos-naturales"},
      {"name": "Responsabilidad Ambiental", "slug": "responsabilidad-ambiental"}
    ]
  },
  {
    "name": "Derecho Electoral",
    "slug": "derecho-electoral",
    "practiceArea": "electoral",
    "children": [
      {"name": "Procesos Electorales", "slug": "procesos-electorales"},
      {"name": "Partidos Politicos", "slug": "partidos-politicos"},
      {"name": "Medios de Impugnacion", "slug": "medios-impugnacion"}
    ]
  },
  {
    "name": "Derecho Agrario",
    "slug": "derecho-agrario",
    "practiceArea": "agrario",
    "children": [
      {"name": "Propiedad Ejidal", "slug": "propiedad-ejidal"},
      {"name": "Procedimiento Agrario", "slug": "procedimiento-agrario"}
    ]
  }
]
```

**Total**: 11 areas × 3-5 subtemas = ~45 temas. La clasificacion AI agrega subtemas nivel 2 solo si hay masa critica (>10 conceptos).

---

## APIs nuevas

### GET /api/conceptos?topicId=xxx&practiceArea=xxx&q=xxx&page=1&limit=20

Lista conceptos filtrados por tema, area, o busqueda textual.

```typescript
Response: {
  concepts: [{
    id, name, slug, definition, practiceArea,
    sourceCount, topicName, topicSlug
  }],
  total, page, limit
}
```

### GET /api/conceptos/[slug]

Detalle de un concepto con articulos y jurisprudencia vinculada.

```typescript
Response: {
  id, name, slug, definition, practiceArea,
  topic: { id, name, slug },
  articles: [{ id, articleNum, codeId, codeName, relevance, snippet }],
  jurisprudence: [{ id, rubro, tipo, relevance }],
  relatedConcepts: [{ id, name, slug }]
}
```

### GET /api/temas?practiceArea=xxx

Lista temas con jerarquia y conteos.

```typescript
Response: {
  topics: [{
    id, name, slug, practiceArea, depth, conceptCount, articleCount,
    children: [{ id, name, slug, conceptCount, articleCount }]
  }]
}
```

### GET /api/temas/[slug]

Detalle de un tema con conceptos y guia.

```typescript
Response: {
  id, name, slug, description, practiceArea,
  parent: { id, name, slug } | null,
  children: [{ id, name, slug, conceptCount }],
  concepts: [{ id, name, slug, definition, sourceCount }],
  guide: { id, title, slug, content, sections, status } | null,
  articleCount
}
```

### GET /api/guias/[slug]

Contenido completo de una guia legal.

```typescript
Response: {
  id, title, slug, content, sections,
  topic: { id, name, slug, practiceArea },
  articleCount, status
}
```

---

## Tipos TypeScript nuevos

```typescript
// src/types/knowledge.ts

export interface LegalConceptSummary {
  id: string;
  name: string;
  slug: string;
  definition: string;
  practiceArea: string | null;
  sourceCount: number;
  topicName: string | null;
  topicSlug: string | null;
}

export interface LegalConceptDetail extends LegalConceptSummary {
  topic: { id: string; name: string; slug: string } | null;
  articles: ConceptArticleLink[];
  jurisprudence: ConceptJurisprudenceLink[];
  relatedConcepts: { id: string; name: string; slug: string }[];
}

export interface ConceptArticleLink {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  relevance: number;
  snippet: string;
}

export interface ConceptJurisprudenceLink {
  id: string;
  rubro: string;
  tipo: string;
  relevance: number;
}

export interface LegalTopicNode {
  id: string;
  name: string;
  slug: string;
  practiceArea: string;
  depth: number;
  conceptCount: number;
  articleCount: number;
  children: LegalTopicNode[];
}

export interface LegalGuideData {
  id: string;
  title: string;
  slug: string;
  content: string;
  sections: GuideSection[];
  topic: { id: string; name: string; slug: string; practiceArea: string };
  articleCount: number;
  status: string;
}

export interface GuideSection {
  title: string;
  content: string;
  articleRefs: string[];
}
```

---

## Archivos afectados

### Nuevos
- `prisma/migrations/14_knowledge_graph/migration.sql`
- `src/types/knowledge.ts`
- `src/app/api/conceptos/route.ts`
- `src/app/api/conceptos/[slug]/route.ts`
- `src/app/api/temas/route.ts`
- `src/app/api/temas/[slug]/route.ts`
- `src/app/api/guias/[slug]/route.ts`
- `scripts/extract-concepts.ts`
- `scripts/seed-topics.ts`
- `scripts/generate-guides.ts`
- `scripts/link-jurisprudence.ts`
- `scraper/src/pipeline/juris_linker.py`

### Modificados
- `prisma/schema.prisma` — 5 new models + relations on Article, Jurisprudence
- `src/types/index.ts` — re-export from knowledge.ts
- `src/lib/search.ts` — extend to search concepts (optional)

---

## Criterios de exito

1. `SELECT COUNT(*) FROM legal_concepts` > 500
2. `SELECT COUNT(*) FROM legal_topics` >= 45 (seed) + AI additions
3. `SELECT COUNT(*) FROM legal_guides WHERE status = 'published'` >= 10
4. `SELECT COUNT(*) FROM concept_articles` > 2000
5. `SELECT COUNT(*) FROM article_jurisprudence` > 3000
6. `SELECT COUNT(*) FROM article_cidh` > 100
7. API `/api/conceptos?practiceArea=penal` retorna >50 conceptos
8. API `/api/temas` retorna arbol con 3 niveles
9. HNSW index creado en articles.embedding
