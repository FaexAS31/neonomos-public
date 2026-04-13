# Neonomos — API Specification

34 rutas API bajo `src/app/api/`, todas usando Next.js App Router route handlers.

---

## Patron de autenticacion

Todas las rutas (excepto Stripe webhook) usan el helper `requireAuth()` de `src/lib/api-auth.ts`:

```
1. Verificar sesion (getServerSession + NextAuth)     → 401 si no hay sesion
2. Verificar suscripcion (trial activo O plan activo)  → 403 si expiro
3. Rate limit por usuario (Upstash sliding window 60s) → 429 si excede limite
```

**Respuestas comunes**:
- `401`: `{ "error": "No autorizado" }`
- `403`: `{ "error": "Suscripción requerida" }`
- `429`: `{ "error": "Demasiadas solicitudes, intenta más tarde" }`

Para endpoints no autenticados (registro), se usa `rateLimitByIp()` con X-Forwarded-For.

---

## Endpoints por dominio

### Articulos (7 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/articulos` | articulos-tree: 30 | No | `public, s-maxage=300, stale-while-revalidate=600` | Arbol jerarquico de articulos por `codeId` |
| GET | `/api/articulos/[id]` | articulo-detail: 60 | No | `private, s-maxage=60, stale-while-revalidate=300` | Detalle de articulo (content, vigencia, decreto, summary, knowledge_path) |
| GET | `/api/articulos/[id]/historial` | historial: 30 | No | `private, s-maxage=60, stale-while-revalidate=300` | Versiones del articulo (DESC por version_number) |
| GET | `/api/articulos/[id]/siblings` | siblings: 60 | No | — | Articulo prev/next en mismo capitulo |
| GET | `/api/articulos/buscar-rapido` | buscar-rapido: 60 | No | — | Busqueda ILIKE + referencia estructurada (Cmd+K, top 8) |
| GET | `/api/articulos/lookup` | lookup: 60 | No | — | Lookup exacto por `num` + `codeId` (exact + alternatives) |
| GET | `/api/articulos/by-ref` | by-ref: 60 | No | `private, s-maxage=120, stale-while-revalidate=600` | Fetch por `code_id` + `article_num` (usado por article-peek) |

### Busqueda (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/buscar` | buscar: 20 | Si | `private, s-maxage=30, stale-while-revalidate=120` | Busqueda semantica via embeddings + pgvector |

### Codigos legales (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/codigos` | codigos: 30 | No | `public, s-maxage=600, stale-while-revalidate=1200` | Lista de codigos/leyes (+ jurisdiction filter) |

### Cambios (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/cambios` | cambios: 30 | No | `private, s-maxage=60, stale-while-revalidate=300` | Reformas recientes (paginado) |

### Expedientes (6 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/expedientes` | expedientes: 60 | No | — | Listar expedientes del usuario |
| POST | `/api/expedientes` | expedientes-create: 20 | No | — | Crear expediente (zod: name, description) |
| GET | `/api/expedientes/[id]` | expediente-detail: 60 | No | — | Detalle con articulos, notas, conexiones |
| PATCH | `/api/expedientes/[id]` | expediente-update: 20 | No | — | Actualizar expediente (zod: name, description, status) |
| GET/POST/DELETE | `/api/expedientes/[id]/articulos` | expediente-arts: 60/30/30 | No | — | Bookmark/unbookmark articulos |
| GET/POST | `/api/expedientes/[id]/notas` | notas: 60/30 | No | — | Notas en articulos (highlight + general, zod discriminatedUnion) |
| GET/POST/DELETE | `/api/expedientes/[id]/conexiones` | conexiones: 60/30/30 | No | — | Conexiones entre articulos |

### Notas (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| PATCH/DELETE | `/api/notas/[noteId]` | notas-update: 30 | No | — | Editar/borrar nota (zod: noteContent, color) |

### Follows (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET/POST/DELETE | `/api/follows` | follows: 30 | No | — | Follow/unfollow leyes y articulos |

### Notificaciones (4 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/notifications` | notifications: 30 | No | — | Lista de notificaciones (paginado + filtro read) |
| GET | `/api/notifications/unread-count` | notifications-count: 60 | No | — | Conteo de no leidas |
| PATCH | `/api/notifications/[id]` | notifications: 30 | No | — | Marcar leida/no leida (zod: read boolean) |
| POST | `/api/notifications/mark-all-read` | notifications: 30 | No | — | Marcar todas como leidas |

### Preferencias (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET/PATCH | `/api/preferences` | preferences: 30 | No | — | Preferencias de notificacion (emailAlerts, emailFrequency) |

### Auth (4 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET/POST | `/api/auth/[...nextauth]` | — | — | — | NextAuth endpoints (signin, signout, session, callback) |
| POST | `/api/auth/register` | register (IP): 5 | No | — | Registro con email + password (zod, bcrypt 12 rounds) |
| POST | `/api/auth/forgot-password` | forgot-pw (IP): 3 | No | — | Genera token de reset (1h TTL, 64-char hex). No revela si email existe |
| POST | `/api/auth/reset-password` | reset-pw (IP): 5 | No | — | Actualiza contraseña con token valido (zod, bcrypt 12, transaccional) |

### Stripe (3 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| POST | `/api/stripe/checkout` | stripe-checkout: 5 | Si | — | Crear sesion de checkout Stripe |
| POST | `/api/stripe/portal` | stripe-portal: 5 | Si | — | Crear sesion de Stripe Customer Portal (gestion de suscripcion) |
| POST | `/api/stripe/webhook` | — | — | — | Webhook Stripe (verificacion de firma, idempotencia Redis, raw body) |

