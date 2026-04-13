# AUDIT 002 — Article View Redesign

## Estado actual del article viewer

### Archivo principal: `src/components/article-viewer.tsx` (738 lineas)

Componente monolitico que orquesta toda la vista de articulo.

### Estructura actual de la pagina

```
ArticleViewer
├── AppBreadcrumb (code > book > title > chapter > article)
├── Heading (Art. num + badges + action buttons)
│   ├── Source PDF link
│   ├── Copy button
│   ├── Notes toggle (si hay expediente activo)
│   └── Bookmark button (si hay expediente activo)
├── Vigency bar (reformado/vigente/sin reformas)
├── Content Card (HighlightedContent — dynamic import)
├── Create Expediente Dialog
├── RelationsSection (outgoing + incoming, grouped by type)
├── ArticleHistory (version diffs — dynamic import)
├── ArticleSiblingNav (prev/next)
├── FeedbackWidget
└── NotesPanel (right side, conditionally rendered)
```

### Que existe y que NO existe

| Concepto | Existe | Ubicacion |
|----------|--------|-----------|
| Resumen simple | NO | No hay campo `summary` en articles |
| Concepto central | NO | No hay campo ni generacion |
| Requisitos legales | NO | No hay campo ni generacion |
| Interpretaciones jurisprudenciales | NO | No hay datos de jurisprudencia |
| Significado jurisprudencial | NO | No hay datos de jurisprudencia |
| Relaciones entre articulos | SI | `RelationsSection` con outgoing/incoming |
| Historial de versiones | SI | `ArticleHistory` con diffs |
| Vigencia/reformas | SI | Vigency bar con colores |
| Notas personales | SI | `NotesPanel` con highlights + general |
| Bookmarks | SI | Bookmark a expediente activo |

### Hooks usados por ArticleViewer

| Hook | Datos | Storage |
|------|-------|---------|
| `useArticle(id)` | article detail + relations + vigency | useReducer |
| `useArticleHistory(id)` | version history | useReducer |
| `useArticleNotes(caseId, articleId)` | notes + highlights | useReducer |
| `useTrackEvent()` | event logging | API call |
| `useRecentArticles()` | recent visit tracking | localStorage |
| `useLegalCodes()` | code list (for name lookup) | context |
| `useExpedienteContext()` | active case, bookmark | context |

### Datos del articulo (tipo ArticleDetail)

```typescript
interface ArticleDetail {
  id: string;
  codeId: string;
  book: string;
  title: string;
  chapter: string;
  articleNum: string;
  content: string;
  hierarchyPath: string;
  lastUpdated: string | null;
  relations: ArticleRelation[];
  versionCount: number;
  lastReformDate: string | null;
  lastReformDecree: { number: string | null; description: string | null } | null;
  vigencyStatus: "vigente" | "reformado_reciente" | "sin_reformas";
}
```

NO incluye: `summary`, `knowledgePath`, `codeType`, `jurisdiction`.

### API de articulo: `/api/articulos/[id]`

Retorna ArticleDetail completo. Hay que agregar `summary` y `knowledgePath` al query.

### RelationsSection — analisis

Componente embebido en article-viewer.tsx (lineas 117-265).

Estado actual:
- Agrupa por tipo de relacion (menciona, remite, etc.)
- Separa outgoing vs incoming
- Grid de 2 columnas (sm:grid-cols-2)
- Collapse threshold: 6 relaciones
- Muestra Badge con Art. num + snippet

Problemas:
- No prioriza por relevancia (no usa weight/confidence)
- Grid 2-col es denso para mobile
- No hay indicador de importancia relativa

### Schema de la tabla articles

```sql
CREATE TABLE articles (
  id UUID PRIMARY KEY,
  code_id TEXT NOT NULL,
  book TEXT,
  title TEXT,
  chapter TEXT,
  article_num TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536),
  hierarchy_path TEXT,
  last_updated DATE,
  content_hash TEXT
);
```

Campos faltantes para esta spec: `summary TEXT`, `knowledge_path JSONB`.

### Grafo — estado actual

El grafo (@xyflow/react) ya fue ELIMINADO completamente en cleanup anterior. No hay visualizacion de grafo. Las relaciones se muestran como lista de cards (RelationsSection). No hay conflicto con "no mostrar grafo como interfaz principal" porque ya no existe.

### Performance considerations

- `HighlightedContent` ya es dynamic import (code split)
- `ArticleHistory` ya es dynamic import
- Nuevos componentes (`ArticleSummary`, `GuidedKnowledgePath`) son ligeros (solo renderizan texto)
- No requieren dynamic import
- `knowledgePath` puede ser null sin degradar performance (conditional render)

### Impacto en otros componentes

| Componente | Impacto |
|------------|---------|
| `article-viewer.tsx` | Modificar — insertar nuevas secciones |
| `useArticle` hook | Modificar — mapear nuevos campos |
| `/api/articulos/[id]` route | Modificar — incluir summary y knowledge_path en query |
| `types/index.ts` | Modificar — extender ArticleDetail |
| Prisma schema | Modificar — agregar campos |
| Migration | Nueva — ALTER TABLE |
| Todo lo demas | Sin cambios |
