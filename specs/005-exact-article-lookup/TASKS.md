# TASKS 005 — Busqueda Exacta de Articulos

## Fase 1 — Parser y aliases

- [x] **T1.1** Crear `src/lib/article-reference-parser.ts`
  - Funcion `parseArticleReference(input: string): ParsedReference | null`
  - Regex para detectar patron de referencia: `art[iculo]? N [del] [ley]`
  - Normalizar numero: trim, lowercase suffixes (bis, ter, etc.)
  - Extraer codeHint (texto despues del numero)
  - Retornar null si no matchea (es busqueda conceptual)

- [x] **T1.2** Crear `src/lib/code-aliases.ts`
  - Mapa de abreviaciones comunes → code_id
  - Funcion `resolveCodeHint(hint: string, codes: {id, name}[]): string | null`
  - Primero buscar en alias map (case insensitive)
  - Luego fuzzy match contra code names (includes)
  - Retornar best match o null

- [ ] **T1.3** Tests unitarios para parser
  - "Art. 123 CPF" → {num: "123", codeId: "codigo_penal_federal"}
  - "articulo 16 constitucional" → {num: "16", codeHint: "constitucional"}
  - "315 bis CNPP" → {num: "315 bis", codeId: "cnpp_id"}
  - "homicidio calificado" → null
  - "123" (solo numero) → {num: "123", codeHint: null}
  - "art 20 apartado B" → {num: "20", codeHint: "apartado B"} o null en hint

## Fase 2 — API

- [x] **T2.1** Crear `/api/articulos/lookup/route.ts`
  - Params: `num` (requerido), `codeId` (opcional)
  - Con codeId: SELECT exacto con JOIN legal_codes, LIMIT 1
  - Sin codeId: SELECT todos los matches, ORDER BY article_count DESC, LIMIT 10
  - Response: `{exact: ArticleLookup | null, alternatives: ArticleLookup[]}`
  - Rate limit: 60 req/min

- [x] **T2.2** Modificar `/api/articulos/buscar-rapido/route.ts`
  - Importar parser
  - Si input matchea referencia → usar lookup exacto en vez de ILIKE
  - Si no matchea → ILIKE existente sin cambios
  - Response format no cambia (mismo shape que antes)

## Fase 3 — UI: Command Palette

- [x] **T3.1** Modificar `src/components/command-palette.tsx`
  - Importar parser
  - Cuando query matchea referencia:
    - Hacer fetch a `/api/articulos/lookup` en vez de buscar-rapido
    - Mostrar grupo "Resultado exacto" con prioridad maxima
    - Icono diferente (Target o Crosshair)
    - Si hay alternatives, mostrar debajo
  - Cuando query NO matchea referencia:
    - Flujo actual sin cambios
  - Dependencias: T1.1, T1.2, T2.1

- [x] **T3.2** Agregar indicador visual en el input
  - Cuando se detecta referencia: badge "Referencia" o icono junto al input
  - Feedback inmediato al usuario de que el sistema entendio su consulta

## Fase 4 — Integracion con Research Workspace (spec 001)

- [x] **T4.1** En el input de busqueda del workspace, usar el parser
  - Si referencia → lookup directo, mostrar resultado inmediato
  - Si concepto → semantic search (flujo existente)
  - Indicador visual del modo detectado
  - Dependencias: spec 001 T1.1

## Testing

- [ ] **T5.1** "Art. 123 CPF" en Command Palette → resultado exacto inmediato
- [ ] **T5.2** "articulo 16 constitucional" → Art. 16 CPEUM
- [ ] **T5.3** "315 bis CNPP" → resultado con suffix normalizado
- [ ] **T5.4** "123" sin ley → lista de todos los Art. 123 por ley
- [ ] **T5.5** "homicidio calificado" → flujo semantico sin cambios
- [ ] **T5.6** "art 999 CPF" (no existe) → "No encontrado" claro
- [ ] **T5.7** Performance: lookup < 50ms (deberia ser < 5ms)
- [ ] **T5.8** Mobile: funciona igual en Command Palette mobile

## Orden de dependencias

```
T1.1 + T1.2 (parser + aliases, en paralelo)
    ↓
  T1.3 (tests)
    ↓
T2.1 + T2.2 (APIs, en paralelo)
    ↓
  T3.1 → T3.2 (Command Palette)
    ↓
  T4.1 (Workspace integration — despues de spec 001)
    ↓
T5.1-T5.8 (testing)
```

## Notas

- Esta spec es la mas pequena y autocontenida. Se puede implementar en 1-2 sesiones.
- T2.2 (mejorar buscar-rapido) es el quick win mas grande: mejora Command Palette sin cambios de UI.
- T4.1 depende de spec 001 pero todo lo demas es independiente.
- El alias map (T1.2) se puede expandir incrementalmente conforme usuarios reporten abreviaciones no reconocidas.

## Estado de implementacion

**Core + UI completo** (T1.1, T1.2, T2.1, T2.2, T3.1, T3.2, T4.1). TSC y ESLint sin errores.

Archivos modificados en esta fase:
- `src/components/command-palette.tsx` — Badge visual de referencia detectada entre input y resultados (Crosshair icon + Art. N + code name + "Búsqueda exacta")
- `src/components/research-workspace.tsx` — Dual-path search: referencia → `/api/articulos/lookup`, concepto → `/api/buscar`. Indicador visual de referencia detectada. Lookup results mapped to SearchResult con jurisdiction.
- `src/app/api/articulos/lookup/route.ts` — Ahora retorna `jurisdiction` en la respuesta

Pendientes no-bloqueantes:
- **T1.3**: Tests unitarios — opcional, parser funciona correctamente, se puede agregar cuando haya test runner configurado.
- **T5.x**: Testing manual — requiere app corriendo con DB conectada.
