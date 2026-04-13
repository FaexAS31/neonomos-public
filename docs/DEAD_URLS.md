# Dead URLs — Scrape Results (2026-03-20)

17 documents failed across both jurisdiction scrapes (BC + Federal).
Most are tier 3 with broken government URLs.

---

## BC Jurisdiction — 8 failures / 173 total (95.4% success)

## Reglamentos (7) — bajacalifornia.gob.mx

These reglamentos point to `bajacalifornia.gob.mx/oficialia/Normatividad/Reglamentos` which appears to have been reorganized. The PDFs are no longer at the expected paths.

| code_id | Name | Original URL |
|---------|------|-------------|
| `reglamento_adquisiciones_arrendamientos_bc` | Reglamento de la Ley de Adquisiciones, Arrendamientos y Servicios para el Estado de BC | `https://www.bajacalifornia.gob.mx/Documentos/oficialia/doctos/reglamentos/...` |
| `reglamento_transparencia_acceso_bc` | Reglamento de la Ley de Transparencia y Acceso a la Informacion Publica para el Estado de BC | `https://wsextbc.ebajacalifornia.gob.mx/CdnBc/api/Imagenes/ObtenerImagenDeSistema/...` |
| `reglamento_fraccionamientos_bc` | Reglamento de Fraccionamientos del Estado de BC | `http://www.ordenjuridico.gob.mx/Documentos/Estatal/Baja%20California/wo120222.pdf` |
| `reglamento_enajenacion_bienes_bc` | Reglamento para la Enajenacion de Bienes Inmuebles del Dominio Privado del Estado de BC | `http://dceg.bajacalifornia.gob.mx/uct/transparenciabc/portal/biblioteca/023_regl...` |
| `reglamento_escalafon_trabajadores_bc` | Reglamento de Escalafon de los Trabajadores de Base del Poder Ejecutivo del Gobierno del Estado de BC | `https://www.bajacalifornia.gob.mx/oficialia/Normatividad/Reglamentos` (index page, no direct PDF) |
| `reglamento_tribunal_arbitraje_bc` | Reglamento Interior del Tribunal de Arbitraje del Estado de BC | `https://www.bajacalifornia.gob.mx/oficialia/Normatividad/Reglamentos` (index page, no direct PDF) |
| `reglamento_interno_stps_bc` | Reglamento Interno de la Secretaria del Trabajo y Prevision Social del Estado de BC | `https://www.bajacalifornia.gob.mx/Documentos/oficialia/doctos/reglamentos/...` |

## Presupuesto (1) — congresobc.gob.mx

| code_id | Name | Original URL |
|---------|------|-------------|
| `presupuesto_egresos_ejercicio_fiscal_2026_bc` | Presupuesto de Egresos del Estado de BC para el Ejercicio Fiscal 2026 | `https://www.congresobc.gob.mx/Documentos/ProcesoParlamentario/Leyes/TOMO_II/20251223_PRESUPUESTOESTADO2026.PDF` |

## Resolution options

1. **Manual search**: Visit the TOC pages and find updated PDF links
2. **Disable**: Set `is_active: false` in the YAML config to skip on future scrapes
3. **Alternative source**: Try `ordenjuridico.gob.mx` or `legislacion.scjn.gob.mx` for alternative copies
4. **Presupuesto**: This may be a very new document (Dec 2025) — verify the URL directly, it may just need time to be uploaded

## Scrape summary (BC)

- **165/173 success** (95.4%)
- **~20,322 articles** with embeddings
- Tier 1: 100%, Tier 2: 99.4%, Tier 3: 22.2%
- Total time: ~7 minutes

---

## Federal Jurisdiction — 9 failures / 486 total (98.1% success)

### NOT_FOUND (6)

| code_id | Name | Dead URL |
|---------|------|----------|
| `nom_012_sct_2_2017` | NOM-012-SCT-2-2017 (Peso y dimensiones vehiculos) | `https://www.sct.gob.mx/fileadmin/DireccionesGrales/DGST/Normas_Oficiales_Mexican...` |
| `reg_lfgfaga_fe_16may55_federal` | Reglamento LFGFAGA (fe 16 mayo 1955) | `https://www.diputados.gob.mx/LeyesBiblio/regley/Reg_LFGFAGA_fe_16may55.pdf` |
| `convencion_viena_relaciones_consulares_federal` | Convencion de Viena sobre Relaciones Consulares | `https://legal.un.org/avl/pdf/ha/vccr/vccr_s.pdf` |
| `convencion_interamericana_asistencia_mutua_penal_federal` | Convencion Interamericana sobre Asistencia Mutua en Materia Penal | `https://www.oas.org/juridico/spanish/tratados/a-55.html` |
| `215_federal` | Ley federal (id 215) | `https://www.diputados.gob.mx/LeyesBiblio/pdf/215.pdf` |
| `88_200521_federal` | Ley federal (id 88, reforma 200521) | `https://www.diputados.gob.mx/LeyesBiblio/pdf/88_200521.pdf` |

### UNKNOWN (3) — PDF downloaded but parsing failed

| code_id | Name | URL |
|---------|------|-----|
| `nom_051_scfi_ssa1_2010` | NOM-051 Etiquetado de alimentos y bebidas | `https://www.dof.gob.mx/2020/SEECO/NOM_051.pdf` |
| `nom_003_conagua_1996` | NOM-003-CONAGUA-1996 | `https://www.conagua.gob.mx/conagua07/contenido/documentos/NOM-003-CONAGUA-1996.pdf` |
| `tmec_federal` | T-MEC (Tratado Mexico-EUA-Canada) | `https://dof.gob.mx/2020/SRE/T_MEC_290620.pdf` |

### Notes on federal failures

- **215_federal** and **88_200521_federal**: These are likely old/superseded versions. Check `diputados.gob.mx/LeyesBiblio/` for current filenames.
- **Convenciones internacionales**: UN and OAS URLs change frequently. These are HTML pages, not PDFs — may need a dedicated HTML scraper.
- **NOMs**: DOF and agency PDFs may be scanned/image-only. Retry after installing Tesseract on server (`sudo apt install tesseract-ocr tesseract-ocr-spa`).
- **T-MEC**: Very large PDF (700+ pages). May need special handling or chunked extraction.

## Scrape summary (Federal)

- **474/486 success** (98.1%) + 3 partial
- **71,707 articles** with embeddings
- Tier 1: 100%, Tier 2: 99.3%, Tier 3: 95.9%
- Total time: ~26 minutes

---

## Combined totals (BC + Federal)

| Metric | Value |
|--------|-------|
| **Total articles** | **~92,029** |
| **Total laws scraped** | **639 / 659** (97.0%) |
| **Total failures** | 17 (8 BC + 9 Federal) |
| **Tier 1 coverage** | 100% |
| **Tier 2 coverage** | 99.3% |
