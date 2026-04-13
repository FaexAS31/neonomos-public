# SPEC 003 — Scraper de Jurisprudencia SCJN + Casos CIDH

## Objetivo

Incorporar jurisprudencia mexicana (SCJN) y casos de la Corte Interamericana de Derechos Humanos (CIDH) al sistema. Esto desbloquea las secciones "Jurisprudencia" y "CIDH" del Research Workspace (spec 001) y las "Interpretaciones jurisprudenciales" del Article View (spec 002).

## Alcance

### Fase 1 — Jurisprudencia SCJN
- Fuente: Semanario Judicial de la Federacion (SJF)
- URL base: sjf2.scjn.gob.mx (busqueda publica, sin auth)
- Contenido: Tesis aisladas y jurisprudencias
- Cobertura inicial: Materias Penal + Civil + Constitucional de 11a Epoca
- Estimacion: ~5,000-20,000 tesis relevantes para leyes en la BD

### Fase 2 — Casos CIDH
- Fuente: corteidh.or.cr (publicaciones de la Corte IDH)
- Contenido: Sentencias, opiniones consultivas, medidas provisionales
- Cobertura: Casos contra Mexico (prioritario) + casos emblemáticos de otros paises
- Estimacion: ~300-500 documentos relevantes

### Fase 3 — Vinculacion articulo-jurisprudencia
- Cross-referencing automatico via busqueda semantica
- Un articulo de ley se vincula a tesis que lo interpretan
- Una tesis se vincula a articulos que menciona

---

## Data Model

### Tabla `jurisprudence` (tesis y jurisprudencias SCJN)

```sql
CREATE TABLE jurisprudence (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registro_digital  TEXT UNIQUE NOT NULL,
  tipo              TEXT NOT NULL,           -- 'jurisprudencia' | 'tesis_aislada'
  epoca             TEXT,                    -- '11a', '10a', etc.
  instancia         TEXT,                    -- 'Pleno', 'Primera Sala', 'Segunda Sala', 'TCC'
  materia           TEXT[] DEFAULT '{}',     -- {'Penal','Civil','Constitucional',...}
  tesis_num         TEXT,                    -- '1a./J. 34/2020' (referencia alfanumerica)
  rubro             TEXT NOT NULL,           -- titulo/encabezado de la tesis
  texto             TEXT NOT NULL,           -- texto completo
  precedentes       TEXT,                    -- info de precedentes que forman la jurisprudencia
  source_url        TEXT,
  content_hash      TEXT,                    -- SHA-256 del texto
  embedding         vector(1536),
  scraped_at        TIMESTAMP DEFAULT now(),
  created_at        TIMESTAMP DEFAULT now(),
  updated_at        TIMESTAMP DEFAULT now()
);

CREATE INDEX idx_jurisprudence_tipo ON jurisprudence(tipo);
CREATE INDEX idx_jurisprudence_materia ON jurisprudence USING GIN(materia);
CREATE INDEX idx_jurisprudence_epoca ON jurisprudence(epoca);
CREATE INDEX idx_jurisprudence_instancia ON jurisprudence(instancia);
CREATE INDEX idx_jurisprudence_tesis_num ON jurisprudence(tesis_num);
```

### Tabla `cidh_cases` (casos CIDH)

```sql
CREATE TABLE cidh_cases (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_name     TEXT NOT NULL,               -- 'Radilla Pacheco vs. Mexico'
  case_number   TEXT,                        -- numero de serie si existe
  country       TEXT,                        -- 'Mexico', 'Colombia', etc.
  decision_date DATE,
  case_type     TEXT,                        -- 'sentencia' | 'opinion_consultiva' | 'medidas_provisionales'
  summary       TEXT,                        -- resumen corto
  full_text     TEXT NOT NULL,               -- texto completo (puede ser largo)
  source_url    TEXT,
  content_hash  TEXT,
  embedding     vector(1536),
  scraped_at    TIMESTAMP DEFAULT now(),
  created_at    TIMESTAMP DEFAULT now(),
  updated_at    TIMESTAMP DEFAULT now()
);

CREATE INDEX idx_cidh_country ON cidh_cases(country);
CREATE INDEX idx_cidh_case_type ON cidh_cases(case_type);
CREATE INDEX idx_cidh_date ON cidh_cases(decision_date);
```

### Tabla `article_jurisprudence` (vinculo articulo-tesis)

