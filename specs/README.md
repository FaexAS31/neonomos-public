# Neonomos — Especificaciones de Producto

Directorio de specs para desarrollo spec-driven. Cada spec incluye:

- `SPEC.md` — Especificacion completa del feature
- `AUDIT.md` — Analisis del estado actual y decisiones arquitectonicas
- `TASKS.md` — Checklist de implementacion con dependencias

## Specs completadas (001-008)

| # | Feature | Estado |
|---|---------|--------|
| 001 | [Research Workspace](./001-research-workspace/) | Core completo |
| 002 | [Article View Redesign](./002-article-view-redesign/) | Core completo. Pendiente: ejecutar pipeline summary/KP |
| 003 | [Jurisprudence Scraper](./003-jurisprudence-scraper/) | CIDH + SJF scrapers implementados. Pendiente: data load |
| 004 | [Reform Alerts](./004-reform-alerts/) | Core + integracion. Pendiente: email Resend |
| 005 | [Exact Article Lookup](./005-exact-article-lookup/) | Completo |
| 006 | [Production Hardening](./006-production-hardening/) | Completo |
| 007 | [Export Research](./007-export-research/) | Completo |
| 008 | [Practice Areas](./008-practice-areas/) | Completo |

## Specs activas — Roadmap v2 (009-013)

Resultado de la auditoria arquitectonica del 2026-03-12. Transforma el sistema de buscador de articulos a plataforma de conocimiento juridico.

| # | Feature | Estado | Dependencias | Estimacion |
|---|---------|--------|-------------|------------|
| 009 | [Data Foundation](./009-data-foundation/) | Parcial (schema+scrapers done, data BLOCKED on API key) | Ninguna | 15-20h |
| 010 | [Knowledge Graph](./010-knowledge-graph/) | Parcial (schema+APIs+frontend done, data BLOCKED on API key) | 009 | 20-30h |
| 011 | [AI Integration](./011-ai-integration/) | Pendiente | 009, 010 | 16-20h |
| 012 | [UX Exploration](./012-ux-exploration/) | Pendiente | 010, 011 | 20-25h |
| 013 | [Advanced Features](./013-advanced-features/) | Pendiente | 009-012 | 40-50h |

## Orden de implementacion v2

```
Spec 009 — Data Foundation (cimientos)
  │  FK constraints, load jurisprudencia, generate summaries,
  │  bug fixes, dead code cleanup
  │
  ↓
Spec 010 — Knowledge Graph (grafo de conocimiento)
  │  LegalConcept, LegalTopic, LegalGuide models
  │  Concept extraction, topic taxonomy, guide generation
  │  Link jurisprudencia ↔ articulos
  │
  ↓
Spec 011 — AI Integration (IA funcional)
  │  Article explanation (streaming), juris summaries
  │  Hybrid search (semantic + keyword), concept search
  │  Enrich knowledge paths con jurisprudencia
  │
  ↓
Spec 012 — UX Exploration (navegacion de conocimiento)
  │  Topic pages, concept pages, guide pages
  │  Jurisprudence in article view, concepts in search
  │  Persistent search history, navigation updates
  │
  ↓
Spec 013 — Advanced Features (diferenciacion)
    Document upload + AI analysis
    Citation graph visualization (D3)
    Reform comparison (side-by-side diff)
    SSE notifications, NOM scraping
```

**Total estimado: ~110-145 horas de implementacion**

## Restricciones globales

- **Stack**: Next.js 16 + React 19 + Prisma 7 + Tailwind v4 + shadcn/ui
- **Patrones**: useReducer para state async, lazy init para clientes externos, Suspense boundaries para useSearchParams
- **AI**: GPT-4o-mini para batch/streaming, text-embedding-3-small para embeddings
- **UI**: Todo en espanol, codigo en ingles
- **No romper funcionalidad existente**: Extender, no reescribir
- **Spec-first**: Codigo no precede al spec
