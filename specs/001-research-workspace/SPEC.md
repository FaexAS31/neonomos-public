# SPEC 001 — Research Workspace

## Objetivo

Transformar la pagina de busqueda (`/app/buscar`) en un workspace de investigacion legal estructurado donde el usuario pueda buscar, refinar busquedas, y recopilar articulos relevantes durante su investigacion.

## Ruta: `/app/buscar`

## Layout

```
+-------------------+---------------------------+-------------------+
|  Search History   |     Search Results        |  Pinned Articles  |
|  (left panel)     |     (center, grouped)     |  (right panel)    |
|                   |                           |                   |
|  1. homicidio     |  Leyes                    |  Art. 123 CPF     |
|     calificado    |    Art. 123 CPF           |  Art. 45 CNPP     |
|    [+]            |    Art. 45 CNPP           |                   |
|  2. tentativa     |                           |  [x] remove       |
|    [+]            |  Jurisprudencia (prox.)   |                   |
|  3. legitima      |                           |                   |
|     defensa       |  CIDH (prox.)             |                   |
|    [+]            |                           |                   |
+-------------------+---------------------------+-------------------+
```

Mobile: Los paneles laterales colapsan. Historial accesible via boton, fijados via drawer inferior.

---

## Features

### 1. Agrupacion de resultados por fuente legal

Los resultados de busqueda se agrupan en secciones:

**Fase 1 (ahora — datos existentes):**
- **Leyes** — Todos los articulos existentes, sub-agrupados por ley (`codeName`)

**Fase 2 (futuro — requiere datos nuevos):**
- **Jurisprudencia (SCJN)** — Tesis y jurisprudencias
- **CIDH** — Casos de la Corte Interamericana

Las secciones de fase 2 se renderizan como placeholders "Proximamente" para comunicar la vision.

#### Cambios al API

`/api/buscar` debe retornar `codeId`, `codeName` y `jurisdiction` en cada resultado.

Tipo extendido:
```typescript
interface SearchResult {
  id: string;
  articleNum: string;
  title: string;
  chapter: string;
  book: string;
  content: string;
  hierarchyPath: string;
  relevance: number;
  // Nuevos campos
  codeId: string;
  codeName: string;
  jurisdiction: string; // "federal" | "bc"
}
```

La agrupacion se hace en el cliente agrupando por `codeName`.

### 2. Historial de busqueda (sidebar izquierdo)

Panel izquierdo "Historial de investigacion".

- Cada busqueda que el usuario realiza se agrega a la lista
- Clicking en una busqueda anterior restaura esos resultados (no re-fetcha, usa cache)
- Cada entrada muestra: query, timestamp relativo, cantidad de resultados
- Orden: mas reciente arriba
- Maximo 20 entradas en sesion
- Persistido en state del componente (no DB, no localStorage por ahora)

### 3. Subsearch (+)

Cada query en el historial tiene un boton "+".

- Click en "+" abre un input inline
- El usuario escribe terminos adicionales
- Se concatena: `"query original" + " " + "terminos nuevos"`
- Dispara nueva busqueda
- Se agrega al historial como entrada independiente con indicador visual de que es subsearch
- Ejemplo: `"homicidio calificado"` + `"tentativa"` = busqueda de `"homicidio calificado tentativa"`

### 4. Panel de articulos fijados (sidebar derecho)

Panel derecho "Articulos fijados".

- El usuario puede fijar cualquier articulo de los resultados con un boton de pin
- Los articulos fijados aparecen en este panel
- Se pueden remover con boton "x"
- Cada item muestra: articleNum, codeName, snippet corto
- Click en un fijado navega al articulo
- State en componente (sesion solamente)
- Maximo 25 articulos fijados

### 5. Interaccion con expedientes

El panel de fijados NO reemplaza los expedientes. Son complementarios:
- **Fijados** = temporal, de sesion, para la investigacion actual
- **Expedientes** = persistente, en DB, para casos reales

Accion futura: boton "Guardar investigacion" que mueve todos los fijados al expediente activo.

---

## State Management

Todo el state del workspace vive en un `useReducer` dentro de `ResearchWorkspace`:

```typescript
interface WorkspaceState {
  searchHistory: SearchHistoryEntry[];
  pinnedArticles: PinnedArticle[];
  activeQueryIndex: number | null; // indice en searchHistory
  currentResults: SearchResult[];
  loading: boolean;
  error: string | null;
}

interface SearchHistoryEntry {
  id: string;           // nanoid o crypto.randomUUID
  query: string;
  parentId: string | null; // si es subsearch, apunta al padre
  results: SearchResult[];
  resultCount: number;
  timestamp: number;
}

interface PinnedArticle {
  id: string;           // article id
  articleNum: string;
  codeName: string;
  snippet: string;      // primeros 120 chars del content
  pinnedAt: number;
}
```

Acciones:
- `search` — Dispara busqueda, agrega al historial
- `restore` — Restaura resultados de una entrada del historial
- `subsearch` — Crea subsearch desde una entrada existente
- `pin` — Agrega articulo a fijados
- `unpin` — Remueve de fijados
- `clear_history` — Limpia historial
- `clear_pins` — Limpia fijados

---

## Componentes

### Nuevos
- `src/components/research-workspace.tsx` — Orquestador principal (state + layout)
- `src/components/search-history-panel.tsx` — Panel izquierdo
- `src/components/pinned-articles-panel.tsx` — Panel derecho
- `src/components/grouped-results.tsx` — Resultados agrupados por fuente

### Modificados
- `src/app/app/buscar/page.tsx` — Reemplaza contenido con `<ResearchWorkspace />`
- `src/types/index.ts` — Agrega campos a `SearchResult`
- `src/lib/search.ts` — JOIN con `legal_codes` para traer `codeName` y `jurisdiction`

### Sin cambios
- `src/components/app-sidebar.tsx` — No se toca
- `src/components/app-shell.tsx` — No se toca
- `src/components/command-palette.tsx` — No se toca
- `src/components/expediente-bar.tsx` — No se toca
- `/api/buscar/route.ts` — No se toca (search.ts retorna datos extendidos)

---

## UX

- Paneles laterales colapsables con toggle
- Ancho: historial 240px, fijados 280px, centro flexible
- Transiciones suaves al colapsar/expandir
- Sin scroll horizontal — todo responsive
- Keyboard: Enter para buscar, Escape para cerrar subsearch input
- Indicador visual claro de query activa en el historial