```sql
CREATE TABLE article_jurisprudence (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id        UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  jurisprudence_id  UUID NOT NULL REFERENCES jurisprudence(id) ON DELETE CASCADE,
  relevance_score   FLOAT DEFAULT 1.0,
  discovery_method  TEXT DEFAULT 'semantic',  -- 'semantic' | 'regex' | 'manual'
  context           TEXT,                     -- fragmento que justifica la vinculacion
  created_at        TIMESTAMP DEFAULT now(),
  UNIQUE(article_id, jurisprudence_id)
);

CREATE INDEX idx_aj_article ON article_jurisprudence(article_id);
CREATE INDEX idx_aj_jurisprudence ON article_jurisprudence(jurisprudence_id);
```

### Tabla `article_cidh` (vinculo articulo-caso CIDH)

```sql
CREATE TABLE article_cidh (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id    UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  cidh_case_id  UUID NOT NULL REFERENCES cidh_cases(id) ON DELETE CASCADE,
  relevance_score FLOAT DEFAULT 1.0,
  discovery_method TEXT DEFAULT 'semantic',
  context       TEXT,
  created_at    TIMESTAMP DEFAULT now(),
  UNIQUE(article_id, cidh_case_id)
);

CREATE INDEX idx_ac_article ON article_cidh(article_id);
CREATE INDEX idx_ac_cidh ON article_cidh(cidh_case_id);
```

---

## Prisma Schema

```prisma
model Jurisprudence {
  id               String   @id @default(uuid())
  registroDigital  String   @unique @map("registro_digital")
  tipo             String                        // 'jurisprudencia' | 'tesis_aislada'
  epoca            String?
  instancia        String?
  materia          String[]
  tesisNum         String?  @map("tesis_num")
  rubro            String
  texto            String
  precedentes      String?
  sourceUrl        String?  @map("source_url")
  contentHash      String?  @map("content_hash")
  embedding        Unsupported("vector(1536)")?
  scrapedAt        DateTime @default(now()) @map("scraped_at")
  createdAt        DateTime @default(now()) @map("created_at")
  updatedAt        DateTime @updatedAt @map("updated_at")

  articleLinks     ArticleJurisprudence[]

  @@index([tipo])
  @@index([epoca])
  @@index([instancia])
  @@map("jurisprudence")
}

model CidhCase {
  id            String    @id @default(uuid())
  caseName      String    @map("case_name")
  caseNumber    String?   @map("case_number")
  country       String?
  decisionDate  DateTime? @map("decision_date") @db.Date
  caseType      String?   @map("case_type")
  summary       String?
  fullText      String    @map("full_text")
  sourceUrl     String?   @map("source_url")
  contentHash   String?   @map("content_hash")
  embedding     Unsupported("vector(1536)")?
  scrapedAt     DateTime  @default(now()) @map("scraped_at")
  createdAt     DateTime  @default(now()) @map("created_at")
  updatedAt     DateTime  @updatedAt @map("updated_at")

  articleLinks  ArticleCidh[]

  @@index([country])
  @@index([caseType])
  @@map("cidh_cases")
}

model ArticleJurisprudence {
  id               String  @id @default(uuid())
  articleId        String  @map("article_id")
  jurisprudenceId  String  @map("jurisprudence_id")
  relevanceScore   Float   @default(1.0) @map("relevance_score")
  discoveryMethod  String  @default("semantic") @map("discovery_method")
  context          String?
  createdAt        DateTime @default(now()) @map("created_at")

  article        Article        @relation(fields: [articleId], references: [id], onDelete: Cascade)
  jurisprudence  Jurisprudence  @relation(fields: [jurisprudenceId], references: [id], onDelete: Cascade)

  @@unique([articleId, jurisprudenceId])
  @@index([articleId])
  @@index([jurisprudenceId])
  @@map("article_jurisprudence")
}

model ArticleCidh {
  id             String  @id @default(uuid())
  articleId      String  @map("article_id")
  cidhCaseId     String  @map("cidh_case_id")
  relevanceScore Float   @default(1.0) @map("relevance_score")
  discoveryMethod String @default("semantic") @map("discovery_method")
  context        String?
  createdAt      DateTime @default(now()) @map("created_at")

  article   Article  @relation(fields: [articleId], references: [id], onDelete: Cascade)
  cidhCase  CidhCase @relation(fields: [cidhCaseId], references: [id], onDelete: Cascade)

  @@unique([articleId, cidhCaseId])
  @@index([articleId])
  @@index([cidhCaseId])
  @@map("article_cidh")
}
```

