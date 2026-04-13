# TASKS 004 — Alertas de Reformas

## Fase 1 — Schema y modelo

- [x] **T1.1** Crear migracion: tablas `user_follows`, `notifications`, `user_preferences`
- [x] **T1.2** Actualizar Prisma schema: 3 modelos nuevos + relaciones en User y Article
- [x] **T1.3** `npx prisma generate`

## Fase 2 — APIs

- [x] **T2.1** Crear `/api/follows` (GET, POST, DELETE)
  - GET: listar follows del usuario autenticado
  - POST: crear follow `{codeId, articleId?}`
  - DELETE: eliminar follow `{codeId, articleId?}`
  - Rate limit: 30 req/min

- [x] **T2.2** Crear `/api/notifications` (GET)
  - Paginado (page, limit)
  - Filtro: `?read=false` para solo no leidas
  - Orden: created_at DESC
  - Rate limit: 30 req/min

- [x] **T2.3** Crear `/api/notifications/unread-count` (GET)
  - Retorna `{count: number}`
  - Rate limit: 60 req/min (se llama frecuentemente)

- [x] **T2.4** Crear `/api/notifications/:id` (PATCH)
  - Body: `{read: true}`
  - Solo owner puede marcar

- [x] **T2.5** Crear `/api/notifications/mark-all-read` (POST)
  - Marca todas las del usuario como leidas

- [x] **T2.6** Crear `/api/preferences` (GET, PATCH)
  - GET: retorna preferencias (crea default si no existe via upsert)
  - PATCH: actualiza `{emailAlerts, emailFrequency}`

## Fase 3 — UI: Follow button

- [x] **T3.1** Crear `src/components/follow-button.tsx`
  - Props: `codeId: string, articleId?: string`
  - Toggle: seguir/dejar de seguir
  - Icono: Bell con estado (outline = no sigue, filled = sigue)
  - Fetch estado inicial al montar
  - Optimistic update

- [x] **T3.2** Integrar follow button en `article-viewer.tsx`
  - Agregar junto a los botones de accion existentes
  - Posicion: despues del bookmark button
  - Dependencias: T2.1, T3.1

- [x] **T3.3** Agregar opcion "Seguir ley" en tree navigation law selector
  - Icono de bell junto al nombre de la ley seleccionada
  - Dependencias: T2.1, T3.1

## Fase 4 — UI: Notification bell

- [x] **T4.1** Crear `src/components/notification-bell.tsx`
  - Bell icon en el header
  - Badge con contador de no leidas
  - Polling cada 60 seg para unread-count
  - Click abre dropdown con lista reciente (max 10)
  - Marcar como leida + navegar al link
  - "Marcar todas como leidas" button
  - "Ver todas" link

- [x] **T4.3** Integrar bell en `src/components/app-header.tsx`
  - Posicion: entre TrialBanner y Navigation
  - Dependencias: T4.1, T2.2, T2.3

- [x] **T4.4** Crear pagina `/app/notificaciones/page.tsx`
  - Lista completa paginada de notificaciones
  - Filtros: todas / no leidas
  - Marcar individual como leida
  - Marcar todas como leidas
  - Paginacion
  - Dependencias: T2.2, T2.4, T2.5

## Fase 5 — UI: Preferencias

- [x] **T5.1** Agregar seccion "Notificaciones" en `/app/cuenta/page.tsx`
  - Toggle: recibir alertas por email
  - Select: frecuencia (inmediato, diario, semanal)
  - Save automatico on change
  - Dependencias: T2.6

## Fase 6 — Generacion de notificaciones (scraper)

- [x] **T6.1** Crear `scraper/src/pipeline/alert_generator.py`
  - Funcion `generate_reform_notifications(conn, code_id, code_name, changes) -> int`
  - Para cada diff ADDED o MODIFIED:
    1. Buscar user_follows con ese code_id o article_id
    2. Agrupar por usuario (evitar duplicados)
    3. INSERT INTO notifications en batch
  - Retorna: cantidad de notificaciones generadas

- [x] **T6.2** Integrar en `orchestrator.py` despues de `upsert_articles()`
  - Llamar a `generate_reform_notifications()` con los diffs
  - Solo si hay cambios reales (inserted > 0 or updated > 0)
  - No bloquear pipeline si falla (try/except + log)

- [ ] **T6.3** Test: simular scrape con cambios, verificar que genera notificaciones

## Fase 7 — Email

