# Neonomos — Database Schema

PostgreSQL con extension pgvector, gestionado via Prisma 7 con driver adapter (`@prisma/adapter-pg`).

Schema source: `prisma/schema.prisma`

> Actualizado: 2026-03-13

---

## Resumen

- **37 modelos** Prisma (+ 2 enums)
- **26 migraciones** (00_init — 25_scraper_hardening)
- **pgvector** para embeddings (1536-dim, cosine distance, HNSW index)
- **Full-Text Search** via GIN index (`to_tsvector('spanish', content)`)
- **PostgreSQL extensions**: vector (pgvector 0.8.2), pgcrypto, uuid-ossp

---

## Modelos por dominio

### Usuarios y autenticacion (6 modelos + 1 enum)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| User | `users` | Usuario registrado (emailVerified flag) |
| EmailVerification | `email_verifications` | Token de verificacion de email (24h TTL, single-use) |
| Subscription | `subscriptions` | Suscripcion Stripe (1:1 con User) |
| PasswordReset | `password_resets` | Token de recuperacion de contraseña (1h TTL, single-use) |
| UsageEvent | `usage_events` | Tracking de eventos de uso |
| Feedback | `feedbacks` | Feedback sobre articulos/busquedas |

**Enum**: `SubscriptionStatus` — trialing, active, past_due, canceled, expired

### Legislacion (5 modelos)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| Article | `articles` | Articulo de ley (con embedding vector, summary, knowledge_path) |
| ArticleRelation | `article_relations` | Relaciones entre articulos (regex + semantica) |
| LegalCode | `legal_codes` | Codigo/ley registrado (con practice_area) |
| ScrapeRun | `scrape_runs` | Registro de ejecucion del scraper |
| ArticleVersion | `article_versions` | Version historica de un articulo |

### Reformas (2 modelos)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| ReformDecree | `reform_decrees` | Decreto de reforma |
| DecreeArticle | `decree_articles` | Vinculo decreto-articulo |

### Expedientes / Workspace (4 modelos + 1 enum)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| Expediente | `expedientes` | Caso de trabajo del usuario |
| CaseArticle | `case_articles` | Articulo bookmarked en expediente |
| ArticleNote | `article_notes` | Nota/highlight en articulo (con campos doctrine) |
| CaseConnection | `case_connections` | Conexion personal entre articulos |

**Enum**: `ExpedienteStatus` — active, archived

### Notificaciones y preferencias (3 modelos)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| UserFollow | `user_follows` | Seguimiento de ley/articulo |
| Notification | `notifications` | Notificacion in-app |
| UserPreference | `user_preferences` | Preferencias de alertas |

### Jurisprudencia (5 modelos)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| Jurisprudence | `jurisprudence` | Tesis de jurisprudencia SJF (5,000 cargadas, ~74K disponibles) |
| JurisprudenceVersion | `jurisprudence_versions` | Version historica de tesis |
| CidhCase | `cidh_cases` | Caso de la Corte IDH (312 cargados) |
| ArticleJurisprudence | `article_jurisprudence` | Vinculo articulo-tesis |
| ArticleCidh | `article_cidh` | Vinculo articulo-CIDH |

### Knowledge Graph (4 modelos)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| LegalTopic | `legal_topics` | Tema legal jerarquico (53 seeded: 11 areas + 42 subtopics) |
| LegalConcept | `legal_concepts` | Concepto juridico (pendiente: extraccion via IA) |
| LegalGuide | `legal_guides` | Guia legal generada (pendiente: generacion via IA) |
| ConceptArticle | `concept_articles` | Vinculo concepto-articulo |
| ConceptJurisprudence | `concept_jurisprudence` | Vinculo concepto-tesis |

### Scraper Operations (1 modelo)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| NotificationFailure | `notification_failures` | DLQ para notificaciones de reforma fallidas (retry con backoff) |

### Cache (1 modelo)

| Modelo | Tabla | Descripcion |
|--------|-------|-------------|
| EmbeddingCache | `embedding_cache` | Cache L2 de embeddings (TTL 24h) |

---

## Diagrama de entidades

