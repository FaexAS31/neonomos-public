# Neonomos — Project Overview

## Que es Neonomos

Espacio de trabajo legal para abogados litigantes de Baja California. Plataforma SaaS que permite consultar, buscar, anotar y organizar 481 leyes estatales y federales con historial de reformas.

**Vision**: "Tu escritorio sobre la ley" — utilidad de workspace, no plataforma tecnologica.

**Etapa**: Pre-launch MVP. 8 specs implementados (5 core + hardening + export + materias), pendiente testing manual y scrape completo de produccion. Audit score: **3.2/5.0** (ver `PROJECT_AUDIT.md`).

---

## Usuarios objetivo

Abogados litigantes en Baja California, Mexico. Toda la UI esta en espanol. El producto resuelve la necesidad de tener legislacion actualizada, organizada y anotable en un solo lugar.

---

## Modelo de negocio

| Concepto | Detalle |
|----------|---------|
| Precio | $300 MXN/mes (~$17 USD) |
| Trial | 14 dias gratis |
| Procesador de pagos | Stripe (3.6% + $3 MXN por cobro) |
| Break-even | **3 usuarios** |
| Margen bruto | >90% a partir de 100 usuarios |

### Costos de infraestructura

| Servicio | Costo fijo mensual |
|----------|-------------------|
| Vercel Pro | $20 USD |
| Hetzner CPX21 (PostgreSQL) | ~$8 USD |
| Upstash Redis | $0 (free tier) |
| OpenAI embeddings | ~$0 (con cache) |
| Dominio .mx | ~$1.50 USD |
| **Total** | **~$29.50 USD/mes** |

Detalle completo en [docs/COSTOS.md](./COSTOS.md).

---

## Fuentes de datos

| Fuente | Jurisdiccion | Leyes | Formato | Estado |
|--------|-------------|-------|---------|--------|
| congresobc.gob.mx | Baja California | 164 | PDF | Activo |
| diputados.gob.mx | Federal | 317 | PDF | Activo |
| CIDH (Corte IDH) | Internacional | — | HTML | Scraper listo, sin datos cargados |
| SJF (tesis judiciales) | Federal | — | API | **Bloqueado** (401 auth) |

**Total**: 481 leyes configuradas (164 estatales BC + 317 federales, incluyendo 7 codigos federales).

**Precision**: BC tiene CERO codigos estatales — las 164 entradas son leyes, organicas y la constitucion estatal. Los 7 codigos existentes son todos federales.

---

## Funcionalidades core

### 1. Consulta de legislacion
- Arbol jerarquico colapsable (Libro > Titulo > Capitulo > Articulo)
- Indicador de vigencia con fecha de reforma y decreto
- Badge de fuente oficial con enlace externo
- Navegacion prev/next entre articulos

### 2. Busqueda
- **Semantica**: OpenAI embeddings + pgvector (cosine distance, threshold 50%)
- **Rapida**: ILIKE via Command Palette (Cmd+K, top 8 resultados)
- **Exacta**: Lookup por referencia estructurada ("Art. 123 Codigo Penal")
- **Dual-path**: Deteccion automatica de referencia vs. concepto

### 3. Workspace de investigacion
- Tres columnas: historial de busqueda + resultados agrupados por ley + articulo seleccionado
- Pin/unpin de articulos, subsearch, historial persistente

### 4. Expedientes (casos de trabajo)
- Organizar articulos por caso con bookmarks
- Notas contextuales con highlights de colores por seleccion de texto
- Conexiones personales entre articulos

### 5. Historial de reformas
- Versiones de articulos con diff visual
- Tracking de decretos de reforma
- Vista dual de cambios recientes

### 6. Alertas de reforma
- Follow/unfollow de leyes y articulos individuales
- Notificaciones in-app (bell icon + pagina de notificaciones)
- Preferencias de frecuencia (inmediato/diario/semanal)
- Generacion automatica de alertas integrada en pipeline del scraper

