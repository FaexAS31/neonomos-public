# SPEC 009 — Data Foundation (Cimientos de Datos)

## Objetivo

El sistema tiene infraestructura sofisticada (auth, billing, rate limiting, caching) pero datos vacios en capas criticas: cero jurisprudencia, cero resumenes, cero knowledge paths, foreign keys faltantes, y deuda tecnica que amenaza integridad de datos. Esta spec corrige los cimientos antes de construir la capa de conocimiento.

Sin datos reales de jurisprudencia, resumenes de articulos, y knowledge paths, los componentes `ArticleSummary`, `GuidedKnowledgePath`, y las secciones de jurisprudencia en `GroupedResults` son UI muerta — renderizan vacios o "Proximamente".

## Decisiones de Diseno

| Decision | Opcion elegida | Razon |
|----------|---------------|-------|
| FK constraints | Agregar FKs formales via migracion | String refs causan orphans; Prisma 7 soporta @relation sin adapter issues |
| Jurisprudence load | SJF primero, CIDH segundo | SJF tiene mas relevancia para litigantes BC; API publica descubierta |
| Summary generation | Batch via GPT-4o-mini | Script `generate-summaries.ts` ya existe, solo necesita ejecutarse y validarse |
| Knowledge path | Generar junto con summary | Misma llamada OpenAI, misma iteracion por articulo |
| Env validation | Zod refine para Upstash pair | Crash silencioso si solo una variable esta configurada |
| Dead code | Eliminar inmediatamente | Cada archivo muerto confunde al siguiente desarrollador |

## Problema actual

### 1. Foreign keys faltantes

```
Article.codeId (VARCHAR) ──string ref──> LegalCode.id
ReformDecree.codeId (VARCHAR) ──string ref──> LegalCode.id
UserFollow.codeId (VARCHAR) ──string ref──> LegalCode.id
```

Si `LegalCode` se elimina fuera de Prisma (ej. SQL directo, migracion manual), los articulos quedan huerfanos sin deteccion. Esto es el dato mas critico del sistema — 6500+ articulos dependen de esta relacion.

### 2. Tablas vacias

```sql
SELECT COUNT(*) FROM jurisprudence;     -- 0
SELECT COUNT(*) FROM cidh_cases;        -- 0
SELECT COUNT(*) FROM article_jurisprudence;  -- 0
SELECT COUNT(*) FROM article_cidh;      -- 0
```

Los scrapers SJF y CIDH estan construidos (spec 003), pero nunca se han ejecutado contra datos reales. Las tablas de linking estan vacias.

### 3. Columnas NULL

```sql
SELECT COUNT(*) FROM articles WHERE summary IS NOT NULL;       -- 0
SELECT COUNT(*) FROM articles WHERE knowledge_path IS NOT NULL; -- 0
```

El script `scripts/generate-summaries.ts` existe pero nunca se ejecuto.

### 4. Bugs conocidos

- `DELETE /api/follows`: Sin try-catch, fallo silencioso
- `GET /api/articulos/[id]`: Double-cast `as unknown as KnowledgePath` inseguro
- `src/lib/env.ts`: Upstash URL y TOKEN validados independientemente como opcionales

---

## Fase 1 — Integridad de datos (Foreign Keys)

### Migracion 12: Foreign Key Constraints

```sql
-- 12_foreign_key_constraints/migration.sql

-- Verificar que no existen orphans antes de agregar FK
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM articles a
    LEFT JOIN legal_codes lc ON a.code_id = lc.id
    WHERE lc.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Orphaned articles detected — clean up before migration';
  END IF;
END $$;

-- Article.codeId → LegalCode.id
ALTER TABLE articles
  ADD CONSTRAINT fk_articles_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE RESTRICT;

-- ReformDecree.codeId → LegalCode.id
ALTER TABLE reform_decrees
  ADD CONSTRAINT fk_reform_decrees_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE RESTRICT;

-- UserFollow.codeId → LegalCode.id
ALTER TABLE user_follows
  ADD CONSTRAINT fk_user_follows_legal_code
  FOREIGN KEY (code_id) REFERENCES legal_codes(id)
  ON DELETE CASCADE;
```

