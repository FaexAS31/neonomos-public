# SPEC 012 — UX Exploration (Navegacion de Conocimiento Juridico)

## Objetivo

Transformar la interfaz de un buscador de articulos con notas a una plataforma de exploracion de conocimiento juridico. Los datos existen (spec 009-010), la IA funciona (spec 011), pero la interfaz no expone estas capacidades. El usuario no puede navegar por temas, descubrir conceptos, leer guias, ni ver jurisprudencia vinculada. Esta spec crea las superficies de UI para el grafo de conocimiento.

## Dependencias

- **Spec 010 completada**: Conceptos, temas, guias, linking jurisprudencia
- **Spec 011 completada**: Explicacion AI, busqueda hibrida, resultados con conceptos

## Decisiones de Diseno

| Decision | Opcion elegida | Alternativa descartada | Razon |
|----------|---------------|----------------------|-------|
| Navegacion de temas | Pagina dedicada /app/temas | Sidebar expandible | Los temas necesitan espacio; sidebar ya esta ocupado por tree nav |
| Vista de concepto | Pagina dedicada /app/concepto/[slug] | Modal overlay | Los conceptos tienen suficiente contenido para pagina completa |
| Jurisprudencia en articulo | Seccion colapsable en ArticleViewer | Tab separado | La jurisprudencia es contexto del articulo, no contenido independiente |
| Guias | Pagina dedicada /app/guia/[slug] | PDF descargable | Las guias deben ser navegables con links a articulos y conceptos |
| Resultados de busqueda | Seccion separada para conceptos | Mezclados con articulos | Los conceptos son diferente tipo de resultado; mezclar confunde |
| Persistencia de historial | localStorage | Base de datos | Simplicidad; no requiere API ni migracion; suficiente para MVP |

---

## Feature 1 — Pagina de temas (/app/temas)

### Proposito

Punto de entrada para exploracion guiada. El usuario ve los 11 areas de practica con sus subtemas, conteos de conceptos y articulos, y puede navegar hacia abajo.

### Layout

```
┌──────────────────────────────────────────────────────────┐
│ [Header]                                                  │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  Temas Juridicos                                         │
│  Explora el derecho mexicano por area de practica         │
│                                                           │
│  [Penal] [Civil] [Constitucional] [Laboral] [Fiscal] ... │
│  (filter chips, same as dashboard)                        │
│                                                           │
│  ┌─────────────────────┐  ┌─────────────────────┐       │
│  │ ⚖ Derecho Penal     │  │ 📋 Derecho Civil    │       │
│  │ 85 conceptos        │  │ 62 conceptos         │       │
│  │ 420 articulos       │  │ 380 articulos        │       │
│  │                     │  │                       │       │
│  │ > Tipos Penales (32)│  │ > Personas y Fam (18)│       │
│  │ > Penas y Med.  (20)│  │ > Bienes y D.R. (15)│       │
│  │ > Proc. Penal   (18)│  │ > Obligaciones  (20)│       │
│  │ > Ejecucion     (10)│  │ > Sucesiones    (5) │       │
│  │ > Derechos Vict  (5)│  │ > Proc. Civil   (4) │       │
│  │                     │  │                       │       │
│  │ [Ver guia →]        │  │ [Ver guia →]          │       │
│  └─────────────────────┘  └─────────────────────┘       │
│                                                           │
│  ┌─────────────────────┐  ┌─────────────────────┐       │
│  │ 🏛 D. Constitucional│  │ 💼 Derecho Laboral  │       │
│  │ ...                  │  │ ...                  │       │
│  └─────────────────────┘  └─────────────────────┘       │
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Componentes

**TopicExplorer** (`src/components/topic-explorer.tsx`)
- Server component para fetch inicial de temas
- Grid de TopicCard components
- Filter chips por area de practica (reutilizar patron de dashboard)

**TopicCard** (`src/components/topic-card.tsx`)
- Nombre del area con icono
- Conteo de conceptos y articulos
- Lista de subtemas (links a /app/temas/[slug])
- Link a guia si existe
- Click en area navega a /app/temas/[slug]

### Ruta

`/app/temas/page.tsx` — Server component, fetch `/api/temas`

---

## Feature 2 — Pagina de tema individual (/app/temas/[slug])

### Layout

```
┌──────────────────────────────────────────────────────────┐
│ [Breadcrumb: Temas > Derecho Penal > Tipos Penales]       │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  Tipos Penales                                            │
│  Derecho Penal · 32 conceptos · 180 articulos             │
│                                                           │
│  ┌─ Guia ────────────────────────────────────────────┐   │
│  │ Guia de Estudio: Tipos Penales en BC               │   │
│  │ Los tipos penales en Baja California se regulan... │   │
│  │ [Leer guia completa →]                             │   │
│  └────────────────────────────────────────────────────┘   │
│                                                           │
│  Conceptos clave                                          │
│  ┌──────────────────┐ ┌──────────────────┐               │
│  │ Homicidio         │ │ Lesiones          │               │
│  │ calificado        │ │ El que cause...   │               │
│  │ 12 articulos      │ │ 8 articulos       │               │
│  │ 3 tesis           │ │ 5 tesis           │               │
│  └──────────────────┘ └──────────────────┘               │
│  ┌──────────────────┐ ┌──────────────────┐               │
│  │ Legitima defensa  │ │ Tentativa         │               │
│  │ Excluyente de...  │ │ Cuando la...      │               │
│  │ 6 articulos       │ │ 4 articulos       │               │
│  └──────────────────┘ └──────────────────┘               │
│                                                           │
│  Subtemas                                                 │
│  > Delitos contra la vida (si existen depth=2)            │
│  > Delitos patrimoniales                                  │
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Componentes

