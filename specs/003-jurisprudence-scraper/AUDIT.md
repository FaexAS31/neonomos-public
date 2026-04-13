# AUDIT 003 — Jurisprudence Scraper

## Estado actual

### Datos de jurisprudencia en el sistema: CERO

No hay tablas, modelos, scrapers, configs ni UI para jurisprudencia o casos CIDH.

El roadmap existente (memory/roadmap.md) lo declara explicitamente:
> "Jurisprudencias requiere proyecto completo propio (schema + fuente + scraper + parser + embeddings)"

### Scraper existente — patrones a reusar

| Componente | Ubicacion | Reusar? |
|------------|-----------|---------|
| `BaseScraper` (ABC) | `scraper/src/scrapers/base.py` | Inspirarse, no heredar directamente (modelo de datos diferente) |
| `HttpClient` | `scraper/src/utils/http.py` | SI — httpx async + retry + rate limit |
| `ScraperSettings` | `scraper/src/config/settings.py` | SI — mismos env vars |
| `ScrapePipeline` | `scraper/src/pipeline/orchestrator.py` | NO — pipeline nuevo para jurisprudencia |
| `ArticleLoader` | `scraper/src/pipeline/loader.py` | NO — loader nuevo (tablas diferentes) |
| `DiffEngine` | `scraper/src/pipeline/diff.py` | PARCIAL — misma logica de hash diff, adaptar |
| `ArticleTransformer` | `scraper/src/pipeline/transformer.py` | NO — parser nuevo para formato SJF |
| `PdfExtractor` | `scraper/src/parsers/pdf_extractor.py` | POSIBLE — si CIDH publica PDFs |
| CLI (click) | `scraper/src/cli.py` | EXTENDER — agregar grupo `juris` y `cidh` |
| Embedding generation | `scraper/src/pipeline/orchestrator.py` L120-140 | EXTRAER — reusar logica de embedding batch |
| Cross-references (regex) | `scraper/src/pipeline/orchestrator.py` L150+ | ADAPTAR — regex para detectar menciones |
| Logging (structlog) | Todo el scraper | SI |
| YAML config | `scraper/src/config/codes.py` | ADAPTAR — config diferente para jurisprudencia |

### Scraper registry actual

```python
# orchestrator.py L40-44
self.scraper_registry = {
    "leyes_mx": LeyesMxScraper(settings),
    "congreso_bc": CongresoBcScraper(settings),
    "diputados": DiputadosScraper(settings),
}
```

La jurisprudencia NO se registra aqui. Tiene su propio pipeline.

### Modelo de datos actual vs jurisprudencia

| Concepto | Articles (existente) | Jurisprudence (nuevo) |
|----------|---------------------|----------------------|
| ID unico | `code_id + article_num` | `registro_digital` |
| Jerarquia | book > title > chapter | epoca > instancia > materia |
| Contenido | article content | rubro + texto |
| Relaciones | article → article | article ↔ tesis |
| Versionado | article_versions | NO (tesis no cambian una vez publicadas) |
| Embedding | SI (1536-dim) | SI (1536-dim) |
| Hash diff | content_hash | content_hash |

Diferencia clave: Las tesis de jurisprudencia NO se versionan. Una vez publicadas, no cambian. Se pueden agregar nuevas pero las existentes son inmutables. Esto simplifica el diff: solo ADDED o ya existe.

### Fuentes a scrape

#### Semanario Judicial de la Federacion (SJF)

- **URL**: sjf2.scjn.gob.mx
- **Acceso**: Publico, sin autenticacion
- **Formato**: Interfaz web con busqueda. Hay que investigar si tiene API REST o si requiere parsing HTML
- **Contenido clave por tesis**:
  - Registro digital (ID numerico)
  - Tipo: Jurisprudencia o Tesis aislada
  - Epoca (11a actualmente)
  - Instancia (Pleno, Primera Sala, Segunda Sala, TCC)
  - Materia(s) (Penal, Civil, Administrativa, Laboral, Constitucional, Comun)
  - Numero de tesis (e.g., "1a./J. 34/2020")
  - Rubro (encabezado/titulo)
  - Texto completo
  - Precedentes
- **Estrategia**: Buscar por materia + epoca, paginar resultados, extraer detalle

#### Corte IDH (CIDH)

- **URL**: corteidh.or.cr
- **Acceso**: Publico
- **Formato**: HTML con PDFs de sentencias completas
- **Contenido clave por caso**:
  - Nombre del caso
  - Pais demandado
  - Fecha de decision
  - Tipo (sentencia, opinion consultiva, medidas provisionales)
  - Texto completo (puede ser 100+ paginas)
- **Estrategia**: Indice por pais → detalle de caso → extraer texto
- **Reto**: Textos muy largos. Necesitan chunking o summarization para embeddings

### Investigacion requerida antes de implementar

1. **SJF API**: Inspeccionar requests de red en sjf2.scjn.gob.mx para encontrar endpoints REST/GraphQL. Si no hay API, usar parsing HTML.
2. **CIDH estructura**: Mapear estructura de corteidh.or.cr para entender paginacion e indice.
3. **Volumen real**: Hacer query exploratoria en SJF para contar tesis por materia/epoca.
4. **Rate limits**: Probar velocidad aceptable sin ser bloqueado.

### Impacto en el frontend

| Componente | Impacto |
|------------|---------|
| `/api/buscar` | Extender — buscar en 3 tablas |
| `search.ts` | Extender — funciones `jurisprudenceSearch()` y `cidhSearch()` |
| `types/index.ts` | Agregar tipos `JurisprudenceResult`, `CidhResult`, `UnifiedSearchResults` |
| `search-results.tsx` / `grouped-results.tsx` (spec 001) | Llenar secciones Jurisprudencia y CIDH con datos reales |
| `guided-knowledge-path.tsx` (spec 002) | Llenar `caseInterpretations` con datos reales |
| `article-viewer.tsx` | Agregar seccion de jurisprudencia vinculada |
| `/api/articulos/[id]` | Retornar jurisprudencia vinculada |
| Prisma schema | Agregar 4 modelos nuevos |

### Riesgos

1. **Bloqueo por scraping**: SJF puede bloquear IPs. Mitigacion: delay alto (2-3 seg), User-Agent respetuoso, no paralelizar
2. **Cambio de estructura**: Si SJF cambia su interfaz, el scraper se rompe. Mitigacion: tests de integracion, monitoreo
3. **Volumen subestimado**: Puede haber mas tesis de las estimadas. Mitigacion: limitar por materia/epoca inicialmente
4. **Textos CIDH muy largos**: Embedding de texto completo no funciona para 100+ paginas. Mitigacion: summarize o chunk
5. **Calidad de vinculacion**: Cross-referencing automatico puede tener falsos positivos. Mitigacion: umbral alto (0.7+), revision manual de primeros resultados
