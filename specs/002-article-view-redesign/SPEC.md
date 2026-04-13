# SPEC 002 — Article View Redesign

## Objetivo

Redisenar la vista de articulo (`/app/articulo/[id]`) para guiar al usuario no-tecnico a traves del contenido legal con una estructura de conocimiento progresiva.

Reemplazar la dependencia en exploracion tipo grafo por una interfaz guiada que responde:
- Que significa este articulo
- Que conceptos lo sustentan
- Como se interpreta
- Que otros articulos se relacionan

## Ruta: `/app/articulo/[id]`

---

## Estructura de la pagina

```
Articulo [num]
│
├── Breadcrumb (existente — sin cambios)
├── Heading + acciones (existente — sin cambios)
├── Vigency bar (existente — sin cambios)
│
├── [NUEVO] Resumen simple
│   Explicacion en lenguaje llano, 3-4 oraciones.
│
├── Contenido del articulo (existente — sin cambios)
│   Card con HighlightedContent
│
├── [NUEVO] Ruta de conocimiento guiada
│   ├── Concepto central
│   ├── Requisitos legales / Elementos
│   ├── Interpretaciones jurisprudenciales
│   └── Significado jurisprudencial
│
├── Articulos relacionados (existente — REFORMAR)
│   RelationsSection simplificada y priorizada
│
├── Historial de versiones (existente — sin cambios)
├── Navegacion entre articulos (existente — sin cambios)
└── Feedback widget (existente — sin cambios)
```

---

## Secciones nuevas

### 1. Resumen simple (`ArticleSummary`)

**Proposito**: Explicar el articulo en lenguaje llano para no-abogados.

**Reglas**:
- Maximo 3-4 oraciones
- Debe ser comprensible por alguien sin formacion legal
- Explica el proposito legal del articulo
- NO es una paráfrasis, es una explicacion del "para que sirve"

**Fuente de datos**:

Fase 1 — Sin AI en tiempo real:
- Campo `summary` en tabla `articles` (nullable, TEXT)
- Generado offline via pipeline batch (OpenAI GPT-4o-mini)
- Si no existe summary, mostrar placeholder: "Resumen en preparacion"
- El pipeline genera summaries incrementalmente (no bloquea UI)

Fase 2 — Con AI en tiempo real (futuro):
- Endpoint `/api/articulos/[id]/summary` que genera bajo demanda
- Cacheado en tabla despues de generarse
- Rate limited a 5 req/min por usuario

**UI**:
- Posicion: inmediatamente debajo del vigency bar, antes del contenido
- Fondo sutil diferenciado (bg-blue-50/50 dark:bg-blue-950/20)
- Borde izquierdo azul (border-l-2 border-l-blue-500)
- Icono de "bombilla" o "info"
- Colapsable (abierto por defecto)
- Texto en font-size un poco mas grande que el body (text-sm leading-relaxed)

**Migracion de DB**:
```sql
ALTER TABLE articles ADD COLUMN summary TEXT;
```

### 2. Ruta de conocimiento guiada (`GuidedKnowledgePath`)

**Proposito**: Guiar al usuario paso a paso por el entendimiento legal del articulo.

**Subsecciones**:

#### 2a. Concepto central
- Idea legal principal que regula el articulo
- 1-2 parrafos
- Tono educativo, no tecnico

#### 2b. Requisitos legales / Elementos
- Lista de elementos que deben existir para que la regla aplique
- Formato: lista con viñetas o numerada
- Cada elemento con explicacion breve

#### 2c. Interpretaciones jurisprudenciales
- Tesis o jurisprudencia real que interpreta el articulo
- Links a fuente si disponible
- **Dato: NO EXISTE en la BD actualmente**

#### 2d. Significado jurisprudencial
- Como los tribunales comunmente interpretan o aplican la regla
- Patrones de interpretacion
- **Dato: NO EXISTE en la BD actualmente**

**Fuente de datos**:

Fase 1 — Concepto central y requisitos:
- Campo `knowledge_path` en tabla `articles` (nullable, JSONB)
- Estructura:
```json
{
  "coreConcept": "El articulo regula...",
  "legalRequirements": [
    { "element": "Dolo", "explanation": "..." },
    { "element": "Resultado material", "explanation": "..." }
  ],
  "caseInterpretations": [],
  "jurisprudentialMeaning": null
}
```
- Generado offline via pipeline batch
- Si no existe, mostrar: "Analisis en preparacion"

