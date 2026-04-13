# SPEC 004 — Alertas de Reformas

## Objetivo

Notificar a los usuarios cuando una ley que siguen ha sido reformada. Un abogado necesita enterarse ANTES que su contraparte de que un articulo cambio.

## Valor

Esta es la feature que convierte a Neonomos de una herramienta de consulta en una herramienta de vigilancia. Sin esto, el usuario tiene que entrar a `/app/cambios` manualmente y revisar. Con esto, Neonomos le avisa.

---

## Flujo del usuario

1. Usuario abre un articulo o ley que le importa
2. Click "Seguir esta ley" (o "Seguir articulo")
3. Cuando el scraper detecta un cambio en esa ley/articulo, el usuario recibe:
   - Notificacion in-app (badge en el header)
   - Email (si tiene la preferencia activada)
4. El usuario ve la notificacion, click, va directamente al articulo reformado

---

## Modelo de datos

### Tabla `user_follows` (que sigue cada usuario)

```sql
CREATE TABLE user_follows (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_id    TEXT NOT NULL,               -- ley que sigue
  article_id UUID REFERENCES articles(id) ON DELETE CASCADE,  -- NULL = sigue toda la ley
  created_at TIMESTAMP DEFAULT now(),
  UNIQUE(user_id, code_id, article_id)
);

-- Index para buscar seguidores de una ley
CREATE INDEX idx_follows_code ON user_follows(code_id);
-- Index para buscar que sigue un usuario
CREATE INDEX idx_follows_user ON user_follows(user_id);
```

### Tabla `notifications` (notificaciones generadas)

```sql
CREATE TABLE notifications (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          TEXT NOT NULL,              -- 'reform' | 'new_article' | 'system'
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  link          TEXT,                       -- URL relativa, e.g. '/app/articulo/uuid'
  read          BOOLEAN DEFAULT false,
  metadata      JSONB,                      -- datos extra: article_id, code_id, decree_number
  created_at    TIMESTAMP DEFAULT now()
);

CREATE INDEX idx_notifications_user ON notifications(user_id, read, created_at DESC);
```

### Tabla `user_preferences` (preferencias de notificacion)

```sql
CREATE TABLE user_preferences (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_alerts     BOOLEAN DEFAULT true,
  email_frequency  TEXT DEFAULT 'immediate',  -- 'immediate' | 'daily_digest' | 'weekly_digest'
  created_at       TIMESTAMP DEFAULT now(),
  updated_at       TIMESTAMP DEFAULT now()
);
```

### Prisma schema

```prisma
model UserFollow {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  codeId    String   @map("code_id")
  articleId String?  @map("article_id")
  createdAt DateTime @default(now()) @map("created_at")

  user    User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  article Article? @relation(fields: [articleId], references: [id], onDelete: Cascade)

  @@unique([userId, codeId, articleId])
  @@index([codeId])
  @@index([userId])
  @@map("user_follows")
}

model Notification {
  id        String   @id @default(uuid())
  userId    String   @map("user_id")
  type      String
  title     String
  body      String
  link      String?
  read      Boolean  @default(false)
  metadata  Json?
  createdAt DateTime @default(now()) @map("created_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId, read, createdAt(sort: Desc)])
  @@map("notifications")
}

model UserPreference {
  id             String   @id @default(uuid())
  userId         String   @unique @map("user_id")
  emailAlerts    Boolean  @default(true) @map("email_alerts")
  emailFrequency String   @default("immediate") @map("email_frequency")
  createdAt      DateTime @default(now()) @map("created_at")
  updatedAt      DateTime @updatedAt @map("updated_at")

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@map("user_preferences")
}
```

Agregar relaciones en User y Article:
```prisma
model User {
  // ... existente ...
  follows       UserFollow[]
  notifications Notification[]
  preferences   UserPreference?
}

model Article {
  // ... existente ...
  followers UserFollow[]
}
```

---

## APIs

### Follows

```
POST   /api/follows          — Seguir una ley o articulo
DELETE /api/follows           — Dejar de seguir (body: {codeId, articleId?})
GET    /api/follows           — Listar lo que sigue el usuario
```

### Notifications

```
GET    /api/notifications              — Listar notificaciones (paginado)
GET    /api/notifications/unread-count — Contador de no leidas
PATCH  /api/notifications/:id          — Marcar como leida
POST   /api/notifications/mark-all-read — Marcar todas como leidas
```

### Preferences

```
GET    /api/preferences       — Obtener preferencias
PATCH  /api/preferences       — Actualizar preferencias
```

