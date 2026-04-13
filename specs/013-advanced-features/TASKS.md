# TASKS 013 — Advanced Features

## Dependencias

- Specs 009-012 completadas

---

## Fase 0 — Prerequisitos

- [ ] **T0.1** Verificar que el grafo de conocimiento esta funcional
  ```sql
  SELECT COUNT(*) FROM legal_concepts;         -- > 500
  SELECT COUNT(*) FROM article_jurisprudence;  -- > 3000
  SELECT COUNT(*) FROM concept_articles;       -- > 2000
  ```

- [ ] **T0.2** Verificar Supabase Storage configurado
  - Bucket para documentos creado
  - Variables de entorno disponibles

- [ ] **T0.3** Verificar D3.js disponible
  ```bash
  npm list d3-force d3-selection
  ```
  - Si no instalado: `npm install d3-force d3-selection @types/d3-force @types/d3-selection`

---

## Parte A — Subida y analisis de documentos

### Fase A1 — Schema y storage

- [ ] **TA1.1** Crear migracion `16_advanced_features`
  - Tabla uploaded_documents: id, expediente_id (FK CASCADE), file_name, file_size, mime_type, storage_path, extracted_text, embedding vector(1536), analysis_result (JSONB), status, created_at
  - Indexes: expediente_id, status

- [ ] **TA1.2** Actualizar `prisma/schema.prisma`
  - Modelo UploadedDocument
  - Relacion Expediente → UploadedDocument[]
  - Dependencias: TA1.1

- [ ] **TA1.3** `npx prisma generate` y migrar
  - Dependencias: TA1.2

- [ ] **TA1.4** Configurar Supabase Storage bucket
  - Crear bucket "documents" (privado)
  - Max file size: 10MB
  - Allowed types: application/pdf

### Fase A2 — APIs de documentos

- [ ] **TA2.1** Crear `src/app/api/expedientes/[id]/documentos/route.ts`
  - POST: upload PDF (multipart/form-data)
  - Validar: auth, ownership, file size (<10MB), mime type (PDF)
  - Upload a Supabase Storage
  - Crear UploadedDocument con status "uploaded"
  - Rate limit: 5/min
  - GET: listar documentos del expediente

- [ ] **TA2.2** Crear `src/app/api/documentos/[id]/route.ts`
  - GET: retornar documento con analysis_result
  - Validar ownership via expediente
  - DELETE: eliminar documento + file de storage

- [ ] **TA2.3** Crear `src/lib/document-analyzer.ts`
  - Funcion `analyzeDocument(documentId: string)`
  - Pipeline:
    1. Fetch PDF from storage
    2. Extract text (pdf-parse o llamada a servicio Python)
    3. Generate embedding
    4. Find cited articles (regex: parseArticleReference)
    5. Find relevant articles (embedding similarity, top 10)
    6. Find relevant concepts (embedding similarity, top 5)
    7. Find relevant jurisprudence (embedding similarity, top 5)
    8. Generate summary (GPT-4o)
    9. Update analysisResult + status = "done"
  - Error handling: update status = "error" on failure

- [ ] **TA2.4** Crear `src/app/api/documentos/[id]/analizar/route.ts`
  - POST: trigger analysis
  - Ejecutar analyzeDocument en background (no bloquear response)
  - Retornar `{ status: "extracting" }`
  - Rate limit: 3/min

### Fase A3 — UI de documentos

- [ ] **TA3.1** Crear `src/components/document-analysis.tsx`
  - Upload dropzone (drag & drop o click)
  - Progress indicator durante analysis
  - Polling status cada 3s hasta done/error
  - Render analysis results:
    - Summary
    - Cited articles (con links y boton "Agregar a expediente")
    - Relevant articles (con relevancia visual)
    - Relevant concepts (con links a /app/concepto/[slug])
    - Relevant jurisprudence
  - Dependencias: TA2.1, TA2.4

- [ ] **TA3.2** Integrar en expediente detail page
  - Agregar seccion "Documentos" en /app/expedientes/[id]
  - Mostrar lista de documentos subidos
  - Upload button
  - Dependencias: TA3.1

- [ ] **TA3.3** Test manual: subir PDF, verificar analisis
  - Dependencias: TA3.2

---

## Parte B — Red de citaciones visual

