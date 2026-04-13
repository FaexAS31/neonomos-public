# CIDH — Estructura para Scraping (Fase 0)

## Resumen

La Corte Interamericana de Derechos Humanos tiene **dos fuentes**:

1. **corteidh.or.cr** — Sitio oficial con fichas tecnicas y PDFs (scrapeable)
2. **jurisprudencia.corteidh.or.cr** — Base de datos powered by vLex (paywall, NO usable)

La fuente viable es **corteidh.or.cr** directamente.

## Estructura del sitio

### Paginas principales

| Pagina | URL | Contenido |
|--------|-----|-----------|
| Sentencias | `casos_sentencias.cfm?lang=es` | Lista de sentencias (JS-rendered) |
| Supervision por pais | `casos_en_supervision_por_pais.cfm?lang=es` | **HTML tables por pais** |
| Ficha tecnica | `ver_ficha_tecnica.cfm?nId_Ficha={ID}&lang=es` | Detalle de cada caso |

### Mejor punto de entrada: `casos_en_supervision_por_pais.cfm`

Esta pagina tiene **HTML tables server-rendered** (no SPA). Estructura:

```
<table>
  <tr>
    <td>No.</td>
    <td><a href="ver_ficha_tecnica.cfm?nId_Ficha=XXX">Case Name vs. Country</a></td>
    <td>Sentence date</td>
    <td>Resolution links (PDFs)</td>
    <td>Reparation status + download links</td>
  </tr>
</table>
```

Organizado por pais con secciones colapsables (JavaScript toggle `[+]`/`[-]`).

### Ficha tecnica (detalle de caso)

URL: `ver_ficha_tecnica.cfm?nId_Ficha={ID}&lang=es`

Campos disponibles:
- **case_name**: `<h2>` heading (ej: "Raxcaco Reyes Vs. Guatemala")
- **country**: Texto despues de "Estado Demandado:"
- **victim**: Texto despues de "Victimas(s):"
- **petition_number**: Numero de peticion ante CIDH
- **case_type**: Segun navegacion ("CASOS CONTENCIOSOS")
- **summary**: Metadata/sumilla del caso
- **full_text_link**: PDF en `/tablas/fichas/{case_name_slug}.pdf`

### PDFs de sentencias

Patron de URL:
- Fichas: `/tablas/fichas/{name}.pdf`
- Supervisiones: `/docs/supervisiones/{case}_{date}.pdf`
- Reparaciones: `/docs/supervisiones/SCS/{country}/{case}/{case}[c|p].pdf`

## Estrategia de scraping

### Fase 1: Indice de casos

1. Fetch `casos_en_supervision_por_pais.cfm?lang=es`
2. Parse HTML tables por pais
3. Extraer para cada caso:
   - `ficha_id` (de href `nId_Ficha=XXX`)
   - `case_name` (texto del link)
   - `sentence_date` (columna de fecha)
   - `country` (seccion del pais)

### Fase 2: Detalle de cada caso

1. Fetch `ver_ficha_tecnica.cfm?nId_Ficha={ID}&lang=es` para cada caso
2. Parse HTML con BeautifulSoup:
   - case_name: `<h2>` o `<h3>`
   - country: texto despues de "Estado Demandado:"
   - summary: seccion de hechos/resumen
   - pdf_url: link al PDF de sentencia

### Fase 3: Texto completo (opcional)

1. Descargar PDF de sentencia
2. Extraer texto con PyMuPDF (ya lo tenemos en el pipeline)
3. Guardar full_text en DB
4. Generar embedding sobre summary (no full_text — demasiado largo)

## Estimaciones

| Pais | Casos estimados |
|------|----------------|
| Mexico | ~15-20 sentencias |
| Otros paises (emblemáticos) | ~50-100 seleccionados |
| Total | ~70-120 casos |

## Complejidad

**BAJA** — HTML server-rendered, estructura tabular clara, PDFs directos.
No requiere Playwright ni autenticacion.

## Prioridad

**MEDIA** — Se puede implementar en paralelo con la investigacion de SJF.
El scraper CIDH es independiente y sencillo. Se puede empezar ya.
