# TASKS 001 — Research Workspace

## Pre-requisitos

- [x] **T0.1** Extender `SearchResult` en `src/types/index.ts` — agregar `codeId`, `codeName`, `jurisdiction`
- [x] **T0.2** Modificar `semanticSearch()` en `src/lib/search.ts` — JOIN con `legal_codes` para traer name y jurisdiction
- [x] **T0.3** Verificar que `/api/buscar` retorna los nuevos campos sin cambios adicionales

## Componentes nuevos

- [x] **T1.1** Crear `src/components/research-workspace.tsx`
  - useReducer con WorkspaceState
  - Layout de 3 columnas (responsive)
  - Orquesta search, historial, fijados
  - Barra de busqueda integrada con input propio (no depende de Command Palette)
  - Dependencias: T0.1, T0.2

- [x] **T1.2** Crear `src/components/search-history-panel.tsx`
  - Lista de queries con timestamp relativo
  - Click restaura resultados
  - Boton "+" para subsearch
  - Input inline para subsearch
  - Indicador visual de query activa
  - Indicador visual de subsearch (indentacion o icono CornerDownRight)
  - Dependencias: T1.1

- [x] **T1.3** Crear `src/components/pinned-articles-panel.tsx`
  - Lista de articulos fijados
  - Boton "x" para remover
  - Click navega a articulo
  - Muestra articleNum + codeName + snippet
  - Contador de fijados
  - Boton "limpiar todos" (Trash2)
  - Dependencias: T1.1

- [x] **T1.4** Crear `src/components/grouped-results.tsx`
  - Recibe `SearchResult[]` agrupados
  - Agrupa por `codeId` con codeName y jurisdiction badge
  - Boton de pin/unpin en cada resultado
  - Secciones placeholder para Jurisprudencia (SCJN) y CIDH
  - Dependencias: T0.1, T1.1

## Modificaciones

- [x] **T2.1** Modificar `src/app/app/buscar/page.tsx`
  - Reemplazar contenido con `<ResearchWorkspace />`
  - Mantener Suspense boundary
  - Leer query/codeId de searchParams y pasar como props iniciales

## Testing manual

- [ ] **T3.1** Buscar termino → resultados agrupados por ley
- [ ] **T3.2** Buscar segundo termino → historial muestra ambas busquedas
- [ ] **T3.3** Click en busqueda anterior → restaura resultados sin re-fetch
- [ ] **T3.4** Click "+" en historial → input de subsearch aparece
- [ ] **T3.5** Subsearch → nueva busqueda con query combinada
- [ ] **T3.6** Pin articulo → aparece en panel de fijados
- [ ] **T3.7** Unpin → desaparece del panel
- [ ] **T3.8** Mobile responsive → paneles colapsan correctamente
- [ ] **T3.9** Command Palette → sigue navegando a /app/buscar correctamente
- [ ] **T3.10** ExpedienteBar → sigue visible sin conflicto

## Orden de implementacion

```
T0.1 → T0.2 → T0.3 (backend/types)
         ↓
T1.1 (workspace orchestrator)
  ↓         ↓          ↓
T1.2      T1.3       T1.4 (paneles, en paralelo)
                       ↓
                     T2.1 (wiring page)
                       ↓
                  T3.1-T3.10 (testing)
```

## Estado de implementacion

**Core completo** (T0.1-T0.3, T1.1-T1.4, T2.1). TSC y ESLint sin errores ni warnings.

Archivos creados:
- `src/components/research-workspace.tsx` — orquestador con useReducer (WorkspaceState), 3-col layout, search + history + pins
- `src/components/search-history-panel.tsx` — historial con subsearch inline, timestamps relativos, CornerDownRight para subsearches
- `src/components/pinned-articles-panel.tsx` — panel de fijados con links, unpin individual, limpiar todos
- `src/components/grouped-results.tsx` — resultados agrupados por ley con pin/unpin, badges jurisdiction, placeholders SCJN/CIDH

Archivos modificados:
- `src/types/index.ts` — SearchResult extendido con codeId, codeName, jurisdiction
- `src/lib/search.ts` — JOIN con legal_codes para traer codeName y jurisdiction
- `src/app/app/buscar/page.tsx` — reemplazado con ResearchWorkspace, mantiene Suspense

Notas:
- `src/components/search-results.tsx` ya no se importa en ningun lugar (reemplazado por grouped-results). Se puede eliminar cuando se desee.
- Los paneles laterales se ocultan en mobile (hidden lg:block / hidden xl:block). Para mobile, se puede agregar Sheet/Drawer en futuro.

Pendientes:
- **T3.x**: Testing manual — requiere app corriendo con DB y datos
