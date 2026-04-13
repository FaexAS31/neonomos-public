# TASKS 012 — UX Exploration

## Dependencias

- Spec 010 (Knowledge Graph) completada: temas, conceptos, guias en DB
- Spec 011 (AI Integration) completada: busqueda hibrida, explicacion, conceptos en search

---

## Fase 0 — Prerequisitos

- [ ] **T0.1** Verificar datos de conocimiento disponibles
  ```sql
  SELECT COUNT(*) FROM legal_topics;       -- >= 45
  SELECT COUNT(*) FROM legal_concepts;     -- > 500
  SELECT COUNT(*) FROM legal_guides WHERE status = 'published';  -- >= 10
  SELECT COUNT(*) FROM article_jurisprudence;  -- > 3000
  ```

- [ ] **T0.2** Verificar que APIs de spec 010 y 011 responden
  ```bash
  curl localhost:3000/api/temas
  curl localhost:3000/api/conceptos?practiceArea=penal
  curl "localhost:3000/api/buscar?q=homicidio"  # debe incluir concepts
  ```

---

## Fase 1 — Pagina de temas

- [ ] **T1.1** Crear `src/components/topic-card.tsx`
  - Card con icono de area, nombre, conteos (conceptos, articulos)
  - Lista de subtemas como links (max 5, con "ver mas" si > 5)
  - Link a guia si existe
  - Click en card navega a /app/temas/[slug]
  - Props: LegalTopicNode (de types/knowledge.ts)

- [ ] **T1.2** Crear `src/components/topic-explorer.tsx`
  - Grid responsive de TopicCard (2 cols desktop, 1 col mobile)
  - Filter chips por area de practica (reutilizar patron del dashboard)
  - Estado: selectedAreas (string[]), filtrado client-side
  - Loading skeleton mientras carga

- [ ] **T1.3** Crear `src/app/app/temas/page.tsx`
  - Server component
  - Fetch `/api/temas`
  - Render TopicExplorer con datos
  - Metadata: title "Temas Juridicos — Neonomos"
  - Dependencias: T1.1, T1.2

- [ ] **T1.4** Test manual: navegar a /app/temas
  - Verificar que 11 areas se muestran
  - Verificar que filter chips funcionan
  - Verificar responsive (mobile)
  - Dependencias: T1.3

---

## Fase 2 — Pagina de tema individual

- [ ] **T2.1** Crear `src/components/concept-card.tsx`
  - Card compacto: nombre, definicion truncada (2 lineas)
  - Badges: N articulos, M tesis
  - Click navega a /app/concepto/[slug]
  - Props: LegalConceptSummary

- [ ] **T2.2** Crear `src/components/topic-detail.tsx`
  - Breadcrumb: Temas > Area > Tema
  - Descripcion del tema
  - Preview de guia (si existe) con link a guia completa
  - Grid de ConceptCard (los conceptos del tema)
  - Lista de subtemas (si depth < 2)
  - Dependencias: T2.1

- [ ] **T2.3** Crear `src/app/app/temas/[slug]/page.tsx`
  - Server component
  - Fetch `/api/temas/[slug]`
  - 404 si no existe
  - Render TopicDetail
  - Dependencias: T2.2

- [ ] **T2.4** Test manual: navegar a /app/temas/derecho-penal
  - Verificar breadcrumb, conceptos, subtemas, link a guia
  - Dependencias: T2.3

---

## Fase 3 — Pagina de concepto

- [ ] **T3.1** Crear `src/components/concept-detail.tsx`
  - Breadcrumb: Temas > Area > Tema > Concepto
  - Definicion completa
  - Lista de articulos vinculados: articleNum, codeName, relevancia (barra visual), snippet
  - Cada articulo tiene: [Ver articulo →] [Agregar a expediente]
  - Lista de jurisprudencia vinculada: rubro, tipo badge, epoca, relevancia
  - Cada tesis tiene: [Resumir con IA] (usa POST /api/jurisprudencia/[id]/resumir inline)
  - Chips de conceptos relacionados (mismo topic)
  - Dependencias: T2.1