### Fase B1 — API de grafo

- [ ] **TB1.1** Crear `src/app/api/grafo/[type]/[id]/route.ts`
  - GET: retornar nodos y edges
  - type: "article" | "concept" | "jurisprudence"
  - Query param: depth=1 (default) o depth=2
  - Para article: cargar ArticleRelation (article→article) + ConceptArticle (article→concept) + ArticleJurisprudence (article→juris)
  - Para concept: cargar ConceptArticle (concept→articles) + ConceptJurisprudence (concept→juris) + conceptos del mismo topic
  - Limit: max 100 nodos, max 200 edges
  - Rate limit: 30/min

### Fase B2 — Componente de grafo

- [ ] **TB2.1** Instalar D3 dependencies
  ```bash
  npm install d3-force d3-selection d3-zoom @types/d3-force @types/d3-selection @types/d3-zoom
  ```

- [ ] **TB2.2** Crear `src/components/citation-graph.tsx`
  - D3 force-directed layout en SVG
  - Nodos por tipo: articulo (rectangulo azul), concepto (circulo verde), jurisprudencia (diamante naranja)
  - Labels con truncamiento
  - Edges con labels de tipo (finos, grises)
  - Zoom/pan con d3-zoom
  - Click en nodo: navegar a pagina correspondiente
  - Hover en nodo: tooltip con info completa
  - Responsive: ocupa ancho de contenedor
  - Loading state mientras fetch
  - Dependencias: TB2.1

- [ ] **TB2.3** Crear modal wrapper
  - Dialog que contiene CitationGraph
  - Boton "Ver conexiones" que abre el modal
  - Full width, 80vh height

- [ ] **TB2.4** Integrar en ArticleViewer y ConceptDetail
  - Agregar boton "Ver conexiones" en header actions
  - Pasar type + id como props
  - Dependencias: TB2.2, TB2.3

- [ ] **TB2.5** Test manual: abrir grafo para articulo con muchas relaciones
  - Verificar performance con <200 nodos
  - Verificar interactividad (zoom, click, hover)
  - Dependencias: TB2.4

---

## Parte C — Comparacion de reformas

### Fase C1 — API de comparacion

- [ ] **TC1.1** Crear `src/app/api/articulos/[id]/comparar/route.ts`
  - GET con query params: v1 (version number), v2 (version number)
  - Si no se proveen, usar penultima y ultima version
  - Cargar ambas versiones de article_versions
  - Generar diff con diffWords() de text-diff.ts
  - Response: article info, left version, right version, diff tokens
  - Rate limit: 30/min

### Fase C2 — UI de comparacion

- [ ] **TC2.1** Crear `src/components/reform-comparison.tsx`
  - Selectores de version (dropdown con version numbers + dates)
  - Render side-by-side:
    - Columna izquierda: version anterior con [-removed-] highlighting (rojo)
    - Columna derecha: version actual con [+added+] highlighting (verde)
  - Stats bar: N palabras agregadas, M eliminadas, % cambio
  - Scroll sincronizado entre columnas
  - Metadata: effective date, decreto, gazette
  - Dependencias: TC1.1

- [ ] **TC2.2** Crear `src/app/app/articulo/[id]/comparar/page.tsx`
  - Client component (needs interactivity)
  - Fetch comparison data
  - Render ReformComparison
  - Breadcrumb: Articulo > Art. 123 > Comparar versiones
  - Dependencias: TC2.1

- [ ] **TC2.3** Agregar boton "Comparar" en ArticleHistory
  - Link a /app/articulo/[id]/comparar
  - Solo visible si article.versionCount > 1
  - Dependencias: TC2.2

- [ ] **TC2.4** Test manual: comparar versiones de articulo reformado
  - Verificar diff correcto
  - Verificar selectores de version
  - Verificar responsive
  - Dependencias: TC2.3

---

## Parte D — Notificaciones SSE

### Fase D1 — Endpoint SSE

- [ ] **TD1.1** Crear `src/app/api/notifications/stream/route.ts`
  - GET: retorna ReadableStream con SSE format
  - Auth check al inicio
  - Enviar unread count al conectar
  - Poll DB cada 10s, enviar si cambio
  - AbortController cleanup en disconnect
  - Content-Type: text/event-stream
  - Rate limit: 2 streams per user (prevent duplicates)