```
                          ┌─────────────────┐
                          │      User       │
                          │  (users)        │
                          │  emailVerified  │
                          └──────┬──────────┘
       ┌──────────┬──────────┬───┼───┬───────────┬──────────┬───────────┬────────────┐
       ▼          ▼          ▼   │   ▼           ▼          ▼           ▼            ▼
 Subscription  UsageEvent  Email │ Feedback  Expediente  UserFollow  Notification  Password
 (1:1)                     Verif │                │           │                     Reset
                                 │                │           │        UserPreference
                                 │   ┌────────────┼───────┐      (1:1 con User)
                                 │   ▼            ▼       ▼
                                 │  CaseArticle  ArticleNote  CaseConnection
                                 │       │            │       │ (src + tgt)
                                 │       ▼            ▼       ▼
                          ┌──────┴───────────────────────────────┐
                          │            Article                    │
                          │  (articles)                           │
                          │  + embedding vector(1536)             │
                          │  + summary TEXT (nullable)            │
                          │  + knowledge_path JSONB (nullable)    │
                          └──────┬───────────────────────────────┘
        ┌──────────┬──────┬──────┼────────┬──────────┬────────────┬────────────┐
        ▼          ▼      ▼      ▼        ▼          ▼            ▼            ▼
  ArticleRelation  │  ArticleVer  DecreeArt  ArticleJuris  ArticleCidh  ConceptArt
  (src + tgt)      │      │           │           │              │            │
                   │      ▼           ▼           ▼              ▼            ▼
                   │  ScrapeRun  ReformDecree  Jurisprudence  CidhCase   LegalConcept
                   │      │           │           │                          │
                   │      ▼           ▼           ▼                          │
                   │  LegalCode ◄─────┘      JurisVersion              ConceptJuris
                   │                                                        │
                   ▼                                                        ▼
              LegalTopic ◄─────────────────────────────────────────── LegalGuide

    EmbeddingCache (standalone, no FK)
```

---

## Indices y constraints

### User
- `id`: PK (uuid)
- `email`: UNIQUE
- `emailVerified`: boolean (default false)

### EmailVerification
- `id`: PK (uuid)
- `token`: UNIQUE
- `@@index([token])`
- `@@index([expiresAt])`
- FK `userId` → User (CASCADE)

### Subscription
- `id`: PK (uuid)
- `userId`: UNIQUE (1:1 con User)
- FK `userId` → User (CASCADE delete)

### Article
- `id`: PK (uuid)
- `@@unique([codeId, articleNum])` — un articulo por ley
- `@@index([codeId, hierarchyPath])` — busqueda por arbol
- FK `codeId` → LegalCode (CASCADE) — migration 12
- `embedding`: vector(1536), nullable
- `summary`: TEXT, nullable
- `knowledgePath`: JSONB, nullable
- GIN index on `to_tsvector('spanish', content)` — migration 14

### ArticleRelation
- `id`: PK (uuid)
- `@@unique([sourceArticleId, targetArticleId, relationType, discoveryMethod])`
- `@@index([sourceArticleId])`
- `@@index([targetArticleId])`
- `@@index([discoveryMethod])`
- `@@index([relationType])` — migration 13
- FK sourceArticle, targetArticle → Article (CASCADE)

### UsageEvent
- `@@index([userId, createdAt DESC])`
- FK → User (CASCADE)

### Feedback
- FK → User (CASCADE), Article (SET NULL)

### LegalCode
- `id`: PK (string, e.g. "penal_bc")
- `@@index([jurisdiction])`

### ScrapeRun
- `@@index([codeId, startedAt DESC])`
- `@@index([status])` — migration 13
- `metadata`: JSONB (quality_score, embedding_failures, cross_refs) — migration 25
- FK → LegalCode

### SourceDocument
- `@@unique([legalCodeId, checksum])` — DB-level dedup for concurrent scrapes (migration 25)
- `@@index([fetchedAt DESC])`
- FK → LegalCode (CASCADE), ScrapeRun (CASCADE)

### NotificationFailure
- `@@index([nextRetryAt]) WHERE resolvedAt IS NULL` — pending retry lookup
- FK `codeId` → LegalCode (CASCADE)

### ArticleVersion
- `@@index([articleId, versionNumber DESC])`
- `@@index([scrapeRunId])`
- `@@index([decreeId])`
- FK → Article (CASCADE), ScrapeRun (CASCADE), ReformDecree (optional)

### ReformDecree
- `@@index([codeId, publishDate DESC])`
- FK `codeId` → LegalCode (CASCADE) — migration 12

### DecreeArticle
- `@@unique([decreeId, articleId])`
- `@@index([articleId])`
- FK → ReformDecree (CASCADE), Article (CASCADE)

### Expediente
- `@@index([userId, status])`
- FK → User (CASCADE)

