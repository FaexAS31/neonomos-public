# AUDIT 004 — Alertas de Reformas

## Estado actual

### Infraestructura existente

| Componente | Estado | Nota |
|------------|--------|------|
| Deteccion de cambios | SI | Scraper diff por content_hash. `article_versions` registra cada cambio |
| Pagina `/app/cambios` | SI | Lista todos los cambios detectados, filtrable por ley |
| Notifier (scraper) | SI | `scraper/src/monitoring/notifier.py` — solo webhook, no user-facing |
| UpsertStats | SI | Sabe cuantos articulos fueron insertados/modificados/sin cambios |
| Email sending | NO | No hay servicio de email configurado |
| Tabla de follows | NO | No existe modelo de "seguir ley/articulo" |
| Tabla de notificaciones | NO | No existe |
| Preferencias de usuario | NO | No existe (UserPreference) |
| Bell icon en header | NO | Solo hay Search y Avatar |
| "Seguir" en article view | NO | Solo hay Bookmark (a expediente) |

### User model actual

```prisma
model User {
  id           String   @id @default(uuid())
  email        String   @unique
  passwordHash String   @map("password_hash")
  createdAt    DateTime @default(now()) @map("created_at")
  trialEndsAt  DateTime @map("trial_ends_at")

  subscription Subscription?
  usageEvents  UsageEvent[]
  feedbacks    Feedback[]
  expedientes  Expediente[]
}
```

No tiene: follows, notifications, preferences.

### Scraper pipeline — punto de insercion

En `orchestrator.py`, despues del paso 6 (upsert_articles) y antes del paso 7 (cross-references), hay un lugar natural para generar notificaciones:

```
Step 6: upsert_articles → UpsertStats
>>> AQUI: generate_reform_notifications(code_id, diffs)
Step 7: cross_references
```

El `DiffEngine` ya clasifica articulos como ADDED/MODIFIED/DELETED/UNCHANGED. Solo necesitamos pasar los ADDED y MODIFIED al generador de notificaciones.

### Cambios page como punto de referencia

`/app/cambios` ya muestra exactamente la informacion que las notificaciones necesitan:
- Articulo afectado (id, num, law)
- Tipo de cambio (added/modified)
- Fecha detectada
- Decreto asociado

El link de la notificacion puede apuntar directamente a `/app/articulo/{id}`.

### Diferencia entre "Seguir" y "Bookmark"

| Concepto | Bookmark (existente) | Follow (nuevo) |
|----------|---------------------|----------------|
| Accion | Guardar en expediente | Vigilar cambios |
| Scope | Articulo individual | Ley completa O articulo |
| Persistencia | DB (CaseArticle) | DB (UserFollow) |
| Trigger | Manual | Automatico (scraper detecta cambio) |
| Resultado | Aparece en expediente | Genera notificacion |

Son complementarios. Un abogado puede:
- Seguir el Codigo Penal Federal (vigilar reformas)
- Guardar Art. 123 CPF en su expediente "Caso Lopez" (nota personal)

### Email — opciones evaluadas

| Servicio | Free tier | Nota |
|----------|----------|------|
| **Resend** | 100/dia, 3000/mes | Mejor DX, React Email, simple API |
| SendGrid | 100/dia | Mas complejo, mas maduro |
| AWS SES | $0.10/1000 | Cheapest a escala, setup mas complejo |
| Nodemailer + SMTP | Depende del SMTP | Mas control, mas config |

**Recomendacion**: Resend para v1. Simple, funcional, free tier suficiente.

### Riesgos

1. **Volumen de notificaciones**: Si un usuario sigue 50 leyes y el scraper detecta cambios en 20, son 20 notificaciones. Mitigacion: agrupar por decreto/scrape run.
2. **Email deliverability**: Emails transaccionales pueden ir a spam. Mitigacion: verificar dominio en Resend, usar From address propio.
3. **Scraper timing**: Si el scraper corre a las 3am, el email se envia a las 3am. Mitigacion: modo digest (daily a las 8am).
4. **Notificaciones falsas**: Si el scraper genera un diff por error (e.g., cambio de formato no sustantivo), el usuario recibe alerta falsa. Mitigacion: solo notificar MODIFIED con changedFields reales, no HIERARCHY_CHANGED.
