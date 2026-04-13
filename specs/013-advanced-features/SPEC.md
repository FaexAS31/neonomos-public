# SPEC 013 — Advanced Features (Funcionalidades Avanzadas)

## Objetivo

Con los cimientos de datos (009), el grafo de conocimiento (010), la IA funcional (011), y la UX de exploracion (012) en su lugar, el sistema esta listo para funcionalidades que lo diferencian de cualquier herramienta legal existente en Mexico. Esta spec cubre: subida y analisis de documentos, red de citaciones visual, comparacion de reformas, notificaciones en tiempo real, y expansion de fuentes.

## Dependencias

- Specs 009-012 completadas

## Decisiones de Diseno

| Decision | Opcion elegida | Alternativa descartada | Razon |
|----------|---------------|----------------------|-------|
| Upload de documentos | Almacenamiento en Supabase Storage | S3 directo | Ya usamos Supabase para Postgres; simplifica billing |
| Parsing de PDFs subidos | PyMuPDF (server-side) | Client-side PDF.js | El scraper ya usa PyMuPDF; reutilizar logica |
| Analisis AI de docs | GPT-4o (no mini) | GPT-4o-mini | Documentos legales requieren precision; costo justificado para feature premium |
| Visualizacion de citaciones | D3.js force-directed | @xyflow/react (eliminado) | D3 es mas ligero; solo necesitamos grafo simple sin edicion |
| Comparacion de reformas | Side-by-side diff | Inline diff | Side-by-side es mas claro para texto legal largo |
| Notificaciones real-time | Server-Sent Events (SSE) | WebSocket | SSE es suficiente (server→client unidireccional), nativo en browsers |
| Fuentes nuevas | NOMs primero, municipales despues | Municipal primero | NOMs tienen mas impacto para litigantes BC |

---

## Feature 1 — Subida y analisis de documentos

### Proposito

Los abogados litigantes trabajan con documentos: demandas, contratos, sentencias, actas. El sistema debe permitir subir un PDF y analizarlo contra el grafo de conocimiento: identificar articulos relevantes, conceptos aplicables, y jurisprudencia vinculada.

### Flujo de usuario

```
1. Usuario sube PDF en expediente
2. Sistema extrae texto (PyMuPDF)
3. Sistema genera embedding del documento
4. Sistema identifica:
   - Articulos citados (regex)
   - Articulos semanticamente relevantes (embedding similarity)
   - Conceptos aplicables (concept embedding similarity)
   - Jurisprudencia relevante (tesis embedding similarity)
5. Presenta resultados como "Analisis del documento"
6. Usuario puede agregar articulos encontrados al expediente
```

### Data Model

```prisma
model UploadedDocument {
  id            String   @id @default(uuid())
  expedienteId  String   @map("expediente_id")
  expediente    Expediente @relation(fields: [expedienteId], references: [id], onDelete: Cascade)
  fileName      String   @map("file_name") @db.VarChar(255)
  fileSize      Int      @map("file_size")
  mimeType      String   @map("mime_type") @db.VarChar(100)
  storagePath   String   @map("storage_path") @db.VarChar(500)
  extractedText String?  @map("extracted_text") @db.Text
  embedding     Unsupported("vector(1536)")?
  analysisResult Json?   @map("analysis_result")
  status        String   @default("uploaded") @db.VarChar(20)
  createdAt     DateTime @default(now()) @map("created_at")

  @@map("uploaded_documents")
  @@index([expedienteId])
  @@index([status])
}
```

**status**: `uploaded → extracting → analyzing → done → error`

**analysisResult** (JSONB):
```json
{
  "citedArticles": [
    { "articleNum": "123", "codeHint": "CPF", "articleId": "uuid-or-null" }
  ],
  "relevantArticles": [
    { "articleId": "uuid", "articleNum": "123", "codeName": "...", "relevance": 0.85 }
  ],
  "relevantConcepts": [
    { "conceptId": "uuid", "name": "Homicidio calificado", "relevance": 0.90 }
  ],
  "relevantJurisprudence": [
    { "jurisprudenceId": "uuid", "rubro": "...", "relevance": 0.82 }
  ],
  "summary": "El documento es una demanda penal por homicidio calificado...",
  "practiceArea": "penal"
}
```

