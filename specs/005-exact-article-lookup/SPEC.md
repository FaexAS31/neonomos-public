# SPEC 005 — Busqueda Exacta de Articulos

## Objetivo

Permitir al abogado encontrar un articulo especifico en 1-2 segundos escribiendo su referencia natural: "Art. 123 del Codigo Penal Federal", "articulo 16 constitucional", "Art. 315 bis CPF".

Hoy esto requiere navegar el arbol o usar busqueda semantica (lenta, imprecisa para lookup exacto). Un abogado hace este tipo de consulta 20-50 veces al dia.

---

## Problema actual

El endpoint `buscar-rapido` (Command Palette) hace:
```sql
WHERE article_num ILIKE '%query%' OR content ILIKE '%query%'
```

Problemas:
1. Busca en `content` → resultados ruidosos (artículo que MENCIONA "123" en su texto)
2. No entiende "Art. 123 CPF" como una referencia estructurada
3. No prioriza match exacto de numero sobre match parcial
4. Limite de 8 resultados sin contexto de ley
5. Requiere abrir Command Palette primero (Cmd+K → escribir → Enter → seleccionar)

## Solucion

Parsear la entrada del usuario para detectar referencia estructurada y hacer lookup directo.

---

## Parser de referencia legal

Input del usuario → parse → `{articleNum, codeHint}` → query exacta

### Patrones a detectar

```
"Art. 123 CPF"               → {num: "123", hint: "CPF"}
"articulo 123 del CPF"       → {num: "123", hint: "CPF"}
"art 16 constitucional"      → {num: "16", hint: "constitucional"}
"123 bis codigo penal"       → {num: "123 bis", hint: "codigo penal"}
"Art. 315 bis CNPP"          → {num: "315 bis", hint: "CNPP"}
"articulo 1 CPEUM"           → {num: "1", hint: "CPEUM"}
"art. 20 apartado B"         → {num: "20", hint: null} // apartado es parte del contenido
"133 constitucional"         → {num: "133", hint: "constitucional"}
"homicidio calificado"       → null (no es referencia, es concepto → semantic search)
```

### Regex principal

```typescript
const ARTICLE_REF_PATTERN = /^(?:art[íi]?c?u?l?o?\.?\s*)(\d+(?:\s*(?:bis|ter|quater|quinquies))?(?:\s*\d+)?)\s*(?:del?\s+)?(.+)?$/i;
```

Si NO matchea → es busqueda conceptual, usar flujo actual (semantica).
Si matchea → es referencia exacta, usar lookup directo.

### Resolucion de codeHint a codeId

Mapeo de abreviaciones comunes a `code_id`:

```typescript
const CODE_ALIASES: Record<string, string[]> = {
  // Federales
  "codigo_penal_federal": ["cpf", "codigo penal federal", "codigo penal", "penal federal", "cp"],
  "codigo_nacional_procedimientos_penales": ["cnpp", "codigo nacional", "procedimientos penales"],
  "codigo_civil_federal": ["ccf", "codigo civil federal", "codigo civil", "civil federal"],
  "codigo_fiscal_federacion": ["cff", "codigo fiscal", "fiscal"],
  "codigo_comercio": ["ccom", "codigo de comercio", "comercio"],
  "constitucion_federal": ["cpeum", "constitucion", "constitucional", "carta magna", "const"],
  // BC
  "ley_organica_poder_judicial_bc": ["lopjbc", "poder judicial bc"],
  // ... etc
};
```

Tambien: fuzzy match contra `legal_codes.name` para hints que no estan en el alias map.

---

## API

### Nuevo endpoint: `/api/articulos/lookup`

```
GET /api/articulos/lookup?num=123&codeId=codigo_penal_federal
GET /api/articulos/lookup?num=123+bis&codeId=codigo_penal_federal
GET /api/articulos/lookup?num=123  (sin codeId: buscar en todas las leyes)
```

Response:
```json
{
  "exact": {
    "id": "uuid",
    "articleNum": "123",
    "codeId": "codigo_penal_federal",
    "codeName": "Código Penal Federal",
    "book": "Segundo",
    "title": "Título XIX",
    "chapter": "Capítulo III",
    "snippet": "Primeras 150 chars del contenido..."
  },
  "alternatives": [
    // otros articulos "123" en otras leyes (si no se especifico codeId)
  ]
}
```