**Decision**: `ON DELETE RESTRICT` para articles y reform_decrees (nunca borrar un codigo con articulos). `ON DELETE CASCADE` para user_follows (si se elimina un codigo, limpiar follows).

**Prisma schema update**:

```prisma
model Article {
  // Change codeId from bare String to proper relation
  codeId    String    @map("code_id") @db.VarChar(50)
  legalCode LegalCode @relation(fields: [codeId], references: [id], onDelete: Restrict)
  // ... rest unchanged
}

model ReformDecree {
  codeId    String    @map("code_id") @db.VarChar(50)
  legalCode LegalCode @relation(fields: [codeId], references: [id], onDelete: Restrict)
  // ... rest unchanged
}

// UserFollow already has relation defined, just ensure onDelete: Cascade
```

### Migracion 13: Missing Indexes

```sql
-- 13_missing_indexes/migration.sql

CREATE INDEX idx_scrape_runs_status ON scrape_runs(status);
CREATE INDEX idx_article_relations_relation_type ON article_relations(relation_type);
```

---

## Fase 2 — Carga de jurisprudencia

### SJF (Tesis SCJN)

El scraper SJF (`scraper/src/scrapers/sjf_scraper.py`) usa los endpoints publicos del microservicio:
```
/services/sjftesismicroservice/api/public/tesis
```

**Estrategia de carga inicial**:
1. Ejecutar `jm-scrape sjf --materias Penal,Civil,Constitucional --max-tesis 10000`
2. Materias prioritarias para BC: Penal, Civil, Constitucional, Laboral, Administrativo
3. Generar embeddings durante scrape (batch 100)
4. Validar: minimo 1000 tesis cargadas, embeddings non-null

**Validacion post-carga**:
```sql
SELECT tipo, COUNT(*) FROM jurisprudence GROUP BY tipo;
-- Esperado: jurisprudencia (binding), tesis_aislada (persuasive)

SELECT COUNT(*) FROM jurisprudence WHERE embedding IS NOT NULL;
-- Debe ser > 90% del total
```

### CIDH (Corte Interamericana)

El scraper CIDH (`scraper/src/scrapers/cidh_scraper.py`) parsea HTML de corteidh.or.cr.

**Estrategia**:
1. Ejecutar `jm-scrape cidh --countries Mexico`
2. Priorizar casos contra Mexico (relevancia directa)
3. Despues ampliar a casos con doctrina citada en Mexico

**Validacion post-carga**:
```sql
SELECT country, COUNT(*) FROM cidh_cases GROUP BY country;
SELECT COUNT(*) FROM cidh_cases WHERE embedding IS NOT NULL;
```

---

## Fase 3 — Generacion de resumenes y knowledge paths

### Script existente

`scripts/generate-summaries.ts` ya existe. Genera:
- `summary`: Resumen en lenguaje llano (1-3 parrafos)
- `knowledgePath`: JSON con 4 secciones (coreConcept, legalRequirements, caseInterpretations, jurisprudentialMeaning)

**Estrategia de ejecucion**:
1. Ejecutar en batches de 50 articulos
2. Priorizar articulos con mas relaciones (mayor impacto visual)
3. Rate limit: 60 RPM contra OpenAI (tier 1)
4. Costo estimado: ~6500 articulos * ~500 tokens/articulo = ~3.25M tokens = ~$0.50 USD con GPT-4o-mini

**Validacion**:
```sql
SELECT COUNT(*) FROM articles WHERE summary IS NOT NULL;
-- Objetivo: > 95% de articulos

SELECT COUNT(*) FROM articles
WHERE knowledge_path IS NOT NULL
AND knowledge_path::text != 'null';
-- Mismo objetivo
```

### Handling de errores

Articulos que fallen la generacion deben marcarse para retry:
```typescript
// En generate-summaries.ts, agregar campo de tracking
// Si un articulo falla 3 veces, skip y log
```

---

## Fase 4 — Fixes de bugs criticos

### 4.1 DELETE /follows — Missing try-catch

**Archivo**: `src/app/api/follows/route.ts`