### CaseArticle
- `@@unique([caseId, articleId])`
- FK → Expediente (CASCADE), Article (CASCADE)

### ArticleNote
- `@@index([caseId, articleId])`
- FK → Expediente (CASCADE), Article (CASCADE)
- Doctrine fields: `doctrineAuthor`, `doctrineSource`, `doctrineYear`, `citationType`

### CaseConnection
- `@@unique([caseId, sourceArticleId, targetArticleId])`
- FK → Expediente (CASCADE), Article src/tgt (CASCADE)

### EmbeddingCache
- `queryHash`: PK (SHA-256 hash of `{model}:{query}`)
- `embedding`: vector(1536)

### UserFollow
- `@@unique([userId, codeId, articleId])`
- `@@index([codeId])`
- `@@index([userId])`
- FK → User (CASCADE), LegalCode (CASCADE) — migration 12
- FK → Article (CASCADE, optional)

### Notification
- `@@index([userId, read, createdAt DESC])`
- FK → User (CASCADE)

### UserPreference
- `userId`: UNIQUE (1:1 con User)
- FK → User (CASCADE)

### Jurisprudence
- `registroDigital`: UNIQUE
- `@@index([tipo])`
- `@@index([epoca])`
- `@@index([instancia])`
- `embedding`: vector(1536), nullable

### JurisprudenceVersion
- `@@index([jurisprudenceId])`
- FK → Jurisprudence (CASCADE)

### CidhCase
- `caseName`: UNIQUE
- `@@index([country])`
- `@@index([caseType])`
- `embedding`: vector(1536), nullable

### ArticleJurisprudence
- `@@unique([articleId, jurisprudenceId])`
- `@@index([articleId])`
- `@@index([jurisprudenceId])`
- FK → Article (CASCADE), Jurisprudence (CASCADE)

### ArticleCidh
- `@@unique([articleId, cidhCaseId])`
- `@@index([articleId])`
- `@@index([cidhCaseId])`
- FK → Article (CASCADE), CidhCase (CASCADE)

### PasswordReset
- `id`: PK (uuid)
- `token`: UNIQUE (64-char hex)
- `@@index([token])`
- `@@index([expiresAt])`
- FK `userId` → User (CASCADE)
- `usedAt`: nullable (marks token as consumed)

### LegalTopic
- `slug`: UNIQUE
- `@@index([parentId])`
- FK `parentId` → LegalTopic (self-referential, SET NULL)

### LegalConcept
- `slug`: UNIQUE
- `@@index([topicId])`
- FK → LegalTopic

### LegalGuide
- `slug`: UNIQUE
- FK → LegalTopic

### ConceptArticle
- `@@unique([conceptId, articleId])`
- FK → LegalConcept (CASCADE), Article (CASCADE)

### ConceptJurisprudence
- `@@unique([conceptId, jurisprudenceId])`
- FK → LegalConcept (CASCADE), Jurisprudence (CASCADE)

---

## Migraciones