Query SQL:
```sql
-- Con codeId
SELECT a.id, a.article_num, a.code_id, c.name as code_name,
       a.book, a.title, a.chapter,
       LEFT(a.content, 150) as snippet
FROM articles a
JOIN legal_codes c ON c.id = a.code_id
WHERE a.article_num = $1 AND a.code_id = $2
LIMIT 1;

-- Sin codeId (buscar en todas)
SELECT a.id, a.article_num, a.code_id, c.name as code_name,
       a.book, a.title, a.chapter,
       LEFT(a.content, 150) as snippet
FROM articles a
JOIN legal_codes c ON c.id = a.code_id
WHERE a.article_num = $1
ORDER BY c.article_count DESC  -- leyes mas grandes primero (mas probables)
LIMIT 10;
```

Rate limit: 60 req/min (mismo que buscar-rapido).

### Mejorar endpoint existente: `/api/articulos/buscar-rapido`

Agregar deteccion de referencia en el endpoint existente para que el Command Palette automaticamente use lookup cuando detecta un patron de articulo:

```typescript
// En buscar-rapido/route.ts
const ref = parseArticleReference(q);
if (ref) {
  // Lookup exacto en vez de ILIKE
  return lookupExact(ref.articleNum, ref.codeId);
}
// Fallback: ILIKE existente
```

---

## UI

### Opcion A: Integrar en Command Palette (recomendada para v1)

El Command Palette ya es el punto de entrada de busqueda. Mejorarlo:

1. Detectar que el usuario escribio una referencia (regex match)
2. Mostrar resultado exacto con prioridad maxima en la lista
3. Icono diferente: target/crosshair en vez de FileText
4. Grupo "Resultado exacto" arriba de todo

```
Resultado exacto
  ⊕ Art. 123 — Código Penal Federal
      Capítulo III — Del homicidio

Artículos (ILIKE)
  Art. 1230 — Ley de...
  Art. 23 — Código Civil...

Búsqueda avanzada
  Buscar por concepto: "Art. 123 CPF"
```

### Opcion B: Barra de consulta rapida en el workspace (para spec 001)

El Research Workspace puede tener un input dedicado que detecta automaticamente si es referencia o concepto:

```
[🔍 Art. 123 CPF]  → lookup directo
[🔍 homicidio calificado] → semantic search
```

Indicador visual que cambia segun el modo detectado:
- Referencia detectada: icono de target, fondo azul claro
- Concepto detectado: icono de search, fondo neutral

### Opcion C: Ambas (ideal)

Ambas opciones son complementarias y comparten la misma logica de parse + lookup.

---

## Parser como utilidad compartida

```typescript
// src/lib/article-reference-parser.ts

export interface ParsedReference {
  articleNum: string;     // "123", "123 bis", "315 bis 1"
  codeHint: string | null; // "CPF", "codigo penal federal", null
  codeId: string | null;   // resolved code_id or null
  raw: string;            // input original
}

export function parseArticleReference(input: string): ParsedReference | null {
  // 1. Regex match
  // 2. Normalize article num (trim, lowercase suffixes)
  // 3. Resolve codeHint to codeId (alias map + fuzzy)
  // 4. Return parsed or null
}

export function resolveCodeHint(hint: string, codes: {id: string, name: string}[]): string | null {
  // 1. Check alias map
  // 2. Fuzzy match against code names
  // 3. Return best match or null
}
```

Este parser se usa en:
- Command Palette (existente)
- Buscar-rapido endpoint (existente)
- Lookup endpoint (nuevo)
- Research Workspace input (spec 001)

---

## Consideraciones

- **Normalizacion de article_num**: El scraper ya normaliza ("1o" → "1", "320 BIS" → "320 bis"). El parser debe aplicar la misma normalizacion al input del usuario.
- **Ambiguedad**: "Art. 123" sin ley podria ser de 10+ leyes. Mostrar alternatives ordenadas por relevancia (leyes mas consultadas primero).
- **Performance**: Lookup exacto con indice es < 5ms. Mucho mas rapido que ILIKE o semantic search.
- **Indice**: `articles` ya tiene `@@unique([codeId, articleNum])` → lookup por ambos es O(1).