```typescript
// ANTES (buggy):
await prisma.userFollow.deleteMany({
  where: { userId: session.user.id, codeId, articleId: articleId || null }
});
return NextResponse.json({ ok: true });

// DESPUES (fixed):
try {
  const result = await prisma.userFollow.deleteMany({
    where: { userId: session.user.id, codeId, articleId: articleId || null }
  });
  if (result.count === 0) {
    return NextResponse.json({ error: "No se encontro el seguimiento" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
} catch {
  return NextResponse.json({ error: "Error al dejar de seguir" }, { status: 500 });
}
```

### 4.2 Unsafe double-cast en articulos/[id]

**Archivo**: `src/app/api/articulos/[id]/route.ts`

```typescript
// ANTES:
knowledgePath: (article.knowledgePath as unknown as KnowledgePath) ?? null,

// DESPUES — validate with runtime check:
knowledgePath: article.knowledgePath
  ? validateKnowledgePath(article.knowledgePath)
  : null,
```

Donde `validateKnowledgePath` hace type guard basico:

```typescript
function validateKnowledgePath(data: unknown): KnowledgePath | null {
  if (!data || typeof data !== 'object') return null;
  const kp = data as Record<string, unknown>;
  return {
    coreConcept: typeof kp.coreConcept === 'string' ? kp.coreConcept : null,
    legalRequirements: Array.isArray(kp.legalRequirements) ? kp.legalRequirements : [],
    caseInterpretations: Array.isArray(kp.caseInterpretations) ? kp.caseInterpretations : [],
    jurisprudentialMeaning: typeof kp.jurisprudentialMeaning === 'string' ? kp.jurisprudentialMeaning : null,
  };
}
```

### 4.3 Upstash env validation gap

**Archivo**: `src/lib/env.ts`

```typescript
// ANTES:
UPSTASH_REDIS_REST_URL: z.string().min(1).optional(),
UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),

// DESPUES — require both or neither:
const envSchema = z.object({
  // ... other fields ...
  UPSTASH_REDIS_REST_URL: z.string().min(1).optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().min(1).optional(),
}).refine(
  (data) => {
    const hasUrl = !!data.UPSTASH_REDIS_REST_URL;
    const hasToken = !!data.UPSTASH_REDIS_REST_TOKEN;
    return hasUrl === hasToken; // both set or both unset
  },
  { message: "UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN must both be set or both be unset" }
);
```

---

## Fase 5 — Limpieza de codigo muerto

### Eliminar

| Archivo/Dep | Tipo | Accion |
|-------------|------|--------|
| `scraper/src/parsers/numerals.py` | Modulo muerto (54 lineas, nunca importado) | `rm` |
| `@testing-library/jest-dom` | Dep muerta (vitest, no jest) | `npm uninstall` |

### Actualizar MEMORY.md

Eliminar referencia a "stale GraphNode/GraphEdge types" — ya fueron limpiados.
Eliminar referencia a "d3-force, @types/d3-force" — ya fueron desinstalados.

---

## Archivos afectados

### Nuevos
- `prisma/migrations/12_foreign_key_constraints/migration.sql`
- `prisma/migrations/13_missing_indexes/migration.sql`

### Modificados
- `prisma/schema.prisma` — FK relations for Article, ReformDecree
- `src/app/api/follows/route.ts` — try-catch en DELETE
- `src/app/api/articulos/[id]/route.ts` — replace double-cast
- `src/lib/env.ts` — Zod refine for Upstash pair

### Eliminados
- `scraper/src/parsers/numerals.py`

### Ejecutados (no modificados)
- `scripts/generate-summaries.ts` — batch execution
- `jm-scrape sjf` — load tesis data
- `jm-scrape cidh` — load CIDH data

---

## Criterios de exito

1. `SELECT COUNT(*) FROM jurisprudence` > 1000
2. `SELECT COUNT(*) FROM cidh_cases` > 50
3. `SELECT COUNT(*) FROM articles WHERE summary IS NOT NULL` > 6000
4. Zero orphan articles: `SELECT COUNT(*) FROM articles a LEFT JOIN legal_codes lc ON a.code_id = lc.id WHERE lc.id IS NULL` = 0
5. `DELETE /api/follows` returns proper error on failure
6. No `as unknown as` casts in API routes
7. `numerals.py` deleted, `@testing-library/jest-dom` uninstalled