- [ ] **T3.2** Crear `src/app/app/concepto/[slug]/page.tsx`
  - Server component
  - Fetch `/api/conceptos/[slug]`
  - 404 si no existe
  - Render ConceptDetail
  - Dependencias: T3.1

- [ ] **T3.3** Test manual: navegar a /app/concepto/homicidio-calificado
  - Verificar definicion, articulos, jurisprudencia, conceptos relacionados
  - Verificar "Resumir con IA" streaming
  - Dependencias: T3.2

---

## Fase 4 — Pagina de guia

- [ ] **T4.1** Crear `src/components/guide-viewer.tsx`
  - Render markdown content
  - Detectar article references en texto (reutilizar findArticleReferences de legal-text-utils)
  - Convertir references a links navegables (/app/articulo/[id] o peek)
  - Tabla de contenido sticky en desktop (extraer de ## headings)
  - Breadcrumb: Temas > Area > Tema > Guia
  - Mobile: tabla de contenido colapsable

- [ ] **T4.2** Crear `src/app/app/guia/[slug]/page.tsx`
  - Server component
  - Fetch `/api/guias/[slug]`
  - 404 si status != "published"
  - Render GuideViewer
  - Dependencias: T4.1

- [ ] **T4.3** Test manual: navegar a guia publicada
  - Verificar render de markdown
  - Verificar links a articulos
  - Verificar tabla de contenido
  - Dependencias: T4.2

---

## Fase 5 — Jurisprudencia en ArticleViewer

- [ ] **T5.1** Crear `src/components/jurisprudence-section.tsx`
  - Lista colapsable (mostrar 2, expandir para resto)
  - Badge de tipo: "Jurisprudencia" (verde) vs "Tesis aislada" (gris)
  - Epoca, instancia, relevancia (barra visual)
  - Boton "Resumir con IA" que abre inline summary (streaming)
  - useReducer: idle → loading → streaming → done per tesis
  - Link "Ver completa" (placeholder hasta pagina de tesis exista)

- [ ] **T5.2** Modificar `src/app/api/articulos/[id]/route.ts`
  - Agregar query para jurisprudencia vinculada:
    ```sql
    SELECT j.id, j.rubro, j.tipo, j.epoca, j.instancia, j.registro_digital,
           aj.relevance_score
    FROM article_jurisprudence aj
    JOIN jurisprudence j ON j.id = aj.jurisprudence_id
    WHERE aj.article_id = $1
    ORDER BY aj.relevance_score DESC
    LIMIT 10
    ```
  - Agregar al response: `jurisprudence: JurisprudenceLink[]`
  - Actualizar tipo ArticleDetail en types/index.ts

- [ ] **T5.3** Integrar JurisprudenceSection en ArticleViewer
  - Despues de RelationsSection
  - Solo renderizar si article.jurisprudence.length > 0
  - Dependencias: T5.1, T5.2

- [ ] **T5.4** Test manual: ver articulo con jurisprudencia vinculada
  - Verificar que tesis aparecen
  - Verificar "Resumir con IA"
  - Verificar collapse/expand
  - Dependencias: T5.3

---

## Fase 6 — Conceptos en resultados de busqueda

- [ ] **T6.1** Modificar `src/components/grouped-results.tsx`
  - Aceptar nuevo prop: `concepts: ConceptSearchResult[]`
  - Renderizar seccion "Conceptos encontrados" arriba de articulos
  - ConceptChip: nombre, area de practica badge, N articulos
  - Click navega a /app/concepto/[slug]
  - Solo mostrar si concepts.length > 0

- [ ] **T6.2** Modificar `src/components/research-workspace.tsx`
  - Extraer `concepts` del response de /api/buscar
  - Pasar a GroupedResults como prop
  - Dependencias: T6.1

- [ ] **T6.3** Test manual: buscar "homicidio"
  - Verificar que conceptos aparecen arriba de articulos
  - Verificar click en concepto navega correctamente
  - Dependencias: T6.2

---

## Fase 7 — Persistencia de historial

- [ ] **T7.1** Modificar `src/components/research-workspace.tsx`
  - Agregar funciones: `persistHistory(history)`, `loadHistory()`
  - localStorage key: `neonomos:search-history`
  - Max 50 entries
  - Cargar al montar (useEffect con [])
  - Guardar al dispatch(success) o dispatch(restore)
  - Error handling: try-catch para JSON parse

- [ ] **T7.2** Modificar `src/components/search-history-panel.tsx`
  - Agregar boton "Limpiar historial" al header del panel
  - Callback: onClearHistory que limpia localStorage y estado
  - Confirmacion antes de limpiar ("Limpiar historial?")

- [ ] **T7.3** Test manual: historial de busqueda
  - Buscar 3 queries, recargar pagina, verificar que historial se restaura
  - Limpiar historial, verificar que se borra
  - Dependencias: T7.1, T7.2

---

## Fase 8 — Navegacion (sidebar, header, command palette)

- [ ] **T8.1** Modificar `src/components/app-sidebar.tsx`
  - Agregar seccion "Explorar" debajo de "Articulos recientes"
  - Links: "Temas juridicos" → /app/temas, "Conceptos" → /app/temas (con scroll)
  - Icono: BookOpen para temas, Lightbulb para conceptos

- [ ] **T8.2** Modificar `src/components/app-header.tsx`
  - Agregar "Temas" a nav links (entre "Buscar" y "Cambios")
  - Link a /app/temas
  - Active state cuando ruta empieza con /app/temas

- [ ] **T8.3** Modificar `src/components/command-palette.tsx`
  - Agregar busqueda de conceptos: fetch `/api/conceptos?q={query}&limit=5`
  - Agregar busqueda de temas: fetch `/api/temas?q={query}` (si API soporta)
  - Render en secciones separadas: Conceptos, Temas, Articulos
  - Conceptos: nombre + badge area
  - Temas: nombre + conteo conceptos
  - Navegacion: concepto → /app/concepto/[slug], tema → /app/temas/[slug]

- [ ] **T8.4** Test manual: navegacion
  - Verificar sidebar links
  - Verificar header link activo
  - Verificar Cmd+K muestra conceptos y temas
  - Dependencias: T8.1, T8.2, T8.3

---

## Fase 9 — Validacion integral

- [ ] **T9.1** Build y tests
  ```bash
  npm run build && npm test
  ```

- [ ] **T9.2** Flujo completo de exploracion
  - Dashboard → Temas → Derecho Penal → Tipos Penales → Homicidio calificado → Art. 123 → Jurisprudencia vinculada → Resumir con IA
  - Verificar que cada paso funciona sin errores

- [ ] **T9.3** Flujo completo de busqueda
  - Buscar "homicidio" → ver conceptos + articulos → click concepto → ver articulos vinculados → abrir articulo → ver jurisprudencia

- [ ] **T9.4** Validar criterios de exito (checklist de la SPEC)

- [ ] **T9.5** Documentar en AUDIT.md

---

## Orden de implementacion

```
T0.1-T0.2 (prerequisitos)
    ↓
T1.1-T1.4 (pagina temas)  →  T2.1-T2.4 (tema individual)
    ↓                              ↓
T3.1-T3.3 (concepto)  ←  T2.1 (ConceptCard shared)
    ↓
T4.1-T4.3 (guia)
    ↓
T5.1-T5.4 (juris en article)  ←  paralelo  →  T6.1-T6.3 (conceptos en search)
    ↓                                               ↓
T7.1-T7.3 (historial)                    T8.1-T8.4 (navegacion)
    ↓                                               ↓
    └──────────────────┬────────────────────────────┘
                       ↓
                 T9.1-T9.5 (validacion)
```

## Estimacion

- Fase 0: 15 min
- Fase 1: 3 horas (topic explorer + cards + page)
- Fase 2: 2 horas (topic detail + page)
- Fase 3: 3 horas (concept detail + juris inline summary)
- Fase 4: 2 horas (guide viewer + markdown rendering)
- Fase 5: 3 horas (jurisprudence section + API update + integration)
- Fase 6: 1.5 horas (concepts in search results)
- Fase 7: 1 hora (localStorage history)
- Fase 8: 2 horas (sidebar + header + command palette)
- Fase 9: 2 horas (validation)

**Total: ~20-25 horas**
