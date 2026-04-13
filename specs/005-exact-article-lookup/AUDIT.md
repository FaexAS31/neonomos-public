# AUDIT 005 — Busqueda Exacta de Articulos

## Estado actual

### Busqueda rapida: `/api/articulos/buscar-rapido`

```sql
SELECT id, article_num, code_id, book, title, chapter
FROM articles
WHERE article_num ILIKE $1 OR content ILIKE $1
ORDER BY
  CASE WHEN article_num ILIKE $1 THEN 0 ELSE 1 END,
  code_id, article_num
LIMIT 8
```

- Parametro: `%query%` (ILIKE con wildcards)
- Busca en article_num Y content — ruidoso para referencias exactas
- No parsea la entrada — trata "Art. 123 CPF" como texto plano
- No resuelve abreviaciones de leyes
- 60 req/min rate limit
- Usado por: Command Palette (debounce 250ms)

### Command Palette flow

1. Cmd+K → abre dialog
2. Usuario escribe
3. Debounce 250ms → fetch buscar-rapido
4. Resultados en grupo "Articulos"
5. Click → navega a `/app/articulo/{id}`
6. Si > 2 chars, muestra "Buscar por concepto juridico" → semantic search

No distingue entre "Art. 123 CPF" (referencia exacta) y "homicidio" (concepto).

### Indice existente en articles

```prisma
model Article {
  // ...
  @@unique([codeId, articleNum])  // ← indice compuesto, perfecto para lookup
}
```

La constraint unique `(code_id, article_num)` YA funciona como indice. Lookup exacto por ambos campos es O(1).

### Normalizacion de article_num (scraper)

El scraper normaliza al insertar:
- "1o" → "1"
- "3o. Bis" → "3 bis"
- "320  BIS" → "320 bis"
- "135 bis 1" → "135 bis 1"

El parser de input del usuario debe aplicar la misma normalizacion.

Referencia: `scraper/src/parsers/article.py`

### Abreviaciones de leyes usadas por abogados mexicanos

Abreviaciones comunes que el parser debe entender:

| Abreviacion | Ley |
|------------|-----|
| CPF | Codigo Penal Federal |
| CNPP | Codigo Nacional de Procedimientos Penales |
| CCF | Codigo Civil Federal |
| CFF | Codigo Fiscal de la Federacion |
| CCom | Codigo de Comercio |
| CPEUM | Constitucion Politica de los Estados Unidos Mexicanos |
| LA | Ley de Amparo |
| LOPJF | Ley Organica del Poder Judicial de la Federacion |
| LFTR | Ley Federal de Telecomunicaciones y Radiodifusion |
| LGTAIP | Ley General de Transparencia |
| LGPIST | Ley General del Sistema Nacional de Seguridad Publica |

Para leyes BC:
| Abreviacion | Ley |
|------------|-----|
| CPBC | Constitucion Politica del Estado de B.C. (si existe) |
| LOPJBC | Ley Organica del Poder Judicial de B.C. |

El alias map debe ser extensible (nuevo YAML o constante TS).

### Componentes a modificar

| Componente | Cambio |
|------------|--------|
| Command Palette | Detectar referencia, mostrar resultado exacto primero |
| buscar-rapido endpoint | Agregar deteccion de referencia con lookup exacto |
| Nuevo: article-reference-parser.ts | Utility compartida |
| Nuevo: lookup endpoint | API dedicada para lookup exacto |
| Nuevo: code-aliases.ts | Mapa de abreviaciones |

### Riesgos

1. **Falsos positivos del parser**: "123 causas penales" podria parsearse como referencia a articulo 123. Mitigacion: el regex requiere prefijo "art" o que todo el input sea un numero.
2. **Abreviaciones ambiguas**: "CP" podria ser Codigo Penal Federal o Constitucion Politica. Mitigacion: mostrar alternatives, priorizando leyes federales mas grandes.
3. **Article nums no normalizados**: Si el usuario escribe "artículo primero" (ordinal en texto). Mitigacion: fuera de alcance para v1, solo numeros arabigos.
