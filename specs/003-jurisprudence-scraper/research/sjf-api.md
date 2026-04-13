# SJF API — Investigación Completa

## Resumen

El Semanario Judicial de la Federación (SJF) en `sjf2.scjn.gob.mx` es una SPA Angular sobre **JHipster** con gateway de microservicios. Los endpoints previamente bloqueados (`/api/tesis`) requieren auth, pero los endpoints de **microservicios públicos** no requieren autenticación.

## Endpoints Descubiertos (Funcionales)

### Búsqueda (POST)
```
POST https://sjf2.scjn.gob.mx/services/sjftesismicroservice/api/public/tesis?page={n}&size={s}
Content-Type: application/json

{
  "classifiers": [{"name": "materias", "value": ["Penal"]}],
  "searchTerms": [],
  "bFacet": true,
  "ius": []
}
```

Response: `{ documents: [...], classifiers: [...], total: 311177, totalPage: 311177 }`

### Detalle (GET)
```
GET https://sjf2.scjn.gob.mx/services/sjftesismicroservice/api/public/tesis/{ius}?isSemanal={0|1}
```

Response: Objeto completo con `texto` (HTML), `precedentes` (HTML), `materias`, `rubro`, etc.

### Health
```
GET https://sjf2.scjn.gob.mx/services/sjftesismicroservice/api/public/health
→ {"status":"UP","details":{"elasticsearch":"UP","db":"UP","dbSemanal":"UP"}}
```

### Otros microservicios (misma estructura)
- `/services/sjfejecutoriamicroservice/api/public/ejecutorias` — Sentencias
- `/services/sjfvotosmicroservice/api/public/votos` — Votos
- `/services/sjfacuerdosmicroservice/api/public/acuerdos` — Acuerdos
- `/services/sjftesismicroservice/api/public/historicalfile` — Archivo histórico

## Arquitectura

- **Framework**: Angular 18+ + Angular Material 3 + JHipster
- **Backend**: Spring Boot microservices + Elasticsearch
- **Gateway**: JHipster gateway con Imperva CDN
- **Auth**: Bearer JWT vía `api/authenticate` — pero endpoints `/api/public/` no requieren auth
- **Bundles**: `main.f0b4179a4a3892c0.js` → lazy-loads chunk 697 (923KB app core)

## Campos del Documento (búsqueda)

| Campo | Ejemplo | Notas |
|-------|---------|-------|
| ius | 2031822 | ID único (registro digital) |
| rubro | "BENEFICIO PRELIBERACIONAL..." | Título/encabezado |
| claveTesis | "P./J. 6/2026 (12a.)" | Clave de identificación |
| ta_tj | 1 | 1=jurisprudencia, 2=tesis aislada |
| semanal | 1 | 1=Semanario, 0=archivo |
| sala | "Pleno" | Instancia emisora |
| epocaAbr | "12a. Época" | Época abreviada |
| materias | null (en lista) | Solo disponible en detalle |
| texto | null (en lista) | Solo disponible en detalle |
| fechaPublicacion | "2026-03-06T10:09:00Z" | Fecha ISO |

## Campos adicionales en Detalle

| Campo | Tipo | Notas |
|-------|------|-------|
| texto | string (HTML) | Contenido completo, requiere strip HTML |
| precedentes | string (HTML) | Asuntos precedentes |
| materias | string | "Penal", "Civil", etc. (comma-sep) |
| tipoTesis | string | "Tesis Jurisprudenciales" / "Tesis Aisladas" |
| epoca | string | "Duodécima Época" (completa) |
| sala | int o string | En detalle viene como int (6=Pleno) |
| instancia | string | "Primera Sala", etc. |

## Clasificadores (Facets)

Con `bFacet: true` la búsqueda retorna 11 clasificadores:
- `epoca`: 10 (Cuarta a Duodécima)
- `mes`: 12
- `instancia`: 6
- `circuito`: 72
- `organoJuris`: 617
- `materias`: 11 (Administrativa, Civil, Penal, Laboral, Constitucional, etc.)
- `asuntos`: 229
- Y otros

## Paginación

- Query params: `?page=0&size=20` (0-indexed)
- Default size: 20, max recomendado: 20
- Total disponible en `response.total`

## Volumen

- **Total tesis**: 311,177
- **Penal**: ~63,000
- **Civil**: ~64,700
- **Constitucional**: ~30,000 (estimado)
- **Laboral**: ~27,000 (estimado)
- **Administrativa**: ~68,400

## Implementación

Scraper implementado en `scraper/src/scrapers/sjf_scraper.py`:
- CLI: `jm-scrape sjf [--materia Penal] [--max-tesis 100] [--dry-run]`
- Pipeline: search → detail → strip HTML → diff → embed → upsert
- Rate limit: 1 req/sec (configurable via SCRAPER_REQUEST_DELAY)