**TopicDetail** (`src/components/topic-detail.tsx`)
- Breadcrumb con jerarquia de temas
- Resumen del tema (description)
- Preview de guia con link a pagina completa
- Grid de ConceptCard
- Lista de subtemas (si hay depth=2)

**ConceptCard** (`src/components/concept-card.tsx`)
- Nombre del concepto
- Definicion truncada (2 lineas)
- Conteo de articulos y tesis vinculadas
- Click navega a /app/concepto/[slug]

### Ruta

`/app/temas/[slug]/page.tsx` — Server component, fetch `/api/temas/[slug]`

---

## Feature 3 — Pagina de concepto (/app/concepto/[slug])

### Layout

```
┌──────────────────────────────────────────────────────────┐
│ [Breadcrumb: Temas > D. Penal > Tipos Penales > Homicidio]│
├──────────────────────────────────────────────────────────┤
│                                                           │
│  Homicidio calificado                                     │
│  Derecho Penal · Tipos Penales                            │
│                                                           │
│  ┌─ Definicion ──────────────────────────────────────┐   │
│  │ El homicidio calificado es la privacion de la vida │   │
│  │ de otra persona con alguna de las calificativas... │   │
│  └────────────────────────────────────────────────────┘   │
│                                                           │
│  Articulos relacionados                     12 articulos  │
│  ┌────────────────────────────────────────────────────┐   │
│  │ Art. 123 — Codigo Penal BC     relevancia: 95%     │   │
│  │ "Comete el delito de homicidio calificado..."      │   │
│  │ [Ver articulo →]  [Agregar a expediente]            │   │
│  ├────────────────────────────────────────────────────┤   │
│  │ Art. 124 — Codigo Penal BC     relevancia: 88%     │   │
│  │ "Las calificativas del homicidio son..."           │   │
│  └────────────────────────────────────────────────────┘   │
│                                                           │
│  Jurisprudencia vinculada                    3 tesis      │
│  ┌────────────────────────────────────────────────────┐   │
│  │ HOMICIDIO CALIFICADO. ELEMENTOS DEL TIPO PENAL.   │   │
│  │ Jurisprudencia · 10a Epoca · 1a Sala              │   │
│  │ relevancia: 92%                                     │   │
│  │ [Ver tesis →]  [Resumir con IA]                     │   │
│  ├────────────────────────────────────────────────────┤   │
│  │ ...                                                 │   │
│  └────────────────────────────────────────────────────┘   │
│                                                           │
│  Conceptos relacionados                                   │
│  [Lesiones] [Tentativa] [Legitima defensa] [Premeditacion]│
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Componentes

**ConceptDetail** (`src/components/concept-detail.tsx`)
- Breadcrumb completo
- Definicion expandida
- Lista de articulos vinculados (ConceptArticleLink) con snippet, relevancia, acciones
- Lista de jurisprudencia vinculada con rubro, tipo, epoca, acciones
- Chips de conceptos relacionados (mismo tema)
- Boton "Agregar a expediente" en cada articulo

### Ruta

`/app/concepto/[slug]/page.tsx` — Fetch `/api/conceptos/[slug]`

---

## Feature 4 — Pagina de guia (/app/guia/[slug])

### Layout

```
┌──────────────────────────────────────────────────────────┐
│ [Breadcrumb: Temas > D. Penal > Tipos Penales > Guia]     │
├──────────────────────────────────────────────────────────┤
│                                                           │
│  📖 Guia: Tipos Penales en Baja California               │
│  Derecho Penal · Tipos Penales · 180 articulos referidos  │
│                                                           │
│  ┌─ Tabla de contenido ──────────────────────────────┐   │
│  │ 1. Introduccion y marco legal                      │   │
│  │ 2. Conceptos fundamentales                         │   │
│  │ 3. Articulacion entre conceptos                    │   │
│  │ 4. Aplicacion practica                             │   │
│  │ 5. Jurisprudencia relevante                        │   │
│  └────────────────────────────────────────────────────┘   │
│                                                           │
│  ## 1. Introduccion y marco legal                         │
│                                                           │
│  Los tipos penales en Baja California se encuentran       │
│  regulados principalmente en el Codigo Penal del Estado   │
│  (Art. 123→link) y complementados por el Codigo Nacional  │
│  de Procedimientos Penales (Art. 211→link)...             │
│                                                           │
│  ## 2. Conceptos fundamentales                            │
│  ...                                                      │
│                                                           │
│  [← Volver a Tipos Penales]                               │
│                                                           │
└──────────────────────────────────────────────────────────┘
```

### Componentes

**GuideViewer** (`src/components/guide-viewer.tsx`)
- Render markdown content con article reference links (reutilizar `findArticleReferences` de legal-text-utils)
- Tabla de contenido fija (sticky sidebar en desktop)
- Links a articulos abren peek o navegan
- Breadcrumb con jerarquia completa

### Ruta

`/app/guia/[slug]/page.tsx` — Fetch `/api/guias/[slug]`

---

## Feature 5 — Seccion de jurisprudencia en ArticleViewer

### Problema actual

ArticleViewer muestra relaciones (article→article) pero no muestra jurisprudencia vinculada. Los datos existen en `article_jurisprudence` (spec 010) pero no hay UI.

### Solucion

Nueva seccion colapsable despues de RelationsSection:

```
┌─ Jurisprudencia vinculada (3) ──────────────────────┐
│                                                       │
│  ⚖ HOMICIDIO CALIFICADO. ELEMENTOS DEL TIPO PENAL.  │
│  Jurisprudencia · 10a Epoca · 1a Sala               │
│  Relevancia: 92%                                      │
│  [Resumir con IA] [Ver completa]                      │
│                                                       │
│  ⚖ TENTATIVA DE HOMICIDIO. CONFIGURACION.            │
│  Tesis aislada · 10a Epoca · TCC                      │
│  Relevancia: 85%                                      │
│  [Resumir con IA] [Ver completa]                      │
│                                                       │
│  [ver 1 mas ↓]                                        │
└───────────────────────────────────────────────────────┘
```

### Componente

**JurisprudenceSection** (`src/components/jurisprudence-section.tsx`)
- Lista de tesis vinculadas, colapsable (mostrar 2, expandir para resto)
- Badge de tipo: "Jurisprudencia" (verde) vs "Tesis aislada" (gris)
- Epoca e instancia
- Barra de relevancia visual (width por %)
- Boton "Resumir con IA" que abre inline summary (usa POST /api/jurisprudencia/[id]/resumir)
- Link "Ver completa" que navega a pagina de tesis (future)

### API update

Modificar `GET /api/articulos/[id]` para incluir jurisprudencia vinculada:

```typescript
// Agregar al response de ArticleDetail:
jurisprudence: [
  {
    id, rubro, tipo, epoca, instancia,
    relevanceScore, registroDigital
  }
]
```

---

## Feature 6 — Conceptos en resultados de busqueda

### Problema actual

`GroupedResults` solo muestra articulos agrupados por ley. Con spec 011, la busqueda retorna conceptos tambien, pero no hay UI para mostrarlos.

### Solucion

Agregar seccion "Conceptos encontrados" arriba de los resultados de articulos:

```
┌─ Resultados de busqueda ─────────────────────────────┐
│                                                       │
│  Conceptos encontrados (3)                            │
│  ┌──────────────┐ ┌──────────────┐ ┌──────────────┐ │
│  │ Homicidio    │ │ Lesiones     │ │ Tentativa    │ │
│  │ calificado   │ │ corporales   │ │ de delito    │ │
│  │ 12 arts · Penal│ │ 8 arts · Penal│ │ 4 arts · Penal│ │
│  └──────────────┘ └──────────────┘ └──────────────┘ │
│                                                       │
│  Articulos (15)                                       │
│  ── Codigo Penal BC (8) ──                            │
│  Art. 123 — Homicidio calificado...                   │
│  ...                                                  │
│                                                       │
└───────────────────────────────────────────────────────┘
```

### Componente update

Modificar `GroupedResults` (`src/components/grouped-results.tsx`):
- Aceptar nuevo prop `concepts: ConceptSearchResult[]`
- Renderizar ConceptChips arriba de articulos
- Click en concepto navega a /app/concepto/[slug]

---

## Feature 7 — Persistencia de historial de busqueda

### Problema actual

ResearchWorkspace pierde historial de busqueda al recargar pagina. Para un workspace de investigacion, esto es inaceptable.

### Solucion

Persistir historial en localStorage:

```typescript
// En research-workspace.tsx

