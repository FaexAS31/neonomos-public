# Neonomos — Tech Stack

Inventario completo de tecnologias, dependencias y herramientas del proyecto.

---

## Frontend

| Tecnologia | Version | Uso |
|-----------|---------|-----|
| Next.js | 16.1.6 | Framework full-stack (App Router, API Routes, middleware) |
| React | 19.2.3 | UI library (server + client components) |
| TypeScript | ^5 | Type safety |
| Tailwind CSS | ^4 | Utility-first styling (v4 con @tailwindcss/postcss) |
| tw-animate-css | ^1.4.0 | Animaciones CSS para Tailwind |
| shadcn/ui | ^3.8.5 (CLI) | Component primitives (13 componentes: badge, breadcrumb, button, card, collapsible, command, dialog, input, scroll-area, separator, sheet, textarea, tooltip) |
| radix-ui | ^1.4.3 | Headless UI primitives (base de shadcn) |
| cmdk | ^1.1.1 | Command palette (Cmd+K) |
| lucide-react | ^0.575.0 | Iconos |
| class-variance-authority | ^0.7.1 | Variantes de componentes |
| clsx | ^2.1.1 | Classname utility |
| tailwind-merge | ^3.5.0 | Merge de clases Tailwind |

## Backend

| Tecnologia | Version | Uso |
|-----------|---------|-----|
| Prisma | ^7.4.2 | ORM (requiere driver adapter `@prisma/adapter-pg`) |
| @prisma/adapter-pg | ^7.4.2 | PostgreSQL adapter para Prisma 7 |
| pg | ^8.19.0 | PostgreSQL client (usado por adapter) |
| PostgreSQL 16 + pgvector 0.8.2 | — | Base de datos + busqueda vectorial (Hetzner CPX21, self-hosted) |
| NextAuth | ^4.24.13 | Autenticacion (CredentialsProvider, JWT, trial 14 dias) |
| Stripe | ^20.4.0 | Pagos y suscripciones ($300 MXN/mes) |
| @upstash/ratelimit | ^2.0.8 | Rate limiting distribuido (sliding window) |
| @upstash/redis | ^1.36.3 | Redis client para rate limiting |
| OpenAI | ^6.25.0 | Embeddings (text-embedding-3-small, 1536-dim) |
| zod | ^4.3.6 | Validacion de schemas en API routes |
| bcryptjs | ^3.0.3 | Hash de passwords (12 rounds) |
| server-only | ^0.0.1 | Garantiza que modulos solo se usen en server |
| @sentry/nextjs | ^9 | Error tracking y performance monitoring |

## Scraper (Python)

| Tecnologia | Version | Uso |
|-----------|---------|-----|
| Python | >=3.12 | Runtime |
| httpx | >=0.27 | HTTP client async |
| BeautifulSoup4 | >=4.12 | HTML parsing (CIDH scraper) |
| lxml | >=5.0 | XML/HTML parser (backend para BS4) |
| PyMuPDF | >=1.24 | Extraccion de texto de PDFs |
| psycopg | >=3.2 | PostgreSQL async client (psycopg3 con binary) |
| OpenAI | >=1.40 | Generacion de embeddings en batch |
| Pydantic | >=2.7 | Modelos de datos |
| pydantic-settings | >=2.3 | Settings desde .env |
| structlog | >=24.1 | Logging estructurado |
| tenacity | >=8.3 | Retry logic (HTTP requests) |
| click | >=8.1 | CLI framework (`jm-scrape`) |
| PyYAML | >=6.0 | Carga de configs YAML |
| python-dotenv | >=1.0 | Variables de entorno |

### Dev dependencies (Python)

| Tecnologia | Version | Uso |
|-----------|---------|-----|
| pytest | >=8.2 | Testing |
| pytest-asyncio | >=0.23 | Tests async |
| respx | >=0.21 | Mock HTTP requests |
| ruff | >=0.5 | Linter + formatter |
| playwright | >=1.44 | (Opcional) Scraping de sitios con JS |

