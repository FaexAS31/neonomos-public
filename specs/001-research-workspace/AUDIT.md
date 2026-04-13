# AUDIT 001 — Research Workspace

## Estado actual de la pagina de busqueda

### Archivos involucrados

| Archivo | Rol | Lineas |
|---------|-----|--------|
| `src/app/app/buscar/page.tsx` | Pagina wrapper, lee query params | 39 |
| `src/components/search-results.tsx` | Componente de resultados | 168 |
| `src/lib/search.ts` | Busqueda semantica pgvector | 73 |
| `src/app/api/buscar/route.ts` | API route | 39 |
| `src/types/index.ts` | Tipo `SearchResult` | 9 campos |

### Flujo actual

1. Usuario busca via Command Palette (Cmd+K) → navega a `/app/buscar?q=query`
2. `BuscarContent` lee `q` y `codeId` de searchParams
3. Pasa a `<SearchResults query={query} codeId={codeId} />`
4. `SearchResults` hace fetch a `/api/buscar?q=query`
5. API genera embedding via OpenAI → busca con pgvector → retorna resultados
6. Resultados se renderizan como lista plana de Cards

### Que falta

| Feature | Existe | Nota |
|---------|--------|------|
| Historial de busqueda | NO | Solo hay `useRecentArticles` para articulos visitados |
| Agrupacion de resultados | NO | Lista plana sin agrupacion |
| Subsearch/refinamiento | NO | Cada busqueda es independiente |
| Pin de articulos | NO | Solo bookmark a expediente (persistente) |
| Jurisprudencia SCJN | NO | No hay datos, schema ni scraper |
| Casos CIDH | NO | No hay datos, schema ni scraper |

### Datos disponibles para agrupacion

La tabla `articles` tiene `code_id` que referencia a `legal_codes`. La tabla `legal_codes` tiene:
- `name` — nombre de la ley/codigo
- `jurisdiction` — "federal" o "bc"
- `code_type` — "codigo", "ley", "organica", "constitucion", "reglamento"

El search actual (`search.ts`) NO hace JOIN con `legal_codes` — no retorna `codeName` ni `jurisdiction`.

**Fix requerido**: Agregar JOIN en la query SQL de `semanticSearch()`.

### Componentes reutilizables

| Componente | Reusar? | Como |
|------------|---------|------|
| `SearchResults` | Reformar | Extraer logica de fetch, agregar agrupacion y boton pin |
| `Card/CardHeader/CardContent` | Si | shadcn/ui, ya usado |
| `Badge` | Si | Para indicadores de jurisdiccion |
| `ScrollArea` | Si | Para paneles laterales |
| `Button` | Si | Para acciones de pin/subsearch |
| `Input` | Si | Para subsearch inline |
| `AppBreadcrumb` | No | No aplica aqui |

### Impacto en el resto de la app

- `CommandPalette` sigue funcionando igual (navega a `/app/buscar?q=...`)
- `AppSidebar` no se modifica
- `AppShell` no se modifica — el workspace vive dentro del `<main>` content area
- `ExpedienteBar` sigue flotando arriba-derecha sin conflicto

### Riesgos

1. **Performance**: Cachear resultados en historial incrementa memoria. Mitigacion: maximo 20 entradas, resultados cortados a 10 por busqueda.
2. **UX mobile**: 3 paneles no caben. Mitigacion: colapsar laterales, usar drawers/sheets.
3. **Datos vacios**: Jurisprudencia/CIDH no existen. Mitigacion: placeholder "Proximamente" para no prometer falsamente.