| # | Directorio | Tipo | Descripcion |
|---|-----------|------|-------------|
| 00 | `00_init` | Schema | Tablas iniciales: users, subscriptions, articles, article_relations, usage_events, feedbacks |
| 01 | `01_scraper_tables` | Schema | legal_codes, scrape_runs — infraestructura de scraping |
| 02 | `02_reform_tracking` | Schema | article_versions, reform_decrees, decree_articles — tracking de reformas |
| 03 | `03_normalize_code_types` | Data | Consolida 17 valores de `code_type` en 5 categorias |
| 04 | `04_embedding_cache` | Schema | Tabla embedding_cache para cache L2 (TTL 24h) |
| 05 | `05_default_expediente` | Schema | Expedientes, case_articles, article_notes, case_connections |
| 06 | `06_general_notes` | Schema | Soporte para notas generales (no solo highlights) |
| 07 | `07_article_summary_knowledge` | Schema | Columnas `summary` TEXT y `knowledge_path` JSONB en articles |
| 08 | `08_reform_alerts` | Schema | user_follows, notifications, user_preferences |
| 09 | `09_jurisprudence` | Schema | jurisprudence, cidh_cases, article_jurisprudence, article_cidh |
| 10 | `10_practice_areas` | Schema | practice_area en legal_codes |
| 11 | `11_password_reset` | Schema | Tabla password_resets (token-based, 1h TTL) |
| 12 | `12_foreign_key_constraints` | Schema | FKs: Article.codeId, ReformDecree.codeId, UserFollow.codeId → LegalCode |
| 13 | `13_missing_indexes` | Schema | Indexes: ScrapeRun.status, ArticleRelation.relationType |
| 14 | `14_fulltext_search` | Schema | GIN index para FTS sobre articles.content (`spanish` config) |
| 15 | `15_data_integrity` | Schema | Additional data integrity constraints |
| 16 | `16_knowledge_graph` | Schema | LegalTopic, LegalConcept, LegalGuide, ConceptArticle, ConceptJurisprudence |
| 17 | `17_doctrine_notes` | Schema | Doctrine citation fields on ArticleNote |
| 18 | `18_email_verification` | Schema | EmailVerification table + emailVerified on User (existing users grandfathered) |
| 19 | `19_source_traceability` | Schema | source_documents table + source_document_id on articles + valid_from/valid_to on versions |
| 20 | `20_operational_hardening` | Schema | embedding_cache TTL index, ArticleVersion.valid_from default, SourceDocument FK cascade |
| 21 | `21_notification_delivery` | Schema | Notification.delivered_at for email tracking |
| 22 | `22_ai_explanations` | Schema | article_explanations cache table |
| 23 | `23_case_arguments` | Schema | case_arguments + argument_sources for litigation workflow |
| 24 | `24_oauth_support` | Schema | User.passwordHash nullable, OAuthAccount table |
| 25 | `25_scraper_hardening` | Schema | Unique index on source_documents(legal_code_id, checksum), notification_failures DLQ table, scrape_runs.metadata JSONB |

**Nota sobre migracion 03**: Es una migracion de datos (UPDATE, no ALTER TABLE). No se aplica automaticamente con `prisma migrate deploy`. Solo necesaria en DBs existentes con valores viejos de `code_type`.

**Nota sobre migracion 18**: Grandfathers usuarios existentes como verificados (`UPDATE users SET email_verified = true`).

---

## pgvector

### Uso
- **Columnas vector**: `articles.embedding`, `embedding_cache.embedding`, `jurisprudence.embedding`, `cidh_cases.embedding`
- **Dimensiones**: 1536 (text-embedding-3-small de OpenAI)
- **Operador**: `<=>` (cosine distance)
- **Score**: `1 - cosine_distance` (0 a 1, threshold >= 0.5)

### Indexado
- **HNSW indexes** en articles, jurisprudence, cidh_cases (`vector_cosine_ops`, m=16, ef_construction=64)
- `run_resilient.sh` drops indexes before bulk load and rebuilds after for performance
- During bulk load, semantic search uses sequential scan (slower but functional)

### Queries
Se ejecutan via `prisma.$queryRaw` / `prisma.$queryRawUnsafe` porque Prisma no soporta tipo `vector` nativamente.

---

## Banderas de datos

### Estado actual de datos (2026-03-13)

| Tabla | Registros | Embeddings | Estado |
|-------|-----------|------------|--------|
| `articles` | 23,365 | 0 | Texto cargado, embeddings pendientes (OPENAI_API_KEY) |
| `articles.summary` | 23,365 | — | Todos NULL, pendiente `generate-summaries.ts` |
| `articles.knowledge_path` | 23,365 | — | Todos NULL, pendiente `generate-summaries.ts` |
| `jurisprudence` | 5,000 | 0 | 5K de ~74K. Scraper expandido, pendiente ejecucion completa |
| `cidh_cases` | 312 | 0 | Datos cargados, embeddings pendientes |
| `article_jurisprudence` | 0 | — | Pendiente `jm-scrape link-juris` (necesita embeddings) |
| `article_cidh` | 0 | — | Pendiente `jm-scrape link-juris` (necesita embeddings) |
| `legal_topics` | 53 | — | 11 areas de practica + 42 subtopics (seeded) |
| `legal_concepts` | 0 | 0 | Pendiente extraccion via GPT-4o-mini |
| `legal_guides` | 0 | — | Pendiente generacion via GPT-4o-mini |

### Integridad referencial

- Todos los FKs usan **CASCADE delete** excepto `Feedback.articleId` (SET NULL) y `LegalTopic.parentId` (SET NULL)
- `UserFollow.articleId` es nullable (permite follow a nivel ley completa)
- `ArticleVersion.decreeId` es nullable (version sin decreto asociado)
- FKs formales en: Article.codeId, ReformDecree.codeId, UserFollow.codeId → LegalCode (migration 12)
