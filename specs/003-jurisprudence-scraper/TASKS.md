# TASKS 003 — Jurisprudence Scraper

## Fase 0 — Investigacion (PARCIALMENTE COMPLETADA)

- [~] **T0.1** Inspeccionar sjf2.scjn.gob.mx: identificar endpoints de busqueda
  - **Hallazgo**: SPA Angular con API en `/api/tesis/buscar` y `/api/tesis` — retorna 401 Unauthorized
  - **Bloqueante**: Auth token requerido. Necesita inspeccion manual con DevTools para capturar headers de auth
  - **Alternativa**: bj.scjn.gob.mx tambien es SPA Angular, mismo problema
  - **No hay open data**: SCJN no publica datasets de tesis (URLs probadas retornan 404)
  - Documentado en `research/sjf-api.md`
  - **Proximo paso**: Abrir sjf2 en Chrome DevTools → Network tab → capturar request real

- [x] **T0.2** Inspeccionar corteidh.or.cr: mapear estructura de navegacion
  - **Hallazgo**: Dos fuentes — corteidh.or.cr (HTML scrapeable) y jurisprudencia.corteidh.or.cr (vLex paywall, NO usable)
  - `casos_en_supervision_por_pais.cfm` tiene **HTML tables server-rendered** por pais
  - `ver_ficha_tecnica.cfm?nId_Ficha={ID}` tiene detalle con case_name, country, summary, PDF link
  - PDFs en `/tablas/fichas/{name}.pdf` y `/docs/supervisiones/`
  - ~15-20 sentencias Mexico, ~70-120 total
  - Documentado en `research/cidh-structure.md`
  - **Complejidad BAJA** — BeautifulSoup directo, sin auth

- [ ] **T0.3** Query exploratoria en SJF: contar tesis por materia para 11a Epoca
  - Bloqueado por T0.1 (necesita auth resuelto)

- [ ] **T0.4** Test de rate limiting SJF
  - Bloqueado por T0.1

## Fase 1 — Schema y modelos

- [x] **T1.1** Crear migracion SQL: tablas `jurisprudence`, `cidh_cases`, `article_jurisprudence`, `article_cidh` con indices
- [x] **T1.2** Actualizar `prisma/schema.prisma`: agregar 4 modelos nuevos + relaciones en Article
- [ ] **T1.3** `npx prisma generate` (requiere DB conectada)
- [x] **T1.4** Crear `scraper/src/models/jurisprudence.py`: dataclasses `RawTesis`, `ParsedTesis`, `RawCidhCase`, `ParsedCidhCase`

## Fase 2 — Scraper SJF (jurisprudencia SCJN)

- [ ] **T2.1** Crear `scraper/src/scrapers/sjf_scraper.py`
  - Clase `SjfScraper` con metodos:
    - `scrape_by_materia(materia, epoca, tipo)` → AsyncGenerator[RawTesis]
    - `scrape_detail(registro_digital)` → RawTesis
  - Usa HttpClient existente
  - Rate limiting configurable
  - Dependencias: T0.1 (saber como funciona la API)

- [ ] **T2.2** Crear `scraper/src/parsers/sjf_parser.py`
  - Parsear respuestas del SJF (HTML o JSON segun lo que descubra T0.1)
  - Extraer: registro_digital, tipo, epoca, instancia, materia[], tesis_num, rubro, texto, precedentes
  - Normalizar campos (trim, lowercase materias, etc.)

- [ ] **T2.3** Crear `scraper/src/config/juris_config.yaml`
  ```yaml
  sjf:
    base_url: "..."  # de T0.1
    request_delay: 2.0
    epocas: ["11a"]
    materias:
      - id: "penal"
        label: "Penal"
        priority: 1
      - id: "civil"
        label: "Civil"
        priority: 2
      - id: "constitucional"
        label: "Constitucional"
        priority: 3
    tipos: ["jurisprudencia", "tesis_aislada"]
  cidh:
    base_url: "https://www.corteidh.or.cr"
    request_delay: 3.0
    priority_countries: ["Mexico"]
  ```