### APIs

**POST /api/expedientes/[id]/documentos**
- Upload PDF (multipart/form-data)
- Max size: 10MB
- Allowed types: application/pdf
- Stores in Supabase Storage, creates UploadedDocument record
- Returns: `{ id, fileName, status: "uploaded" }`
- Rate limit: 5 uploads/min

**POST /api/documentos/[id]/analizar**
- Triggers async analysis pipeline
- Returns immediately: `{ status: "extracting" }`
- Background process:
  1. Extract text via API call to Python service (or inline Node PyMuPDF equivalent)
  2. Generate embedding
  3. Find cited articles (regex)
  4. Find relevant articles, concepts, jurisprudence (embedding similarity)
  5. Generate summary via GPT-4o
  6. Update status to "done" with analysisResult

**GET /api/documentos/[id]**
- Returns document with analysis result
- Polling by client until status = "done"

### UI

**DocumentAnalysis** component in expediente detail:
```
┌─ Documento: demanda_penal.pdf (2.4 MB) ──────────────┐
│ Estado: ✓ Analizado                                    │
│                                                         │
│ Resumen                                                 │
│ El documento es una demanda penal por homicidio...      │
│                                                         │
│ Articulos citados (4)                                   │
│ · Art. 123 Codigo Penal BC    [Ver] [Agregar]           │
│ · Art. 124 Codigo Penal BC    [Ver] [Agregar]           │
│                                                         │
│ Articulos relevantes (8)                                │
│ · Art. 125 Codigo Penal BC — 85% relevancia             │
│ · Art. 211 CNPP — 78% relevancia                        │
│                                                         │
│ Conceptos aplicables (3)                                │
│ · Homicidio calificado — 90%                            │
│ · Calificativas — 85%                                   │
│                                                         │
│ Jurisprudencia relevante (2)                            │
│ · HOMICIDIO CALIFICADO. ELEMENTOS... — 82%              │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

---

## Feature 2 — Red de citaciones visual

### Proposito

Para power users, una vista visual de como se conectan articulos, conceptos, y jurisprudencia. No un grafo generico — un grafo contextual centrado en lo que el usuario esta investigando.

### Alcance limitado

No se pretende construir un explorador de grafos completo. El objetivo es:
- Dado un articulo o concepto central, mostrar sus conexiones a 1 nivel de profundidad
- Nodos: articulos (rectangulo), conceptos (circulo), tesis (diamante)
- Edges: con labels de tipo de relacion
- Interactivo: click en nodo navega, hover muestra tooltip

### Implementacion

```typescript
// src/components/citation-graph.tsx
// Usa D3.js force-directed layout (no necesita @xyflow/react)

interface GraphNode {
  id: string;
  type: "article" | "concept" | "jurisprudence";
  label: string;
  data: { articleNum?: string; codeName?: string; rubro?: string };
}

