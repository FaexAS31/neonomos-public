# Spec 008 — Practice Area Manager (Áreas de Práctica)

## Summary

Auto-classify 481 laws into practice areas (Penal, Civil, Laboral, etc.) by name pattern matching. Let users filter the dashboard by their practice areas and persist the selection.

## Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Classification | Keyword matching on law name | No DB migration for codes; instant, deterministic |
| Storage | Computed at runtime from law name | No new column on legal_codes; avoids stale data |
| User prefs | `practice_areas TEXT[]` on user_preferences | Persist filter selection across sessions |
| UI | Filter chips above legislation grid | Low friction, visible, familiar pattern |
| Multi-select | Yes | Lawyers practice in 2-3 areas typically |

## Practice Areas

| Area | Spanish | Keywords |
|------|---------|----------|
| Penal | Penal | penal, delito, victima, secuestro, ejecucion penal |
| Civil | Civil | civil, notari, propiedad, arrendamiento |
| Familiar | Familiar | familia, adopcion, menores, violencia.*mujer, matrimonio |
| Mercantil | Mercantil | comercio, mercantil, sociedad, bancari, seguro |
| Laboral | Laboral | trabajo, laboral, sindicat, trabajador |
| Administrativo | Administrativo | administracion, transparencia, gobierno, municipio, presupuesto |
| Constitucional | Constitucional | constitucion, amparo, derechos humanos |
| Fiscal | Fiscal | fiscal, tributari, impuesto, hacienda, aduana, catastro |
| Ambiental | Ambiental | ambiental, ecologi, forestal, agua, pesca |
| Electoral | Electoral | electoral, partido, voto |
| Agrario | Agrario | agrari, ejido |

## Files

| File | Action |
|------|--------|
| `src/lib/practice-areas.ts` | Create — classification logic |
| `prisma/migrations/10_practice_areas/migration.sql` | Create — add practice_areas to user_preferences |
| `prisma/schema.prisma` | Edit — add practiceAreas field |
| `src/app/api/practice-areas/route.ts` | Create — GET practice areas with counts |
| `src/app/api/preferences/route.ts` | Edit — support practiceAreas |
| `src/app/app/page.tsx` | Edit — add filter chips |