Agregar relaciones inversas en model Article:
```prisma
model Article {
  // ... campos existentes ...
  jurisprudenceLinks  ArticleJurisprudence[]
  cidhLinks           ArticleCidh[]
}
```

---

## Scraper Architecture

### Principio: Reusar infraestructura, pipeline separado

La jurisprudencia NO es "articulos de ley". Tiene estructura diferente, fuente diferente, y modelo diferente. Por lo tanto:

- **Reusar**: HttpClient, Settings, CLI patterns, embedding generation, logging
- **Nuevo**: JurisprudencePipeline, JurisprudenceLoader, scrapers especificos
- **No forzar**: No meter jurisprudencia en el pipeline de articulos existente

### Nuevos archivos en scraper/

```
scraper/src/
├── scrapers/
│   ├── sjf_scraper.py          # Scraper del Semanario Judicial de la Federacion
│   └── cidh_scraper.py         # Scraper de corteidh.or.cr
├── pipeline/
│   ├── juris_pipeline.py       # Pipeline orquestador para jurisprudencia
│   └── juris_loader.py         # DB operations para jurisprudencia y CIDH
├── parsers/
│   └── sjf_parser.py           # Parser de respuestas del SJF
├── config/
│   └── juris_config.yaml       # Configuracion de materias, epocas, filtros
└── models/
    └── jurisprudence.py        # Dataclasses: RawTesis, ParsedTesis, RawCidhCase, etc.
```

### SJF Scraper (`sjf_scraper.py`)

Estrategia de scraping del Semanario Judicial de la Federacion:

1. **Descubrimiento**: El SJF expone busqueda publica. Navegar por:
   - Materia (Penal, Civil, Constitucional, etc.)
   - Epoca (11a Epoca prioritaria)
   - Tipo (Jurisprudencia primero, luego tesis aisladas)
   - Paginacion de resultados

2. **Extraccion**: Para cada tesis:
   - registro_digital (ID unico)
   - tesis_num (referencia: "1a./J. 34/2020")
   - rubro (titulo)
   - texto (contenido completo)
   - instancia, materia, epoca
   - precedentes

3. **Rate limiting**: Respetar delay entre requests (2-3 seg para no sobrecargar)
4. **Incrementalidad**: Usar content_hash para detectar cambios
5. **Resiliencia**: Retry con backoff exponencial (ya existe en HttpClient)

```python
class SjfScraper:
    """Scraper del Semanario Judicial de la Federacion."""

    async def scrape_by_materia(
        self, materia: str, epoca: str = "11a", tipo: str | None = None
    ) -> AsyncGenerator[RawTesis, None]:
        """Yield tesis de una materia/epoca especifica."""
        ...

    async def scrape_detail(self, registro_digital: str) -> RawTesis:
        """Obtener detalle completo de una tesis."""
        ...
```

### CIDH Scraper (`cidh_scraper.py`)

Estrategia para corteidh.or.cr:

1. **Descubrimiento**: Navegar indice de casos por pais
2. **Prioridad**: Mexico primero, luego casos emblemáticos de otros paises
3. **Extraccion**: Nombre del caso, fecha, tipo, texto completo (puede ser muy largo)
4. **Chunking**: Casos CIDH pueden tener 100+ paginas. Se almacena texto completo pero el embedding se genera sobre el resumen + parrafos clave

```python
class CidhScraper:
    """Scraper de la Corte Interamericana de Derechos Humanos."""

    async def scrape_cases_by_country(
        self, country: str = "Mexico"
    ) -> AsyncGenerator[RawCidhCase, None]:
        """Yield casos de un pais especifico."""
        ...
```

### Jurisprudence Pipeline (`juris_pipeline.py`)

Pipeline separado del de articulos:

```python
class JurisprudencePipeline:
    """Pipeline de scraping para jurisprudencia y casos CIDH."""

    async def run_sjf(
        self,
        materias: list[str],
        epoca: str = "11a",
        dry_run: bool = False,
    ) -> JurisStats:
        """
        1. Scrape tesis del SJF por materia
        2. Parse y normalizar
        3. Diff contra hashes existentes
        4. Generar embeddings para nuevas/modificadas
        5. Upsert en tabla jurisprudence
        """
        ...

    async def run_cidh(
        self,
        countries: list[str] = ["Mexico"],
        dry_run: bool = False,
    ) -> CidhStats:
        """Pipeline similar para casos CIDH."""
        ...

    async def link_articles(
        self,
        batch_size: int = 50,
        similarity_threshold: float = 0.7,
    ) -> LinkStats:
        """
        Cross-reference: vincular articulos con jurisprudencia.
        Para cada tesis, buscar articulos semanticamente similares.
        Para cada articulo, buscar tesis que lo mencionan (regex en texto).
        """
        ...
```