### Fase D2 — Client update

- [ ] **TD2.1** Modificar `src/components/notification-bell.tsx`
  - Reemplazar setInterval polling con EventSource
  - EventSource URL: /api/notifications/stream
  - onmessage: actualizar unread count
  - onerror: fallback a polling (setInterval 60s)
  - Cleanup: close EventSource en unmount
  - Dependencias: TD1.1

- [ ] **TD2.2** Test manual: verificar SSE
  - Abrir pagina, verificar conexion SSE en DevTools
  - Crear notificacion manualmente en DB, verificar que aparece en <10s
  - Desconectar internet, verificar fallback a polling
  - Dependencias: TD2.1

---

## Parte E — Expansion de fuentes (NOMs)

### Fase E1 — Scraper de NOMs

- [ ] **TE1.1** Crear `scraper/src/scrapers/dof_scraper.py`
  - Buscar NOMs publicadas en dof.gob.mx
  - Parsear HTML o PDF de cada NOM
  - Extraer secciones como articulos (article_num = "4.1", "4.2", etc.)
  - Hierarchy: NOM > Capitulo > Seccion
  - Respetar rate limiting del DOF

- [ ] **TE1.2** Crear `scraper/src/config/codes_noms.yaml`
  - 20 NOMs prioritarias para litigantes BC
  - Materias: ambiental, salud, construccion, laboral
  - code_type: "nom"

- [ ] **TE1.3** Agregar "nom" a DocumentCategory
  - Actualizar `src/types/index.ts`: agregar "nom" a DocumentCategory
  - Actualizar DOCUMENT_CATEGORY_LABELS
  - Actualizar DOCUMENT_CATEGORY_ORDER

- [ ] **TE1.4** Ejecutar scraper de NOMs
  ```bash
  jm-scrape run --source dof --dry-run
  jm-scrape run --source dof
  ```
  - Dependencias: TE1.1, TE1.2

- [ ] **TE1.5** Validar carga
  ```sql
  SELECT COUNT(*) FROM legal_codes WHERE code_type = 'nom';
  SELECT COUNT(*) FROM articles a
  JOIN legal_codes lc ON a.code_id = lc.id
  WHERE lc.code_type = 'nom';
  ```
  - Dependencias: TE1.4

---

## Fase Final — Validacion integral

- [ ] **TF.1** Build y tests
  ```bash
  npm run build && npm test && cd scraper && pytest
  ```

- [ ] **TF.2** Validar criterios de exito
  - Document upload + analysis < 30s
  - Citation graph renders < 2s
  - Side-by-side diff correct
  - SSE notifications < 10s latency
  - NOM data loaded

- [ ] **TF.3** Performance audit
  - Verificar que SSE no causa memory leaks
  - Verificar que D3 graph no bloquea main thread
  - Verificar que document analysis no bloquea API server

- [ ] **TF.4** Documentar en AUDIT.md

---

## Orden de implementacion

```
T0.1-T0.3 (prerequisitos)
    ↓
Parte A (documentos)     ← puede ir paralelo → Parte B (grafo)
    ↓                                               ↓
Parte C (comparacion)    ← puede ir paralelo → Parte D (SSE)
    ↓                                               ↓
    └──────────────────┬────────────────────────────┘
                       ↓
                 Parte E (NOMs)
                       ↓
                 TF.1-TF.4 (validacion)
```

**Nota**: Cada parte (A-E) es independiente y puede implementarse en cualquier orden. El orden sugerido prioriza por impacto al usuario:
1. **Comparacion de reformas** (C) — bajo esfuerzo, alto impacto, usa codigo existente
2. **SSE notificaciones** (D) — bajo esfuerzo, mejora escalabilidad
3. **Red de citaciones** (B) — medio esfuerzo, diferenciador visual
4. **Upload documentos** (A) — alto esfuerzo, alto impacto
5. **NOMs** (E) — medio esfuerzo, expansion de contenido

## Estimacion

- Parte A (documentos): 12-16 horas
- Parte B (grafo): 8-10 horas
- Parte C (comparacion): 4-6 horas
- Parte D (SSE): 3-4 horas
- Parte E (NOMs): 8-12 horas
- Validacion: 2-3 horas

**Total: ~40-50 horas**
