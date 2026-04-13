# Spec 007 — Export Research (Exportar Investigación)

## Summary

One-click PDF export of an expediente's complete research: articles grouped by law, highlights, notes, and connections.

## Motivation

Lawyers build expedientes by bookmarking articles, highlighting text, writing notes, and connecting related articles. There's no way to export this research — the gap between "investigating" and "acting" (writing legal briefs) is the biggest usability hole.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Format | PDF only | PDFKit is pure JS, serverless-safe. Lawyers share PDFs. |
| Library | `pdfkit` | Pure Node.js, zero native deps, works in Vercel/serverless |
| Grouping | Articles by law name | Matches how lawyers think — by legal body |
| Notes | Fetch ALL (no cap) | Export is one-time read; must include complete research |
| Code names | Resolve codeId → LegalCode.name | Professional output needs full law names |
| Summaries | Include when available | Adds value; graceful skip when NULL |
| Limit | Max 200 articles | Prevents abuse; within serverless limits |
| Fonts | Built-in Helvetica | Covers Spanish characters (ISO Latin-1) |

## PDF Layout

- Header: title, expediente name, description, date, counts
- Articles: grouped by law (alphabetical), natural-sorted by articleNum
  - Hierarchy path, summary (if available), full content, notes
- Connections: source ↔ target with code names and optional note
- Footer: "Exportado desde Neonomos" + page numbers

## Files

| File | Action |
|------|--------|
| `src/lib/pdf-export.ts` | Create — PDF generation core |
| `src/app/api/expedientes/[id]/export/route.ts` | Create — API endpoint |
| `src/app/app/expedientes/[id]/page.tsx` | Edit — add export button |
| `src/lib/__tests__/pdf-export.test.ts` | Create — unit tests |

## Endpoint

```
GET /api/expedientes/[id]/export
```

- Auth: requireAuth with rate limit (5 req/min)
- 404: expediente not found / not owned
- 400: zero articles or >200 articles
- Response: PDF with Content-Disposition attachment