### Vinculacion articulo-jurisprudencia

Dos estrategias complementarias:

1. **Regex**: Buscar en el texto de tesis menciones a articulos especificos
   - Pattern: `art[ií]culo\s+(\d+[\s\w]*)\s+del?\s+(C[oó]digo|Ley|Constituci[oó]n)\s+`
   - Extraer numero de articulo + nombre de ley → match contra `articles` table

2. **Semantica**: Para cada tesis, generar embedding y buscar articulos mas cercanos
   - Umbral de similitud alto (0.7+) para evitar falsos positivos
   - Batch processing: 50 tesis por ejecucion

---

## CLI

Nuevos comandos en `jm-scrape`:

```bash
# Scrape jurisprudencia del SJF
jm-scrape juris run --materia penal [--epoca 11a] [--tipo jurisprudencia] [--dry-run]
jm-scrape juris run --materia civil,penal,constitucional

# Scrape casos CIDH
jm-scrape cidh run [--country mexico] [--dry-run]

# Vincular articulos con jurisprudencia
jm-scrape juris link [--batch-size 50] [--threshold 0.7]

# Estadisticas
jm-scrape juris stats
jm-scrape cidh stats
```

---

## Search Integration

### Extender `/api/buscar`

Busqueda unificada que consulta las 3 tablas:

```typescript
// search.ts
export async function unifiedSearch(
  queryEmbedding: number[],
  codeId?: string,
  limit: number = 10
): Promise<UnifiedSearchResults> {
  const [articles, jurisprudence, cidhCases] = await Promise.all([
    semanticSearch(queryEmbedding, codeId, limit),
    jurisprudenceSearch(queryEmbedding, limit),
    cidhSearch(queryEmbedding, Math.min(limit, 5)),
  ]);

  return { articles, jurisprudence, cidhCases };
}
```

### Nuevos tipos TypeScript

```typescript
interface JurisprudenceResult {
  id: string;
  registroDigital: string;
  tipo: "jurisprudencia" | "tesis_aislada";
  tesisNum: string | null;
  rubro: string;
  texto: string;      // truncado a 300 chars en resultados
  instancia: string | null;
  materia: string[];
  relevance: number;
}

interface CidhResult {
  id: string;
  caseName: string;
  country: string | null;
  decisionDate: string | null;
  caseType: string | null;
  summary: string | null;
  relevance: number;
}

interface UnifiedSearchResults {
  articles: SearchResult[];
  jurisprudence: JurisprudenceResult[];
  cidhCases: CidhResult[];
}
```

---

## Integracion con specs existentes

### Spec 001 (Research Workspace)
- Los resultados agrupados ahora tienen datos reales para las 3 secciones
- `GroupedResults` renderiza: Leyes (existente) + Jurisprudencia (nuevo) + CIDH (nuevo)
- Pin funciona para los 3 tipos

### Spec 002 (Article View)
- `GuidedKnowledgePath.caseInterpretations` se llena con datos de `article_jurisprudence`
- `RelationsSection` puede mostrar tesis vinculadas ademas de articulos
- El article detail API retorna jurisprudencia vinculada

---

## Estimaciones

### Volumen de datos
| Fuente | Estimacion | Embedding cost |
|--------|-----------|----------------|
| SJF — Jurisprudencia (Penal+Civil+Const, 11a epoca) | ~5,000 tesis | ~$0.04 |
| SJF — Tesis aisladas (mismas materias) | ~15,000 tesis | ~$0.11 |
| CIDH — Casos Mexico | ~50 sentencias | ~$0.001 |
| CIDH — Casos emblemáticos otros paises | ~200 sentencias | ~$0.002 |

Total embedding cost: ~$0.15 (despreciable)

### Tiempo de scraping
- SJF: ~2-4 horas con 2 seg delay entre requests (5000 tesis)
- CIDH: ~30 min (50 casos Mexico)
- Vinculacion: ~1 hora (batch de embeddings + comparacion)

### Storage
- Texto promedio tesis: ~2KB → 5000 tesis = ~10MB texto
- Embeddings: 5000 * 1536 * 4 bytes = ~30MB
- Casos CIDH son mas largos pero menos cantidad
- Total estimado: <100MB adicionales en DB