- [x] **T2.4** Crear `scraper/src/pipeline/juris_loader.py`
  - Clase `JurisprudenceLoader`:
    - `get_existing_hashes()` → dict[registro_digital, content_hash]
    - `upsert_tesis(tesis_list)` → stats
    - `upsert_cidh_cases(cases)` → stats
  - Usa psycopg3 async (patron identico a ArticleLoader)
  - ON CONFLICT (registro_digital) DO UPDATE para tesis
  - ON CONFLICT (case_name) DO UPDATE para CIDH (o usar id propio)

- [x] **T2.5** Crear `scraper/src/pipeline/juris_pipeline.py`
  - Clase `JurisprudencePipeline`:
    - `run_cidh(countries, dry_run)` → CidhUpsertStats
  - Flow CIDH: scrape → diff → embed (summarized) → upsert
  - Pendiente: `run_sjf()` y `link_articles()` (bloqueado por T0.1)
  - Dependencias: T2.4, T3.1

- [ ] **T2.6** Test: scrape 10 tesis de materia Penal, validar datos
- [ ] **T2.7** Test: ejecutar diff con tesis ya existentes, verificar UNCHANGED
- [ ] **T2.8** Test: embeddings se generan correctamente para tesis

## Fase 3 — Scraper CIDH

- [x] **T3.1** Crear `scraper/src/scrapers/cidh_scraper.py`
  - Clase `CidhScraper`:
    - `scrape_case_index(countries)` → list[RawCidhCase]
    - `scrape_case_detail(raw)` → ParsedCidhCase
    - `scrape_cases(countries)` → AsyncIterator[ParsedCidhCase]
  - Parser integrado: extrae case_name, country, date, summary, full_text, case_type
  - Spanish date parsing, PDF URL extraction, BeautifulSoup HTML parsing

- [x] **T3.2** Parser integrado en cidh_scraper.py
  - Extraer: case_name, case_number, country, date, case_type, summary, full_text
  - full_text capped a 10K chars, embedding sobre summary

- [ ] **T3.3** Test: scrape 5 casos Mexico, validar datos (requiere red)
- [ ] **T3.4** Test: embeddings se generan sobre summary (no full_text completo)

## Fase 4 — CLI

- [ ] **T4.1** Extender `scraper/src/cli.py` con grupo `juris`
  ```bash
  jm-scrape juris run --materia penal [--epoca 11a] [--dry-run]
  jm-scrape juris stats
  jm-scrape juris link [--batch-size 50] [--threshold 0.7]
  ```
  - Dependencias: T2.5

- [x] **T4.2** Agregar comando `cidh` en CLI
  ```bash
  jm-scrape cidh [--country México] [--dry-run]
  ```
  - Dependencias: T3.1

## Fase 5 — Vinculacion articulo-jurisprudencia

- [ ] **T5.1** Implementar vinculacion por regex en `juris_pipeline.link_articles()`
  - Buscar en texto de cada tesis: `articulo N del Codigo/Ley X`
  - Match contra tabla articles (code_id + article_num)
  - discovery_method = 'regex'

- [ ] **T5.2** Implementar vinculacion semantica
  - Para cada tesis, buscar los 5 articulos mas cercanos (cosine > 0.7)
  - discovery_method = 'semantic'
  - Batch: 50 tesis por ejecucion

- [ ] **T5.3** Test: ejecutar vinculacion con 100 tesis, revisar calidad de matches
- [ ] **T5.4** Ajustar threshold si hay demasiados falsos positivos

## Fase 6 — Integracion frontend

- [ ] **T6.1** Agregar tipos en `src/types/index.ts`: `JurisprudenceResult`, `CidhResult`, `UnifiedSearchResults`
- [ ] **T6.2** Crear `src/lib/juris-search.ts`: funciones `jurisprudenceSearch()` y `cidhSearch()`
- [ ] **T6.3** Modificar `/api/buscar` para retornar `UnifiedSearchResults`
- [ ] **T6.4** Actualizar `grouped-results.tsx` (spec 001) para renderizar resultados de jurisprudencia y CIDH
- [ ] **T6.5** Modificar `/api/articulos/[id]` para incluir jurisprudencia vinculada en response
- [ ] **T6.6** Actualizar `guided-knowledge-path.tsx` (spec 002) para mostrar interpretaciones reales
- [ ] **T6.7** Agregar seccion "Jurisprudencia vinculada" en `article-viewer.tsx`