- [ ] **T7.1** `npm install resend` (o similar)
- [ ] **T7.2** Configurar env vars: `RESEND_API_KEY`, `EMAIL_FROM`
- [ ] **T7.3** Crear `src/lib/email.ts` — wrapper de Resend con lazy init
- [ ] **T7.4** Crear template de email de reforma (texto plano primero, React Email despues)
- [ ] **T7.5** Agregar envio de email en `alert_generator.py` para usuarios con `emailAlerts=true` y `emailFrequency='immediate'`
  - Opcion A: Scraper llama directamente a Resend API (Python: `httpx.post`)
  - Opcion B: Scraper llama a un endpoint Next.js que envia el email
  - Recomendacion: Opcion A para v1 (menos acoplamiento)
- [ ] **T7.6** Crear cron job para digest diario/semanal
  - Vercel Cron: `/api/cron/digest` que agrupa notificaciones pendientes y envia email
  - O script Python que corre via cron del sistema

## Testing

- [ ] **T8.1** Follow: seguir una ley, verificar en DB y API
- [ ] **T8.2** Unfollow: dejar de seguir, verificar eliminacion
- [ ] **T8.3** Notificacion generada: simular cambio en ley seguida, verificar notificacion en DB
- [ ] **T8.4** Bell: verificar contador y dropdown
- [ ] **T8.5** Marcar como leida: verificar estado
- [ ] **T8.6** Email inmediato: verificar que se envia al detectar cambio
- [ ] **T8.7** Preferencias: cambiar frecuencia, verificar que respeta
- [ ] **T8.8** No spam: seguir ley con 10 articulos reformados → 1 notificacion agrupada, no 10

## Orden de dependencias

```
T1.1 → T1.2 → T1.3 (schema)
         ↓
T2.1-T2.6 (APIs, secuencial)
    ↓           ↓
T3.1-T3.3    T4.1-T4.4 (UI follow + UI bell, en paralelo)
                 ↓
              T5.1 (preferencias)
                 ↓
         T6.1 → T6.2 → T6.3 (scraper integration)
                 ↓
         T7.1-T7.6 (email)
                 ↓
         T8.1-T8.8 (testing)
```

## Notas

- Email (Fase 7) se puede diferir. La feature es util solo con notificaciones in-app primero.
- Digest (T7.6) se puede implementar despues del lanzamiento.
- El bell icon polling cada 60s es simple pero funcional. SSE/WebSocket es overengineering para < 100 usuarios.

## Estado de implementacion

**Core + integración completa** (T1.1-T1.3, T2.1-T2.6, T3.1-T3.3, T4.1+T4.3+T4.4, T5.1, T6.1-T6.2). TSC y ESLint sin errores.

Archivos creados:
- `prisma/migrations/08_reform_alerts/migration.sql` — 3 tablas nuevas con indices
- `src/app/api/follows/route.ts` — GET/POST/DELETE follows
- `src/app/api/notifications/route.ts` — GET paginado con filtros
- `src/app/api/notifications/unread-count/route.ts` — GET contador
- `src/app/api/notifications/[id]/route.ts` — PATCH marcar leida
- `src/app/api/notifications/mark-all-read/route.ts` — POST marcar todas
- `src/app/api/preferences/route.ts` — GET/PATCH preferencias
- `src/components/follow-button.tsx` — toggle seguir/dejar de seguir con optimistic update
- `src/components/notification-bell.tsx` — bell icon + dropdown + polling 60s
- `src/app/app/notificaciones/page.tsx` — pagina completa paginada con filtros
- `scraper/src/pipeline/alert_generator.py` — generador de notificaciones agrupadas (psycopg3)

Archivos modificados:
- `prisma/schema.prisma` — UserFollow, Notification, UserPreference models + relaciones en User y Article
- `src/components/article-viewer.tsx` — integra FollowButton despues del bookmark
- `src/components/app-header.tsx` — integra NotificationBell entre trial banner y nav
- `src/app/app/cuenta/page.tsx` — seccion NotificationPreferences con toggle y select
- `scraper/src/pipeline/orchestrator.py` — Step 5.5: llama generate_reform_notifications() tras upsert, try/except non-blocking

Archivos modificados (esta fase):
- `src/components/tree-navigation.tsx` — FollowButton junto al select de ley
- `scraper/src/pipeline/orchestrator.py` — Step 5.5: generate_reform_notifications tras upsert
- `scraper/src/pipeline/alert_generator.py` — Migrado a psycopg3, article_num lookup via JOIN

Pendientes:
- **T6.3**: Test con scraper real — requiere DB con migracion 08 y al menos un follow
- **T7.x**: Email via Resend — se puede diferir post-lanzamiento
- **T8.x**: Testing manual — requiere app corriendo con DB y migracion 08 aplicada