### Health (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/health` | — | No | — | Health check (DB connectivity) + limpieza de embedding cache |

### Materias (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/practice-areas` | practice-areas: 30 | No | — | Clasificacion de leyes por materia juridica |

### Exportacion (1 ruta)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| GET | `/api/expedientes/[id]/export` | export: 5 | Si | — | Exportar expediente a PDF (max 200 articulos) |

### Analytics (2 rutas)

| Metodo | Ruta | Rate Limit | Suscripcion | Cache-Control | Descripcion |
|--------|------|-----------|-------------|---------------|-------------|
| POST | `/api/eventos` | eventos: 60 | No | — | Tracking de eventos de uso (zod: eventType, metadata) |
| POST | `/api/feedback` | feedback: 10 | No | — | Feedback del usuario (zod: articleId, searchQuery, isUseful, comment) |

---

## Ejemplos de request/response

### 1. Busqueda semantica

```
GET /api/buscar?q=prescripcion+de+acciones+penales&codeId=penal_bc&limit=5
```

```json
{
  "results": [
    {
      "id": "uuid",
      "articleNum": "100",
      "title": "TITULO QUINTO",
      "chapter": "CAPITULO I",
      "book": "LIBRO PRIMERO",
      "content": "La accion penal prescribe...",
      "hierarchyPath": "LIBRO PRIMERO > TITULO QUINTO > CAPITULO I",
      "relevance": 87,
      "codeId": "penal_bc",
      "codeName": "Codigo Penal para el Estado de Baja California",
      "jurisdiction": "bc"
    }
  ],
  "query": "prescripcion de acciones penales"
}
```

### 2. Detalle de articulo

```
GET /api/articulos/[id]
```

```json
{
  "article": {
    "id": "uuid",
    "codeId": "penal_bc",
    "articleNum": "100",
    "content": "...",
    "book": "LIBRO PRIMERO",
    "title": "TITULO QUINTO",
    "chapter": "CAPITULO I",
    "hierarchyPath": "LIBRO PRIMERO > TITULO QUINTO > CAPITULO I",
    "summary": null,
    "knowledgePath": null,
    "relations": [],
    "versionCount": 2,
    "lastUpdated": "2025-06-15",
    "decree": {
      "decreeNumber": "123",
      "publishDate": "2025-06-01"
    }
  },
  "codeName": "Codigo Penal para el Estado de Baja California",
  "jurisdiction": "bc",
  "sourceUrl": "https://www.congresobc.gob.mx/..."
}
```

### 3. Follow de una ley

```
POST /api/follows
Content-Type: application/json

{ "codeId": "penal_bc", "articleId": null }
```

```json
{
  "follow": {
    "id": "uuid",
    "userId": "uuid",
    "codeId": "penal_bc",
    "articleId": null,
    "createdAt": "2026-03-09T..."
  }
}
```

### 4. Lookup exacto

```
GET /api/articulos/lookup?num=123&codeId=penal_bc
```

```json
{
  "exact": {
    "id": "uuid",
    "articleNum": "123",
    "codeId": "penal_bc",
    "codeName": "Codigo Penal...",
    "content": "...",
    "hierarchyPath": "..."
  },
  "alternatives": []
}
```

### 5. Crear nota en expediente

```
POST /api/expedientes/[id]/notas
Content-Type: application/json

{
  "noteType": "highlight",
  "articleId": "uuid",
  "selectedText": "La accion penal prescribe",
  "startOffset": 0,
  "endOffset": 28,
  "noteContent": "Clave para caso X",
  "color": "#fef08a"
}
```

```json
{
  "note": {
    "id": "uuid",
    "caseId": "uuid",
    "articleId": "uuid",
    "noteType": "highlight",
    "selectedText": "La accion penal prescribe",
    "startOffset": 0,
    "endOffset": 28,
    "noteContent": "Clave para caso X",
    "color": "#fef08a",
    "createdAt": "2026-03-09T..."
  }
}
```

---

## Estrategia de cache

| Tipo | Rutas | Patron | Justificacion |
|------|-------|--------|---------------|
| **Public (CDN)** | codigos, articulos tree | `public, s-maxage=300-600, stale-while-revalidate` | Datos legislativos compartidos, cambian poco |
| **Private** | articulo detail, historial, cambios, buscar, by-ref | `private, s-maxage=30-120, stale-while-revalidate` | Datos de consulta, frescos pero cacheables |
| **Sin cache** | expedientes, notas, follows, notifications, auth, stripe | — | Datos de usuario, operaciones de escritura |

---

## Validacion con Zod

Rutas que usan Zod para validar request body:

| Ruta | Schema | Campos |
|------|--------|--------|
| `/api/auth/register` | registerSchema | email, password |
| `/api/expedientes` (POST) | createSchema | name, description |
| `/api/expedientes/[id]` (PATCH) | patchSchema | name?, description?, status? |
| `/api/expedientes/[id]/notas` (POST) | discriminatedUnion | noteType → highlight (selectedText, offsets) o general |
| `/api/expedientes/[id]/conexiones` (POST) | createConnectionSchema | sourceArticleId, targetArticleId, note? |
| `/api/notas/[noteId]` (PATCH) | updateNoteSchema | noteContent?, color? |
| `/api/eventos` | eventSchema | eventType, metadata? |
| `/api/feedback` | feedbackSchema | articleId?, searchQuery?, isUseful, comment? |
| `/api/auth/forgot-password` | forgotPasswordSchema | email |
| `/api/auth/reset-password` | resetPasswordSchema | token, password (min 8) |

---