interface GraphEdge {
  source: string;
  target: string;
  type: string;  // "cites" | "interpreted_by" | "derived_from"
  weight: number;
}
```

### API

**GET /api/grafo/[type]/[id]?depth=1**

Retorna nodos y edges centrados en el item solicitado:
```typescript
Response: {
  nodes: GraphNode[];
  edges: GraphEdge[];
  center: string;  // id del nodo central
}
```

Depth 1 = solo conexiones directas. Depth 2 = conexiones de conexiones (max).

### Ubicacion en UI

- Boton "Ver conexiones" en ArticleViewer y ConceptDetail
- Abre modal con grafo interactivo
- D3.js renderizado en canvas (performante para <200 nodos)

---

## Feature 3 — Comparacion de reformas side-by-side

### Problema actual

La pagina de cambios (`/app/cambios`) muestra una lista de cambios pero no permite comparar versiones de un articulo. El usuario ve "Articulo 123 fue modificado" pero no puede ver que cambio.

### Solucion

Vista side-by-side en `/app/articulo/[id]/comparar`:

```
┌──────────────────────────────────────────────────────────┐
│ Art. 123 — Codigo Penal BC                                │
│ Comparar versiones: [v3 ▼] ←→ [v4 (actual) ▼]           │
├──────────────────────┬───────────────────────────────────┤
│ Version 3            │ Version 4 (actual)                 │
│ Vigente: 2025-06-15  │ Vigente: 2025-12-01               │
│ Decreto: 123/2025    │ Decreto: 456/2025                  │
├──────────────────────┼───────────────────────────────────┤
│ El que prive de la   │ El que prive de la                │
│ vida a otro...       │ vida a otro...                    │
│                      │                                    │
│ [-Se aplicara pena-] │ [+Se aplicara sancion+]           │
│ [-de 8 a 20 anos-]  │ [+de 10 a 25 anos+]              │
│                      │                                    │
│ Las calificativas    │ Las calificativas                 │
│ son:                 │ son:                               │
│ I. Premeditacion     │ I. Premeditacion                  │
│ II. Ventaja          │ II. Ventaja                       │
│                      │ [+III. Traicion+]                 │
│                      │                                    │
└──────────────────────┴───────────────────────────────────┘
```

### Implementacion

Reutilizar `text-diff.ts` (`diffWords()`) que ya existe.

### API

**GET /api/articulos/[id]/comparar?v1=3&v2=4**

```typescript
Response: {
  article: { id, articleNum, codeId, codeName },
  left: {
    versionNumber: number,
    content: string,
    effectiveDate: string | null,
    decree: { number, publishDate } | null
  },
  right: { ... same ... },
  diff: DiffToken[]
}
```

### Componente

**ReformComparison** (`src/components/reform-comparison.tsx`)
- Selector de versiones (dropdowns)
- Render side-by-side con diff highlighting (verde = added, rojo = removed)
- Stats: palabras agregadas, eliminadas, % cambio
- Link al decreto fuente

### Ruta

`/app/articulo/[id]/comparar/page.tsx`
- Tambien accesible via boton "Comparar versiones" en ArticleHistory

---

## Feature 4 — Notificaciones en tiempo real (SSE)

### Problema actual

`NotificationBell` hace polling cada 60 segundos. Esto:
- No escala (100 usuarios = 100 req/min)
- No es real-time (60s delay)
- Desperdicia requests para usuarios sin notificaciones nuevas

### Solucion

Server-Sent Events (SSE) para push de notificaciones:

### API

**GET /api/notifications/stream**

```typescript
// SSE endpoint
export async function GET(request: NextRequest) {
  const auth = await requireAuth({ rateLimitKey: "notification-stream", maxRequests: 2 });
  if ("response" in auth) return auth.response;

  const stream = new ReadableStream({
    start(controller) {
      // Send initial unread count
      const count = await getUnreadCount(auth.session.user.id);
      controller.enqueue(`data: ${JSON.stringify({ type: "count", count })}\n\n`);

      // Poll DB every 10s (server-side, single query per user)
      const interval = setInterval(async () => {
        const count = await getUnreadCount(auth.session.user.id);
        controller.enqueue(`data: ${JSON.stringify({ type: "count", count })}\n\n`);
      }, 10000);

      // Cleanup on disconnect
      request.signal.addEventListener("abort", () => {
        clearInterval(interval);
        controller.close();
      });
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      "Connection": "keep-alive",
    },
  });
}
```

### Client update

```typescript
// NotificationBell — replace polling with SSE
useEffect(() => {
  const eventSource = new EventSource("/api/notifications/stream");

  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "count") {
      setUnreadCount(data.count);
    }
  };

  eventSource.onerror = () => {
    // Fallback to polling if SSE fails
    eventSource.close();
    startPolling();
  };

  return () => eventSource.close();
}, []);
```

**Ventajas**:
- Una conexion persistente por usuario (vs. 1 request/60s)
- Latencia: 10s max (vs. 60s)
- Graceful fallback a polling si SSE falla
- Menor carga de servidor (1 query/10s vs. 1 request/60s)

---

## Feature 5 — Expansion de fuentes: NOMs

### Proposito

Las Normas Oficiales Mexicanas (NOMs) son criticas para abogados que manejan regulacion (ambiental, salud, construccion, etc.). Agregar NOMs expande la cobertura de fuentes sin cambiar la arquitectura.

### Fuente de datos

Las NOMs se publican en el Diario Oficial de la Federacion (DOF):
- `dof.gob.mx` — busqueda de NOMs por materia
- Formato: HTML + PDF

### Data Model

No se necesita nuevo modelo. Las NOMs se almacenan como `LegalCode` con `codeType = "nom"`:

```yaml
# codes_noms.yaml
- code_id: "nom_001_semarnat_2021"
  name: "NOM-001-SEMARNAT-2021"
  code_type: "nom"
  source: "dof"
  source_url: "https://dof.gob.mx/..."
  jurisdiction: "federal"