---

## Generacion de notificaciones

### Hook post-scrape

Cuando el scraper detecta cambios, necesita generar notificaciones. Dos opciones:

**Opcion A — Scraper genera notificaciones directamente (recomendada para v1)**

En `ArticleLoader.upsert_articles()`, despues de hacer upsert exitoso de articulos ADDED o MODIFIED:

```python
async def generate_reform_notifications(
    self, code_id: str, changed_articles: list[ArticleDiff]
) -> int:
    """
    Para cada articulo cambiado:
    1. Buscar usuarios que siguen esta ley (code_id) o articulo especifico
    2. Crear notificacion para cada usuario
    """
    # Buscar followers de esta ley
    followers = await conn.execute(
        "SELECT DISTINCT user_id FROM user_follows WHERE code_id = $1",
        [code_id]
    )
    # + followers de articulos especificos
    article_ids = [a.article_id for a in changed_articles if a.article_id]
    if article_ids:
        specific = await conn.execute(
            "SELECT user_id, article_id FROM user_follows WHERE article_id = ANY($1)",
            [article_ids]
        )
    # Crear notificaciones en batch
    ...
```

**Opcion B — API endpoint que el scraper llama (futuro)**

Scraper notifica a un endpoint Next.js que genera las notificaciones. Mas desacoplado pero innecesario para v1.

### Email

**Servicio**: Resend (simple, barato, buen DX con React Email)
- Free tier: 100 emails/dia (suficiente para primeros usuarios)
- Integracion: `npm install resend`

**Trigger**:
- `immediate`: El scraper genera la notificacion Y envia email en el mismo paso
- `daily_digest`: Cron job (o Vercel Cron) que a las 8am agrupa notificaciones pendientes y envia un email resumen
- `weekly_digest`: Mismo patron, los lunes a las 8am

**Template** (React Email o texto plano para v1):

```
Asunto: Reforma detectada — [Nombre de la ley]

Hola,

Se detectaron cambios en legislacion que sigues:

- Art. 123 del Codigo Penal Federal (modificado)
- Art. 45 del Codigo Nacional de Procedimientos Penales (nuevo)

Decreto: No. 1234, publicado el 15 de febrero de 2026

Ver cambios: [link]

—
Neonomos — Tu escritorio sobre la ley
```

---

## UI

### Boton "Seguir" en Article Viewer

Posicion: junto a los botones de accion existentes (Copy, Bookmark, Notes)

```
[Ver fuente] [Copiar] [Notas] [Guardar] [Seguir ★]
```

- Si sigue el articulo: icono lleno + "Siguiendo"
- Si sigue la ley completa: indicador "Sigues esta ley"
- Click toggle: seguir/dejar de seguir

### Boton "Seguir ley" en Tree Navigation

En el selector de ley del tree navigation, agregar icono de seguir junto al nombre de la ley.

### Bell icon en header

```
[Search] [Bell (3)] [Avatar]
```

- Badge con contador de no leidas
- Click abre dropdown con lista de notificaciones recientes (max 10)
- Cada notificacion: titulo + body + timestamp relativo + link
- "Ver todas" → `/app/notificaciones` (pagina dedicada, simple lista)
- "Marcar todas como leidas"

### Preferencias en `/app/cuenta`

Agregar seccion "Notificaciones" en la pagina de cuenta:

```
Notificaciones
  [x] Recibir alertas por email
  Frecuencia: [Inmediato v] [Resumen diario] [Resumen semanal]
```

---

## Integracion con scraper existente

El scraper ya tiene:
- `Notifier` class en `scraper/src/monitoring/notifier.py` — webhook para Slack
- `UpsertStats` con `articles_inserted` y `articles_updated`
- Pipeline completa en `orchestrator.py`

Extender:
1. Despues de `upsert_articles()` en el orchestrator, llamar a `generate_reform_notifications()`
2. `JurisprudenceLoader` (spec 003) tambien genera notificaciones cuando hay tesis nuevas relevantes a articulos seguidos

---

## Consideraciones

- **No spam**: Agrupar cambios del mismo decreto en una sola notificacion
- **No notificar basura**: Solo cambios reales (MODIFIED con changedFields, no HIERARCHY_CHANGED)
- **Retention**: Borrar notificaciones leidas despues de 90 dias (cron)
- **Performance**: Indice en `user_follows(code_id)` para query rapida de "quien sigue esta ley"
- **Volumen**: Con pocos usuarios iniciales, el volumen es minimo. Resend free tier sobra.