// Al hacer search, guardar en localStorage
function persistHistory(history: SearchHistoryEntry[]) {
  localStorage.setItem(
    'neonomos:search-history',
    JSON.stringify(history.slice(0, 50))  // max 50 entries
  );
}

// Al montar, restaurar de localStorage
function loadHistory(): SearchHistoryEntry[] {
  const stored = localStorage.getItem('neonomos:search-history');
  if (!stored) return [];
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
}
```

Agregar boton "Limpiar historial" en SearchHistoryPanel.

---

## Feature 8 — Navegacion en AppSidebar y Header

### Cambios en AppSidebar

Agregar seccion "Explorar" debajo de "Articulos recientes":

```
┌─ Sidebar ──────────────┐
│                         │
│ Articulos recientes     │
│ · Art. 123 CPF...       │
│ · Art. 16 Const...      │
│                         │
│ Explorar                │  ← NUEVO
│ · Temas juridicos       │
│ · Conceptos             │
│                         │
│ Leyes                   │
│ [Dropdown: Codigo Penal]│
│ └ Libro Primero         │
│   └ Titulo I            │
│                         │
└─────────────────────────┘
```

### Cambios en AppHeader

Agregar "Temas" a la navegacion principal (junto a Buscar, Cambios, Expedientes).

### Cambios en CommandPalette

Agregar seccion "Conceptos" y "Temas" a los resultados de Cmd+K:

```
┌─ Command Palette ────────────────────────┐
│ > homicidio                               │
│                                           │
│ Conceptos                                 │
│ · Homicidio calificado (D. Penal)        │
│ · Homicidio culposo (D. Penal)           │
│                                           │
│ Temas                                     │
│ · Tipos Penales (D. Penal)               │
│                                           │
│ Articulos                                 │
│ · Art. 123 — Codigo Penal BC             │
│ · Art. 124 — Codigo Penal BC             │
│                                           │
└───────────────────────────────────────────┘
```

---

## Archivos afectados

### Nuevos
- `src/app/app/temas/page.tsx`
- `src/app/app/temas/[slug]/page.tsx`
- `src/app/app/concepto/[slug]/page.tsx`
- `src/app/app/guia/[slug]/page.tsx`
- `src/components/topic-explorer.tsx`
- `src/components/topic-card.tsx`
- `src/components/topic-detail.tsx`
- `src/components/concept-card.tsx`
- `src/components/concept-detail.tsx`
- `src/components/guide-viewer.tsx`
- `src/components/jurisprudence-section.tsx`

### Modificados
- `src/components/grouped-results.tsx` — conceptos en resultados
- `src/components/research-workspace.tsx` — pasar conceptos a GroupedResults, historial localStorage
- `src/components/search-history-panel.tsx` — boton limpiar historial
- `src/components/article-viewer.tsx` — JurisprudenceSection, ArticleExplainer
- `src/components/app-sidebar.tsx` — seccion Explorar
- `src/components/app-header.tsx` — link Temas en nav
- `src/components/command-palette.tsx` — conceptos y temas en resultados
- `src/app/api/articulos/[id]/route.ts` — incluir jurisprudencia vinculada
- `src/types/index.ts` — ArticleDetail.jurisprudence field

---

## Criterios de exito

1. `/app/temas` muestra 11 areas con subtemas, conteos, y links a guias
2. `/app/temas/derecho-penal` muestra conceptos y subtemas del area
3. `/app/concepto/homicidio-calificado` muestra definicion, articulos, y jurisprudencia
4. `/app/guia/tipos-penales` renderiza guia con links a articulos funcionales
5. ArticleViewer muestra seccion de jurisprudencia con tesis vinculadas
6. Busqueda retorna conceptos junto con articulos
7. Cmd+K encuentra conceptos y temas
8. Historial de busqueda persiste al recargar pagina
9. Sidebar tiene seccion "Explorar" con links a temas y conceptos