```

Los articulos de las NOMs (secciones, numerales) se almacenan como `Article` normal.

### Schema update

Agregar "nom" al enum de codeType:
```prisma
// Ya existe como String, solo necesita validacion:
// codeType: codigo | ley | constitucion | organica | reglamento | nom
```

Agregar a `DOCUMENT_CATEGORY_LABELS`:
```typescript
export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  // ... existing ...
  nom: "Normas Oficiales Mexicanas",
};
```

### Scraper

Nuevo scraper: `scraper/src/scrapers/dof_scraper.py`
- Busca NOMs publicadas en DOF
- Parsea HTML o PDF de cada NOM
- Extrae secciones como articulos (article_num = "4.1", "4.2", etc.)
- Inserta con hierarchy (NOM > Capitulo > Seccion)

### Alcance

Fase 1: 20 NOMs mas relevantes para litigantes BC (ambiental, salud, construccion)
Fase 2: Expansion a todas las NOMs vigentes (~700+)

---

## Migracion consolidada

```sql
-- 16_advanced_features/migration.sql

-- Uploaded documents
CREATE TABLE uploaded_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  expediente_id UUID NOT NULL REFERENCES expedientes(id) ON DELETE CASCADE,
  file_name VARCHAR(255) NOT NULL,
  file_size INT NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  extracted_text TEXT,
  embedding vector(1536),
  analysis_result JSONB,
  status VARCHAR(20) NOT NULL DEFAULT 'uploaded',
  created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX idx_uploaded_docs_expediente ON uploaded_documents(expediente_id);
CREATE INDEX idx_uploaded_docs_status ON uploaded_documents(status);

-- NOM support: update document categories
-- (No schema change needed — codeType is already VARCHAR)
```

---

## Archivos afectados

### Nuevos
- `prisma/migrations/16_advanced_features/migration.sql`
- `src/app/api/expedientes/[id]/documentos/route.ts` — upload
- `src/app/api/documentos/[id]/route.ts` — get document
- `src/app/api/documentos/[id]/analizar/route.ts` — trigger analysis
- `src/app/api/grafo/[type]/[id]/route.ts` — graph data
- `src/app/api/articulos/[id]/comparar/route.ts` — version comparison
- `src/app/api/notifications/stream/route.ts` — SSE endpoint
- `src/app/app/articulo/[id]/comparar/page.tsx` — comparison view
- `src/components/document-analysis.tsx` — upload + analysis results
- `src/components/citation-graph.tsx` — D3 force graph
- `src/components/reform-comparison.tsx` — side-by-side diff
- `src/lib/document-analyzer.ts` — analysis pipeline
- `scraper/src/scrapers/dof_scraper.py` — NOM scraper
- `scraper/src/config/codes_noms.yaml` — NOM configurations

### Modificados
- `prisma/schema.prisma` — UploadedDocument model, Expediente relation
- `src/components/notification-bell.tsx` — SSE instead of polling
- `src/components/article-history.tsx` — "Comparar" button
- `src/types/index.ts` — DocumentCategory extended, GraphNode, GraphEdge
- `src/lib/legal-text-utils.ts` — NOM reference patterns (optional)

---

## Criterios de exito

1. Upload PDF → analysis completes in <30s for 10-page document
2. Analysis identifies >80% of cited articles correctly
3. Citation graph renders <200 nodes in <2s
4. Side-by-side comparison shows word-level diffs correctly
5. SSE notifications deliver in <10s (vs. 60s polling)
6. NOM scraper extracts >100 secciones from 20 NOMs
7. All new features accessible behind subscription paywall