Fase 2 — Interpretaciones y significado jurisprudencial:
- Requiere schema de jurisprudencia (tablas, scraper, embeddings)
- Se llena cuando existan datos de SCJN

**UI**:
- Subsecciones colapsables (Concepto abierto por default, resto cerrado)
- Jerarquia vertical clara con linea conectora
- Sensacion de "learning path" — cada seccion se siente como un paso
- Icono distinto por seccion (BookOpen, ListChecks, Scale, Gavel)
- Transicion suave al abrir/cerrar

### 3. Articulos relacionados (reformar `RelationsSection`)

**Cambios**:
- Reducir cantidad visible por defecto: maximo 4 relaciones (actualmente 6)
- Priorizar relaciones mas significativas (por weight/confidence)
- Simplificar layout: de grid 2-col a lista simple
- Mostrar snippet mas largo (3 lineas en vez de 2)
- Agregar badge de tipo de relacion mas visible

**Sin cambios**:
- Outgoing/incoming grouping se mantiene
- Expand/collapse se mantiene
- Traduccion de tipos se mantiene

---

## Principios UX

1. **Reducir carga cognitiva** — El usuario no necesita entender todo de golpe
2. **Guiar paso a paso** — Resumen → Texto → Concepto → Requisitos → Interpretacion
3. **Claridad sobre densidad** — Menos informacion bien presentada > mucha informacion amontonada
4. **Optimizar para no-tecnicos** — Abogados BC que pueden no ser power users digitales
5. **Colapsable por defecto** — Cada seccion nueva se puede ocultar si no interesa
6. **Progressive disclosure** — Primero lo simple, despues lo complejo

---

## Componentes

### Nuevos

- `src/components/article-summary.tsx` — Resumen en lenguaje llano
- `src/components/guided-knowledge-path.tsx` — Ruta de conocimiento con subsecciones colapsables

### Modificados

- `src/components/article-viewer.tsx` — Integrar nuevas secciones en el orden correcto
- `src/types/index.ts` — Extender `ArticleDetail` con `summary` y `knowledgePath`

### Sin cambios

- `src/components/highlighted-content.tsx`
- `src/components/article-history.tsx`
- `src/components/article-sibling-nav.tsx`
- `src/components/feedback-widget.tsx`
- `src/components/notes-panel.tsx`
- `src/components/app-breadcrumb.tsx`

---

## Data Model

### Extender tabla `articles`

```sql
ALTER TABLE articles ADD COLUMN summary TEXT;
ALTER TABLE articles ADD COLUMN knowledge_path JSONB;
```

### Extender tipo `ArticleDetail`

```typescript
interface ArticleDetail {
  // ... campos existentes ...
  summary: string | null;
  knowledgePath: KnowledgePath | null;
}

interface KnowledgePath {
  coreConcept: string | null;
  legalRequirements: LegalRequirement[];
  caseInterpretations: CaseInterpretation[];
  jurisprudentialMeaning: string | null;
}

interface LegalRequirement {
  element: string;
  explanation: string;
}

interface CaseInterpretation {
  title: string;
  reference: string;
  summary: string;
  sourceUrl: string | null;
}
```

### API de articulo

`/api/articulos/[id]` debe retornar `summary` y `knowledgePath` en la respuesta existente.

---

## Pipeline de generacion (batch offline)

Nuevo script en el scraper o como script standalone:

1. Query articulos sin summary: `SELECT id, content FROM articles WHERE summary IS NULL LIMIT 50`
2. Para cada articulo, llamar a OpenAI GPT-4o-mini con prompt estructurado
3. Generar: summary + coreConcept + legalRequirements
4. Guardar en tabla articles
5. Ejecutar como cron job o manualmente
6. Rate limited para no exceder costos de OpenAI

**Estimacion de costo**: ~500 articulos * ~500 tokens output * $0.15/1M tokens = ~$0.04 total. Despreciable.

**Prompt template** (en espanol, para contenido legal mexicano):

```
Eres un experto en derecho mexicano. Dado el siguiente articulo de ley, genera:

1. Un resumen en lenguaje simple (3-4 oraciones, comprensible para alguien sin formacion legal)
2. El concepto central que regula (1-2 parrafos educativos)
3. Los requisitos/elementos legales que establece (lista)

Articulo: {content}

Responde en JSON con la estructura:
{
  "summary": "...",
  "coreConcept": "...",
  "legalRequirements": [{"element": "...", "explanation": "..."}]
}
```
