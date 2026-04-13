# Neonomos — Guía de Setup

Guía paso a paso para levantar el proyecto en local y desplegarlo en producción (Vercel + Hetzner PostgreSQL).

---

## Tabla de contenidos

1. [Requisitos previos](#requisitos-previos)
2. [Setup local (desarrollo)](#setup-local)
3. [Servicios externos](#servicios-externos)
4. [Variables de entorno](#variables-de-entorno)
5. [Base de datos y migraciones](#base-de-datos-y-migraciones)
6. [Deploy a producción (Vercel)](#deploy-a-produccion)
7. [Comportamiento local vs producción](#comportamiento-local-vs-produccion)
8. [Verificación post-deploy](#verificacion-post-deploy)
9. [Mantenimiento](#mantenimiento)

---

## Requisitos previos

| Herramienta | Versión mínima | Para qué |
|-------------|---------------|----------|
| Node.js | 20+ | Runtime del app |
| npm | 10+ | Gestor de paquetes |
| Python | 3.12+ | Scraper de legislación |
| PostgreSQL | 16+ con pgvector | Base de datos (Hetzner CPX21 en producción) |

---

## Setup local

```bash
# 1. Clonar e instalar
git clone <repo-url> && cd juridicomotor
npm install

# 2. Copiar variables de entorno
cp .env.example .env.local
# Editar .env.local con tus credenciales (ver sección "Variables de entorno")

# 3. Generar cliente Prisma
npx prisma generate

# 4. Aplicar migraciones a tu base de datos
npx prisma migrate deploy

# 5. (Opcional) Poblar datos iniciales
npm run seed

# 6. Levantar servidor de desarrollo
npm run dev
# → http://localhost:3000
```

### Scraper (opcional, para poblar legislación)

```bash
cd scraper
pip install -e ".[dev]"
jm-scrape run --source congreso_bc --limit 5   # 5 leyes de prueba
```

---

## Servicios externos

### 1. PostgreSQL 16 + pgvector (Hetzner CPX21)

Base de datos principal. Self-hosted en Hetzner CPX21 (3 vCPU, 4GB RAM, 80GB SSD, Hillsboro OR).

- **Producción**: PgBouncer en puerto 6432 (público, SSL), PostgreSQL en puerto 5432 (solo localhost)
- **Desarrollo local**: PostgreSQL local o conexión via SSH tunnel al servidor Hetzner
- Setup completo: ver `docs/HETZNER_SETUP.md`

### 2. OpenAI (embeddings)

Genera vectores de 1536 dimensiones para búsqueda semántica.

1. Crear API key en [platform.openai.com](https://platform.openai.com)
2. Modelo usado: `text-embedding-3-small` (~$0.02 por millón de tokens)

### 3. Stripe (pagos)

Suscripciones de $300 MXN/mes.

1. Crear cuenta en [stripe.com](https://stripe.com)
2. Crear un producto con precio recurrente → copiar `price_id`
3. Crear webhook apuntando a `https://tudominio.com/api/stripe/webhook`
   - Eventos: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`
4. Copiar `webhook_secret` del webhook creado

### 4. Upstash Redis (rate limiting) — Solo producción

Rate limiting distribuido que funciona correctamente en serverless.

1. Crear cuenta en [upstash.com](https://upstash.com) (free tier: 10,000 comandos/día)
2. Crear una base de datos Redis
3. Ir a **REST API** → copiar `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN`

**No se necesita en desarrollo local** — el rate limiter cae automáticamente a una implementación in-memory cuando no detecta las credenciales de Upstash.

### 5. Resend (email) — Verificación de correo y alertas

Envío transaccional de emails (verificación de cuenta, password reset, alertas de reforma).

1. Crear cuenta en [resend.com](https://resend.com) (free tier: 100 emails/día)
2. Crear API key → copiar como `RESEND_API_KEY`
3. Verificar dominio de envío (o usar el sandbox `onboarding@resend.dev` para desarrollo)
4. `RESEND_FROM_EMAIL` — dirección de envío (default: `Neonomos <noreply@neonomos.com>`)

**No se necesita en desarrollo local** — sin `RESEND_API_KEY`, los emails se loguean a consola.

### 6. NextAuth

1. Generar un secret:
   ```bash
   openssl rand -base64 32
   ```
2. En producción, `NEXTAUTH_URL` debe ser tu dominio (ej: `https://neonomos.mx`)

---

## Variables de entorno

### Archivo `.env.local` (desarrollo)

```env
# Base de datos (SSH tunnel a Hetzner para desarrollo local)
DATABASE_URL="postgresql://neonomos:password@localhost:5432/juridicomotor"

# OpenAI
OPENAI_API_KEY="sk-..."

# NextAuth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="tu-secret-aqui"

# Stripe (usar claves de TEST)
STRIPE_SECRET_KEY="sk_test_..."
STRIPE_WEBHOOK_SECRET="whsec_..."
STRIPE_PRICE_ID="price_..."
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY="pk_test_..."

# Upstash Redis — OMITIR en local (usa fallback in-memory)
# UPSTASH_REDIS_REST_URL="..."
# UPSTASH_REDIS_REST_TOKEN="..."

# Sentry — OMITIR en local (solo produccion)
# NEXT_PUBLIC_SENTRY_DSN="https://xxx@xxx.ingest.sentry.io/xxx"
```

### Variables en Vercel (producción)

Todas las de arriba, **más**:

| Variable | Valor | Notas |
|----------|-------|-------|
| `DATABASE_URL` | URI directa de PostgreSQL (Hetzner, via SSH tunnel) | Para migraciones y scraper |
| `DATABASE_POOLER_URL` | URI de PgBouncer (Hetzner, puerto 6432) | Para Vercel serverless |
| `NEXTAUTH_URL` | `https://neonomos.mx` | Tu dominio |
| `NEXTAUTH_SECRET` | Secret único de producción | Diferente al de desarrollo |
| `STRIPE_SECRET_KEY` | `sk_live_...` | Clave LIVE, no test |
| `STRIPE_WEBHOOK_SECRET` | `whsec_...` del webhook live | |
| `STRIPE_PRICE_ID` | `price_...` del producto live | |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | `pk_live_...` | |
| `UPSTASH_REDIS_REST_URL` | `https://xxx.upstash.io` | **Obligatorio en producción** |
| `UPSTASH_REDIS_REST_TOKEN` | `AXxxxx...` | **Obligatorio en producción** |
| `RESEND_API_KEY` | `re_...` | **Obligatorio en producción** (verificación email, password reset) |
| `RESEND_FROM_EMAIL` | `Neonomos <noreply@neonomos.com>` | Requiere dominio verificado en Resend |
| `NEXT_PUBLIC_SENTRY_DSN` | `https://xxx@xxx.ingest.sentry.io/xxx` | Error tracking (Sentry) |

---

## Base de datos y migraciones

### Migraciones disponibles

| Migración | Qué hace |
|-----------|----------|
| `00_init` | Tablas core: users, subscriptions, articles, relations, feedbacks |
| `01_scraper_tables` | legal_codes, scrape_runs, article_versions |
| `02_reform_tracking` | reform_decrees, decree_articles |
| `03_normalize_code_types` | Normalización de tipos de documento |
| `04_embedding_cache` | Tabla `embedding_cache` para cache persistente de embeddings |
| `05_default_expediente` | expedientes, case_articles, article_notes, case_connections |
| `06_general_notes` | Soporte para notas generales |
| `07_article_summary_knowledge` | Columnas `summary` TEXT + `knowledge_path` JSONB |
| `08_reform_alerts` | user_follows, notifications, user_preferences |
| `09_jurisprudence` | jurisprudence, cidh_cases, linking tables |
| `10_practice_areas` | Clasificacion por materia juridica |
| `11_password_reset` | Tokens de recuperacion de contraseña |
| `12_foreign_key_constraints` | FKs: Article.codeId, UserFollow.codeId → LegalCode |
| `13_missing_indexes` | Indexes: ScrapeRun.status, ArticleRelation.relationType |
| `14_fulltext_search` | tsvector + GIN en articles, jurisprudence, cidh_cases |
| `15_data_integrity` | Constraints adicionales de integridad |
| `16_knowledge_graph` | LegalTopic, LegalConcept, LegalGuide + linking tables |
| `17_doctrine_notes` | Campos doctrine en ArticleNote |
| `18_email_verification` | emailVerified en users + tabla email_verifications |
| `19_source_traceability` | source_documents + source_document_id on articles |
| `20_operational_hardening` | embedding_cache TTL index, SourceDocument FK cascade |
| `21_notification_delivery` | Notification.delivered_at for email tracking |
| `22_ai_explanations` | article_explanations cache table |
| `23_case_arguments` | case_arguments + argument_sources for litigation workflow |
| `24_oauth_support` | User.passwordHash nullable, OAuthAccount |
| `25_scraper_hardening` | Unique index on source_documents, notification_failures DLQ, scrape_runs.metadata |

### Aplicar migraciones

```bash
# Desarrollo local
npx prisma migrate deploy

# En Vercel, agregar como build command o post-deploy hook:
npx prisma generate && npx prisma migrate deploy
```

### Regenerar el cliente Prisma

Necesario después de cualquier cambio al schema:

```bash
npx prisma generate
```

El cliente se genera en `src/generated/prisma/`.

---

## Deploy a producción

### Paso 1: Configurar PostgreSQL en Hetzner

1. Seguir la guía completa en `docs/HETZNER_SETUP.md`
2. Resultado: PostgreSQL 16 + pgvector + PgBouncer en Hetzner CPX21
3. Copiar connection strings (PgBouncer puerto 6432 para serverless, directo 5432 via SSH tunnel)

### Paso 2: Configurar Upstash

1. Crear cuenta/proyecto en [console.upstash.com](https://console.upstash.com)
2. Crear base de datos Redis (región: us-east-1 si tu Vercel está en iad1)
3. Copiar REST URL y REST token

### Paso 3: Configurar Stripe

1. Activar modo Live en Stripe
2. Crear producto y precio en modo Live
3. Crear webhook apuntando a `https://tudominio.com/api/stripe/webhook`
   - Eventos requeridos:
     - `checkout.session.completed`
     - `customer.subscription.updated`
     - `customer.subscription.deleted`
4. Copiar las claves Live y el webhook secret

### Paso 4: Deploy en Vercel

1. Conectar el repositorio en [vercel.com](https://vercel.com)
2. Configurar todas las variables de entorno (ver tabla arriba)
3. Build command (por defecto): `npm run build`
4. Agregar en **Settings → General → Build & Development Settings**:
   - Install command: `npm install`
   - Build command: `npx prisma generate && next build`

### Paso 5: Migrar base de datos de producción

```bash
# Desde tu máquina local, apuntando a la DB de producción:
DATABASE_URL="postgresql://...prod..." npx prisma migrate deploy
```

O configurar como post-deploy hook en Vercel.

### Paso 6: Verificar

```bash
# Verificar que el sitio carga
curl -I https://tudominio.com

# Verificar headers de seguridad
curl -sI https://tudominio.com | grep -E "x-frame|strict-transport|content-security"
```

---

## Comportamiento local vs produccion

### Rate limiting

| Aspecto | Local (dev) | Producción (Vercel) |
|---------|-------------|---------------------|
| **Backend** | `Map` en memoria | Upstash Redis (sliding window) |
| **Detección** | Automática (sin env vars de Upstash) | Automática (con env vars de Upstash) |
| **Persistencia** | Se resetea al reiniciar `next dev` | Persiste entre deploys e instancias |
| **Precisión** | Aproximada (una sola instancia) | Exacta (compartido entre funciones serverless) |
| **Límite free tier** | N/A | 10,000 comandos/día (~5,000 requests) |

**Cómo funciona**: `src/lib/rate-limit.ts` intenta conectar a Upstash. Si las variables `UPSTASH_REDIS_REST_URL` y `UPSTASH_REDIS_REST_TOKEN` no existen, cae silenciosamente al `Map` en memoria. Sin errores, sin configuración extra.

**Algoritmo**: Sliding window de 60 segundos. Cada endpoint tiene su propio límite (ej: búsqueda semántica = 30 req/min, lectura de artículo = 60 req/min). El key incluye el user ID o IP.

### Embedding cache

| Aspecto | Local (dev) | Producción (Vercel) |
|---------|-------------|---------------------|
| **L1 — Memoria** | Funciona (mismo proceso) | Funciona (por instancia, se pierde en cold start) |
| **L2 — Postgres** | Funciona (misma DB) | Funciona (persistente entre todas las instancias) |
| **L3 — OpenAI** | Funciona | Funciona |
| **Tabla requerida** | `embedding_cache` (migración 04) | `embedding_cache` (migración 04) |

**Cómo funciona**: Cuando un usuario busca "prescripción penal":

1. **L1 check**: Busca el SHA-256 del texto en un `Map` en memoria (TTL: 30 min). Si existe → responde en ~0ms.
2. **L2 check**: Busca en la tabla `embedding_cache` de Postgres (TTL: 24h). Si existe → responde en ~5ms y promueve a L1.
3. **L3 fallback**: Llama a OpenAI API (~300ms, ~$0.00002). Guarda en L1 y L2 (fire-and-forget).

**Beneficio en producción**: Otro usuario que busque lo mismo 6 horas después (desde otra instancia serverless) obtiene el embedding de Postgres en ~5ms en lugar de esperar ~300ms y pagar otra llamada a OpenAI.

### Autenticación

| Aspecto | Local | Producción |
|---------|-------|------------|
| **Estrategia** | JWT (stateless) | JWT (stateless) |
| **Duración sesión** | 30 días | 30 días |
| **Refresh de suscripción** | Cada 5 min en JWT callback | Cada 5 min en JWT callback |
| **Password reset** | Token con 1h TTL, enlace a consola | Token con 1h TTL, email via Resend |
| **Email verification** | Token con 24h TTL, enlace a consola | Token con 24h TTL, email via Resend |
| **NEXTAUTH_URL** | `http://localhost:3000` | `https://tudominio.com` |

### Stripe

| Aspecto | Local | Producción |
|---------|-------|------------|
| **Claves** | `sk_test_...` / `pk_test_...` | `sk_live_...` / `pk_live_...` |
| **Webhook** | Stripe CLI (`stripe listen --forward-to`) | URL pública del webhook |
| **Cobros** | Tarjetas de prueba (4242...) | Tarjetas reales |

Para probar webhooks en local:
```bash
stripe listen --forward-to localhost:3000/api/stripe/webhook
```

### Headers de seguridad

Aplican igual en local y producción (configurados en `next.config.ts`):

- `X-Frame-Options: DENY`
- `X-Content-Type-Options: nosniff`
- `Strict-Transport-Security` (solo efectivo en HTTPS/producción)
- `Content-Security-Policy` (restringe scripts, estilos, conexiones)
- `Referrer-Policy: strict-origin-when-cross-origin`

### Base de datos

| Aspecto | Local | Producción |
|---------|-------|------------|
| **Conexión** | Postgres local o SSH tunnel a Hetzner | PgBouncer en Hetzner (puerto 6432, SSL) |
| **Driver** | `@prisma/adapter-pg` (Pool) | `@prisma/adapter-pg` (Pool) |
| **Extensión pgvector** | Requerida | Requerida |
| **Migraciones** | `npx prisma migrate deploy` | Mismo comando (contra DB prod) |

---

## Verificacion post-deploy

### Checklist

- [ ] La página carga en `https://tudominio.com`
- [ ] Login y registro funcionan
- [ ] Búsqueda semántica devuelve resultados
- [ ] Checkout de Stripe redirige correctamente
- [ ] El webhook de Stripe responde 200 (verificar en dashboard de Stripe)
- [ ] Rate limiting funciona (probar hacer >60 requests rápidos a un endpoint)
- [ ] Headers de seguridad presentes (`curl -sI https://tudominio.com`)
- [ ] OG image genera correctamente (`https://tudominio.com/opengraph-image`)

### Verificar rate limiting en producción

```bash
# Hacer 35 requests rápidos (límite de búsqueda es 30/min)
for i in $(seq 1 35); do
  curl -s -o /dev/null -w "%{http_code}\n" \
    -H "Authorization: Bearer <token>" \
    https://tudominio.com/api/buscar?q=test&codeId=xxx
done
# Los últimos 5 deberían devolver 429
```

### Verificar embedding cache

```sql
-- Conectarse a PostgreSQL y verificar que se están cacheando embeddings
SELECT count(*), min(created_at), max(created_at)
FROM embedding_cache;
```

---

## Mantenimiento

### Limpieza de embedding cache

La tabla `embedding_cache` se auto-gestiona (TTL de 24h), pero si crece demasiado:

```sql
-- Eliminar entradas expiradas manualmente
DELETE FROM embedding_cache WHERE created_at < now() - interval '24 hours';

-- Ver tamaño de la tabla
SELECT pg_size_pretty(pg_total_relation_size('embedding_cache'));
```

También se puede invocar `cleanupEmbeddingCache()` desde un cron job o endpoint interno.

### Monitorear Upstash

- Dashboard: [console.upstash.com](https://console.upstash.com)
- Métricas: comandos/día, latencia, memoria usada
- Alerta: si te acercas a 10,000 cmds/día, considerar plan de pago ($0.2/100K cmds)

### Actualizar dependencias

```bash
npm outdated          # ver qué hay desactualizado
npm update            # actualizar dentro de rangos de semver
npx prisma generate   # regenerar cliente si Prisma se actualizó
```

### Scraper periódico

Para mantener la legislación actualizada:

```bash
# Ejecutar scraper completo (todas las leyes)
cd scraper
jm-scrape run --jurisdiction bc --full
jm-scrape run --jurisdiction federal --full

# Backfill embeddings that failed during scrape
jm-scrape reembed                          # all codes
jm-scrape reembed --code penal_bc          # single code
jm-scrape reembed --limit 1000             # cap at 1000 articles

# Full data activation (all 5 steps with resilient retry)
./run_resilient.sh
```

Weekly cron via GitHub Actions (`.github/workflows/scrape.yml`): Sunday 6am UTC with SSH tunnel verification, per-jurisdiction retry (3x exponential backoff), post-scrape SQL validation, notification DLQ retry, and embedding cache cleanup.

### Integration tests

```bash
cd scraper
docker compose -f docker-compose.test.yml up -d   # PostgreSQL 16 + pgvector on port 5433
pytest tests/integration/ -v                        # 8 tests (ON CONFLICT, vector cast, dedup, advisory locks)
docker compose -f docker-compose.test.yml down       # cleanup
```

Integration tests auto-skip when Docker DB is not running — unit tests are unaffected.