## Infraestructura

| Servicio | Proposito | Plan |
|----------|-----------|------|
| Vercel | Hosting Next.js (frontend + API) | Pro ($20 USD/mes) |
| Hetzner CPX21 | PostgreSQL 16 + pgvector + PgBouncer (self-hosted) | ~$8-10 USD/mes |
| Upstash | Redis para rate limiting | Free (hasta 500K cmds/mes) |
| Stripe | Procesamiento de pagos | 3.6% + $3 MXN por cobro |
| OpenAI | Embeddings API | Pay-per-use (~$0/mes con cache) |

## Dev Tools

| Herramienta | Version | Uso |
|-------------|---------|-----|
| TypeScript | ^5 | Compilador |
| ESLint | ^9 | Linter (con eslint-config-next 16.1.6) |
| tsx | ^4.21.0 | Ejecutar TypeScript directamente (scripts) |
| Prisma CLI | ^7.4.2 | Migraciones, generacion de client, studio |
| PostCSS | (via @tailwindcss/postcss ^4) | Procesador CSS |

## Configuracion

| Archivo | Proposito |
|---------|-----------|
| `tsconfig.json` | TypeScript: ES2017 target, bundler resolution, paths `@/*` |
| `next.config.ts` | Security headers (CSP, HSTS, X-Frame-Options), no source maps en prod |
| `eslint.config.mjs` | ESLint 9 flat config |
| `postcss.config.mjs` | Tailwind v4 via PostCSS |
| `components.json` | Configuracion de shadcn/ui |
| `prisma/schema.prisma` | Schema de BD (24 modelos) |
| `prisma/prisma.config.ts` | Configuracion del adapter de Prisma |
| `scraper/pyproject.toml` | Python project config (deps, scripts, ruff, pytest) |
| `sentry.client.config.ts` | Sentry client-side init (production only, 10% trace sample) |
| `sentry.server.config.ts` | Sentry server-side init |
| `sentry.edge.config.ts` | Sentry edge runtime init |
| `.github/workflows/ci.yml` | CI pipeline (lint + build + test, scraper tests) |

---

## Dependencias muertas (dead deps)

Las siguientes dependencias estan en `package.json` pero el codigo que las usaba fue eliminado (graph visualization):

| Paquete | Version | Linea en package.json | Estado |
|---------|---------|----------------------|--------|
| `d3-force` | ^3.0.0 | dependencies | **MUERTA** — codigo de grafo eliminado |
| `@types/d3-force` | ^3.0.10 | dependencies | **MUERTA** — tipos del codigo eliminado |
| `@testing-library/jest-dom` | — | devDependencies | **MUERTA** — nunca importado; vitest `setupFiles: []` esta vacio |

**Accion recomendada**: `npm uninstall d3-force @types/d3-force @testing-library/jest-dom`

---

## Riesgos de versionado

| Paquete | Config actual | Riesgo | Recomendacion |
|---------|--------------|--------|---------------|
| `typescript` | `^5` | Permite v6.x breaking changes | Fijar a `~5` |
| `eslint` | `^9` | Permite v10.x breaking changes | Fijar a `~9` |

---

## Notas tecnicas

- **Prisma 7** requiere driver adapter — no acepta connection string directo. Se usa `@prisma/adapter-pg` con singleton en `src/lib/db.ts`.
- **Prisma generated client** se genera en `src/generated/prisma/client` (no en `node_modules`).
- **Next.js 16** dynamic route params son Promises — se debe usar `await params`.
- **React 19** ESLint estricto: patron `useReducer` + `dispatch` para efectos complejos.
- **OpenAI y Stripe** se inicializan lazily para evitar errores en build time.
- **pgvector** usa `$queryRawUnsafe` / `$queryRaw` porque Prisma no soporta tipo `vector` nativamente.
- **Upstash Redis** tiene fallback in-memory automatico cuando no hay credenciales (desarrollo local).