## Ejecucion inicial (despues de todo lo anterior)

- [ ] **T7.1** Ejecutar: `jm-scrape juris run --materia penal --epoca 11a`
- [ ] **T7.2** Ejecutar: `jm-scrape juris run --materia civil --epoca 11a`
- [ ] **T7.3** Ejecutar: `jm-scrape juris run --materia constitucional --epoca 11a`
- [ ] **T7.4** Ejecutar: `jm-scrape cidh run --country mexico`
- [ ] **T7.5** Ejecutar: `jm-scrape juris link`
- [ ] **T7.6** Validar en UI: buscar termino → resultados agrupados con jurisprudencia real
- [ ] **T7.7** Validar en UI: abrir articulo → ver jurisprudencia vinculada

## Orden de dependencias

```
T0.1 + T0.2 + T0.3 + T0.4 (investigacion, en paralelo)
         ↓
T1.1 → T1.2 → T1.3 (schema)
         ↓
       T1.4 (modelos Python)
     ↓              ↓
T2.1 + T2.2 + T2.3  T3.1 + T3.2 (scrapers, en paralelo)
     ↓                    ↓
   T2.4 (loader)
     ↓
   T2.5 (pipeline)       T3.3 + T3.4 (tests CIDH)
     ↓
T2.6 + T2.7 + T2.8 (tests SJF)
     ↓
T4.1 + T4.2 (CLI)
     ↓
T5.1 + T5.2 → T5.3 → T5.4 (vinculacion)
     ↓
T6.1-T6.7 (frontend, secuencial)
     ↓
T7.1-T7.7 (ejecucion + validacion)
```

## Notas

- **Fase 0 es bloqueante**: Sin investigar la API del SJF y la estructura de CIDH, no se puede implementar nada
- **Fases 2 y 3 son paralelas**: SJF y CIDH son independientes
- **Fase 6 depende de specs 001 y 002**: Los componentes de UI ya deben existir con placeholders
- **El scraper de CIDH es el mas simple**: Menos volumen, menos complejidad
- **El scraper de SJF es el mas critico**: Mayor volumen, mayor valor para usuarios

## Estado de investigacion (Fase 0)

**CIDH scraper implementado** (T0.2, T1.1-T1.2, T1.4, T2.4-T2.5, T3.1-T3.2, T4.2). TSC sin errores, Python syntax OK.

**SJF bloqueado** — API en `/api/tesis/buscar` requiere auth token (401). Necesita DevTools manual.

Archivos creados:
- `prisma/migrations/09_jurisprudence/migration.sql` — 4 tablas nuevas con indices
- `scraper/src/models/jurisprudence.py` — RawTesis, ParsedTesis, RawCidhCase, ParsedCidhCase
- `scraper/src/scrapers/cidh_scraper.py` — CidhScraper con index + detail parsing
- `scraper/src/pipeline/juris_loader.py` — JurisprudenceLoader (upsert tesis + CIDH)
- `scraper/src/pipeline/juris_pipeline.py` — JurisprudencePipeline (run_cidh flow)

Archivos modificados:
- `prisma/schema.prisma` — 4 modelos nuevos (Jurisprudence, CidhCase, ArticleJurisprudence, ArticleCidh) + relaciones en Article
- `scraper/src/cli.py` — comando `cidh` para scraping CIDH

Archivos de investigacion:
- `research/sjf-api.md` — Endpoints, hallazgos, estrategia pendiente
- `research/cidh-structure.md` — Estructura HTML, URL patterns, estimaciones

Pendientes:
- **T0.1**: Inspeccion manual SJF con Chrome DevTools (bloqueante para SJF scraper)
- **T1.3**: prisma generate (requiere DB conectada)
- **T2.1-T2.3**: SJF scraper (bloqueado por T0.1)
- **T3.3-T3.4**: Test CIDH con red real
- **T4.1**: CLI para SJF (bloqueado por T2.1)
- **T5.x**: Vinculacion articulo-jurisprudencia
- **T6.x**: Frontend integration
- **T7.x**: Ejecucion inicial