### 7. Scraper de legislacion
- Pipeline de 7 pasos: PDF → extract → safety check → diff → embed → upsert → cross-refs → notificaciones
- Zero-article safety check (abort si 0 articulos — previene borrado silencioso)
- **Concurrency control**: PostgreSQL advisory lock per code_id prevents parallel scrapes
- **Embedding resilience**: 3x retry with exponential backoff; articles upserted without embeddings on failure; `jm-scrape reembed` backfills later
- **Notification DLQ**: Failed reform notifications saved to `notification_failures` table; retry consumer with exponential backoff (5 attempts) at `POST /api/notifications/retry`
- **CIDH scraper**: Semantic column detection (content-based, not positional) — resilient to DOM changes
- Cross-refs intra-ley e inter-ley (con alias de codigos, range expansion up to 200 articles)
- Auto-discovery de leyes desde indices oficiales
- Deteccion de cambios por SHA-256
- Per-domain HTTP throttling (previene bloqueo de IP por gobierno)
- CI/CD: SSH tunnel verification, per-jurisdiction retry (3x backoff), post-scrape SQL validation
- Acronyms configurable via `scraper/src/config/acronyms.yaml` (60+ entries)
- 178 unit tests + 8 integration tests (PostgreSQL + pgvector via Docker Compose)

### 8. Exportacion PDF
- One-click export de expedientes con articulos, notas y conexiones
- PDFKit con layout profesional y numeros de pagina

### 9. Materias juridicas
- Clasificacion automatica de leyes por materia (penal, civil, fiscal, etc.)
- Filter chips en dashboard para filtrar por area de practica

### 10. Monitoring
- Sentry (`@sentry/nextjs`) para error tracking y performance en produccion
- Health check endpoint (`/api/health`)

---

## Decisiones estrategicas

### Enfoque
- **Profundidad sobre amplitud**: BC primero, a fondo, antes de expandir
- **Datos antes que features**: No construir UI sobre tablas vacias
- **Moat temporal**: El valor se acumula con historial de versiones y mapeo decreto-articulo

### Eliminado de la vision
- Expansion multi-estado (inmediata)
- API publica / marketplace
- NLP avanzado / motor de impacto normativo
- Visualizacion de grafo (codigo eliminado, deps `d3-force` pendientes de limpieza)

### Aplazado
- Pineo multi-ley (fase premium, despues de 3+ meses de datos)
- Buscador contextual (post 10 usuarios activos)
- Email de alertas (Resend, post-launch)

---

## Desarrollo spec-driven

Cada feature tiene especificacion formal en `specs/`:

| Spec | Nombre | Estado |
|------|--------|--------|
| 001 | Research Workspace | Core completo, testing pendiente |
| 002 | Article View Redesign | Core completo, pipeline de summaries pendiente |
| 003 | Jurisprudence Scraper | CIDH + SJF implementado, SJF bloqueado (API 401) |
| 004 | Reform Alerts | Core + integracion completo, email pendiente |
| 005 | Exact Article Lookup | Core + UI completo |
| 006 | Production Hardening | **Completo** — 22 fixes, CI/CD, env validation, error boundaries, 51 vitest tests |
| 007 | Export Research (PDF) | **Completo** — PDF export de expedientes, 8 tests |
| 008 | Practice Areas | **Completo** — Filtrado por materia juridica, 22 tests |

Cada spec contiene: `SPEC.md` (requisitos), `AUDIT.md` (analisis), `TASKS.md` (checklist).

---

## Links de documentacion

| Documento | Contenido |
|-----------|-----------|
| [docs/TECH_STACK.md](./TECH_STACK.md) | Stack tecnologico completo |
| [docs/DATABASE_SCHEMA.md](./DATABASE_SCHEMA.md) | 24 modelos, 12 migraciones, ER diagram |
| [docs/API_SPEC.md](./API_SPEC.md) | 34 endpoints documentados |
| [docs/ARCHITECTURE.md](./ARCHITECTURE.md) | Arquitectura del sistema |
| [docs/ROADMAP.md](./ROADMAP.md) | Prioridades y plan de desarrollo |
| [docs/KNOWN_LIMITATIONS.md](./KNOWN_LIMITATIONS.md) | Deuda tecnica y limitaciones |
| [docs/COSTOS.md](./COSTOS.md) | Estimacion de costos y revenue |
| [docs/SETUP.md](./SETUP.md) | Guia de instalacion y deploy |
