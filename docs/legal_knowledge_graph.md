# Legal Knowledge Graph — Neonomos

> Date: 2026-03-15
> Author: Legal Knowledge Architect
> Scope: Ontology design, relationship modeling, citation networks, and data asset strategy for the Neonomos legal intelligence platform serving Mexican litigators in Baja California.

---

## 1. Legal Entities (Ontology)

### 1.1 Normative Entities

The Mexican legal system has a strict normative hierarchy. Every entity in the system belongs to one level of this pyramid. The hierarchy determines binding force: lower-level norms cannot contradict higher ones, and courts apply them in descending order.

```
NIVEL 1: Constitución Política de los Estados Unidos Mexicanos (CPEUM)
NIVEL 2: Tratados Internacionales (CADH, Pacto Internacional, OIT, etc.)
NIVEL 3: Leyes Federales Constitucionales y Orgánicas
NIVEL 4: Leyes Federales ordinarias y Códigos
NIVEL 5: Reglamentos federales, Leyes estatales, Constituciones estatales
NIVEL 6: Reglamentos estatales, Ordenamientos municipales
NIVEL 7: Normas Oficiales Mexicanas (NOMs)
NIVEL 8: Circulares administrativas, Reglas de Operación
```

**Current system coverage**: Neonomos models Niveles 3-6 primarily. The CPEUM and Tratados (Niveles 1-2) are present as text sources but their normative superiority is not explicitly encoded in the graph. This is a structural gap.

#### Entity: `Norma` (abstract base)

| Attribute | Type | Notes |
|-----------|------|-------|
| `id` | UUID | |
| `nombre` | String | |
| `nivel_normativo` | Enum | 1-8, maps to hierarchy above |
| `jurisdiccion` | Enum | `federal`, `bc_estatal`, `bc_municipal` |
| `tipo_norma` | Enum | `constitucion`, `ley_organica`, `ley`, `codigo`, `reglamento`, `nom`, `circular` |
| `vigente_desde` | Date | First publication date |
| `vigente_hasta` | Date | Abrogation date, NULL if current |
| `diario_oficial` | String | DOF/POBC citation for official publication |

**Current Prisma model**: `LegalCode`. Maps closely but lacks `nivel_normativo`, `vigente_desde`, `vigente_hasta`, and `diario_oficial`. The `codeType` field partially covers `tipo_norma` but is not typed as an enum with legal semantics.

#### Entity: `Articulo`

An article is the atomic unit of normative text. Articles can be numbered (Art. 123), enumerated with Roman numerals (fractions: "fracción I"), or contain sub-elements (incisos: "inciso a)").

| Attribute | Type | Notes |
|-----------|------|-------|
| `id` | UUID | |
| `codeId` | FK → LegalCode | |
| `articleNum` | String | e.g., "123 Bis", "1o.", "2A" |
| `libro` | String | Structural level 1 |
| `titulo` | String | Structural level 2 |
| `capitulo` | String | Structural level 3 |
| `seccion` | String | Structural level 4 — **MISSING** |
| `content` | Text | Full article text |
| `hierarchyPath` | String | Computed: "Libro I > Título II > Capítulo III" |
| `contentHash` | String | SHA-256(book\|title\|chapter\|content) |
| `vigente` | Boolean | Derived from version chain |
| `derogado` | Boolean | Explicitly marked as derogated |
| `transitorio` | Boolean | **MISSING** — transitory articles have different legal force |

**Critical gap**: The system does not distinguish between articles of permanent application and *artículos transitorios*. In Mexican law, transitory articles are legally significant (they establish reform dates, exceptions during transition periods, repeal prior norms) but expire once their purpose is fulfilled. They should be flagged with `es_transitorio = TRUE` and linked to the reform decree that introduced them.

**Critical gap**: No `seccion` level. Some laws (particularly the Código Penal Federal with 400+ articles) use Section as a fourth level below Chapter. Without it, articles in multi-section chapters lose their hierarchical context.

**Current Prisma model**: `Article`. Well-modeled. Missing: `es_transitorio`, `seccion`, explicit `vigente` boolean derived from version chain.

#### Entity: `Fraccion` (sub-article element)

Currently not modeled. Mexican law extensively uses fractions, incisos, and párrafos as named sub-elements of articles that have independent legal meaning and are cited individually (e.g., "Art. 123, fracción XII"). This is relevant for:

- **Labor law**: Art. 123 CPEUM has 31+ fractions, each with distinct constitutional protection.
- **Amparo**: Petitions cite specific fractions of Art. 16 CPEUM.
- **Tax law**: Art. 31 fracción IV CPEUM is the constitutional basis for all taxation.

**Proposed schema extension**:
```sql
-- Not required immediately; add when citation resolution reaches fraction level
CREATE TABLE article_fractions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  fraction_key VARCHAR(20) NOT NULL,  -- "I", "II", "a", "1", etc.
  fraction_type VARCHAR(20) NOT NULL, -- "fraccion", "inciso", "parrafo"
  content TEXT NOT NULL,
  position INT NOT NULL,
  UNIQUE(article_id, fraction_key, fraction_type)
);
```

This is a medium-term investment. It does not block current litigation workflows but is required for precise citation resolution at the amparo level.

### 1.2 Jurisprudential Entities

#### Entity: `Tesis` (jurisprudencia / tesis aislada)

The distinction between *tesis aislada* and *jurisprudencia* is legally fundamental and currently encoded only as a `tipo` string in the `Jurisprudence` model. This distinction determines binding force:

| Tipo | Binding Force | Requirement |
|------|--------------|-------------|
| `Jurisprudencia` | **Obligatoria** — all courts below issuing court must apply it | 5 reiterations (SCJN pleno/salas) or 3 (TCC) or 2 unificaciones |
| `Tesis Aislada` | **Orientadora** — persuasive but not mandatory | Single ruling |
| `Jurisprudencia por Contradicción` | Obligatoria — resolves conflicting tesis | Contradicción de tesis procedure |
| `Jurisprudencia por Sustitución` | Obligatoria — replaces prior jurisprudencia | Sustitución procedure |

**Current model gap**: The `tipo` field is a free-form string. A practicing litigator needs to know immediately whether a tesis is binding or merely persuasive. This should be an enum or a derived boolean `es_obligatoria`.

#### Entity: `Tesis` — Época dimension

Mexican jurisprudence is organized by historical epochs (*épocas*). The current epoch is the **Undécima Época** (since 2021). This is critical because:

- Jurisprudencia from earlier epochs may have been interrupted, superseded, or confirmed by later rulings.
- The SCJN numbering system changed between epochs (e.g., "1a./J. 15/2024 (11a.)" includes the epoch identifier).
- A tesis from the Séptima Época (pre-1995) may not reflect current constitutional interpretation post-reform.

**Current model**: `epoca` field exists as a nullable string. It should be validated against the known 11 epochs and used for temporal filtering in search.

**Proposed schema addition** to `Jurisprudence`:
```prisma
esTesis        Boolean  @default(false) @map("es_tesis_aislada")
esObligatoria  Boolean  @default(false) @map("es_obligatoria")
epochNumber    Int?     @map("epoch_number")  // 1-11
// epoca field already exists but should be normalized
```

#### Entity: `CasoCIDH`

Inter-American Court of Human Rights decisions. These function differently from domestic tesis:

- **Binding force in Mexico**: Since the *Caso Radilla Pacheco* (2009) and constitutional reform of 2011 (Art. 1 CPEUM), CIDH resolutions against Mexico are directly binding on the Mexican state and courts must consider international human rights standards (bloque de constitucionalidad).
- **Convencionalidad control**: Mexican courts must perform *control de convencionalidad* — checking national law against the CADH and CIDH jurisprudence.

**Current model gap**: `CidhCase` has no flag for whether the case was against Mexico specifically (`country` field exists but is not the same as the legal impact on Mexico). Cases against other countries are relevant as jurisprudence of the court but do not carry the same enforcement weight in Mexican proceedings.

**Proposed field addition**:
```prisma
isAgainstMexico    Boolean @default(false) @map("is_against_mexico")
bindingForMexico   Boolean @default(false) @map("binding_for_mexico")
// bindingForMexico = true when: isAgainstMexico OR case establishes CADH interpretation applicable to all states
```

### 1.3 Procedural Entities

The current schema models *expedientes* (case files) but not the procedural structure within them. For Mexican litigators, procedure is inseparable from substance — the procedural law determines which substantive articles apply, in what order, and with what evidentiary requirements.

#### Entity: `ViaProcesal` (currently absent)

The *vía procesal* determines everything about how a litigator uses the substantive law. Key vías in BC practice:

| Vía | Law | Typical articles used |
|-----|-----|----------------------|
| Juicio civil ordinario | CPCC federal / CPCC BC | Art. 1-30, 255-429 |
| Juicio ejecutivo mercantil | Código de Comercio | Art. 1391-1414 |
| Juicio de amparo | Ley de Amparo | Art. 1-20, 107-123 CPEUM |
| Procedimiento laboral individual | Ley Federal del Trabajo | Art. 685-968 |
| Procedimiento administrativo | Ley Federal de Procedimiento Administrativo | |
| Recurso de revisión fiscal | Código Fiscal de la Federación | Art. 116-128 |

**Proposed model** (future spec, not blocking):
```prisma
model ViaProcesal {
  id          String  @id @default(uuid())
  nombre      String
  materia     String  // "civil", "laboral", "penal", "administrativo", "mercantil"
  ordenamiento String // primary law governing the procedure
  articulosClave String[] // key articles for this procedural route
}
```

This would allow the system to suggest relevant procedural articles when a case type is selected in the expediente, and to link `CaseArgument` records to the procedural context they operate within.

#### Entity: `ArgumentoJuridico`

Currently modeled as `CaseArgument` with `argumentType` ∈ {claim, defense, constitutional, procedural}. This is a good starting taxonomy but needs enrichment for Mexican practice:

| Tipo | Description | Typical sources |
|------|-------------|----------------|
| `pretension` | Main claim (demanda) | Sustantive law articles |
| `excepcion` | Defense exception | Procedural + substantive |
| `amparo` | Constitutional challenge | CPEUM Art. 103/107 + Ley de Amparo |
| `incidente` | Interlocutory motion | Procedural law |
| `recurso` | Appeal/review | Procedural law + evidence articles |
| `convenio` | Settlement framework | Civil/commercial law |

The `argumentType` enum should be expanded. Critically, **outcome tracking is missing**: there is no field to record whether the argument was accepted, rejected, or modified by the tribunal. This is the highest-value behavioral signal for predictive argument modeling (see Section 5).

### 1.4 Conceptual Entities

#### Entity: `ConceptoJuridico`

Currently modeled as `LegalConcept` with definition, topic link, and article/jurisprudence connections. The model is structurally correct but has two problems in practice:

1. **Empty**: 0 rows, never populated.
2. **No disambiguation**: Mexican legal terminology has significant regional and jurisdictional variation. "Daño moral" under the Código Civil Federal has a different scope than under the Código Civil de BC. The concept model does not capture this jurisdictional specificity.

**Proposed field addition**:
```prisma
jurisdiccion    String?  // "federal", "bc_estatal", "both"
synonyms        String[] // alternative terms ("daño extrapatrimonial")
antonymConcepts String[] // concept IDs for opposing concepts
```

**Population strategy** — the DATA_MOAT_STRATEGY.md correctly warns against pure AI editorial population. The right approach is **behavioral-first**:

1. Mine search queries that lead to the same article neighborhoods → candidate concepts.
2. Mine `ArticleNote.selectedText` for repeated legal terms → candidate concepts.
3. Use AI to generate definitions for candidates, with human validation before publishing.
4. Link to articles via embedding similarity + co-research behavior (articles researched in the same session).

Do NOT populate `legal_concepts` with 500 AI-generated definitions without behavioral validation. A litigator who reads a wrong or imprecise definition trusts the platform less than if it showed nothing.

---

## 2. Entity Relationships

### 2.1 Normative Relationships

These are structural relationships between norms themselves, independent of any case.

#### DEROGA (Derogation)

When a reform modifies or eliminates an article, this creates a DEROGA relationship. Currently partially modeled via `article_versions` and `reform_decrees`, but the **semantic** content of the derogation is not captured.

```
LegalCode A --[REFORMA]--> LegalCode B  (when a ley modifies another ley's articles)
Article A --[DEROGA]--> Article B       (explicit derogation of prior article)
Article A --[MODIFICA]--> Article B     (same article, new content)
```

**Current gap**: The `ArticleRelation` model captures article-to-article links but `relationType` is a free-form string. The system has no formal DEROGA relationship type. When the LFTR is reformed and Art. 47 is modified, the system detects the content change (new version) but does not know *which decree* caused it or whether it explicitly derogated a prior provision.

The `ReformDecree` → `DecreeArticle` → `Article` chain exists but `changeType` is a free string. It should be an enum:

```prisma
enum DecreeChangeType {
  ADICION      // new article or fraction added
  REFORMA      // content modified
  DEROGACION   // article explicitly derogated (text replaced with "DEROGADO")
  ABROGACION   // entire law repealed
  REUBICACION  // same content, different article number (structural reform)
}
```

#### FUNDAMENTA (Constitutional basis)

Every ordinary law article derives its constitutional basis from one or more CPEUM articles. This relationship is:
- Not currently modeled in the graph.
- Extremely valuable for amparo litigants (who must cite the constitutional basis for every claim).
- Partially derivable from explicit text references ("conforme al artículo 27 Constitucional...").

**Proposed relationship**: A formal `ArticleRelation` with `relationType = 'fundamenta_constitucional'` where `targetArticleId` is a CPEUM article. The cross-reference parser already detects some of these but does not distinguish constitutional from ordinary cross-references.

#### REGLAMENTA (Regulatory relationship)

A reglamento amplifies and develops a ley. This is a law-to-law relationship:
```
Reglamento de la LFT --[REGLAMENTA]--> Ley Federal del Trabajo
```

**Currently absent from the graph.** Should be added to `LegalCode` metadata as a `reglamentaDe` field pointing to the parent law's `codeId`.

### 2.2 Citation Relationships

#### Article → Article

Currently implemented via `ArticleRelation` with four `category` values: `sancion`, `procedimiento`, `definicion`, `dependencia`, `remision`.

**Gaps in current categorization**:

| Missing category | Description | Example |
|-----------------|-------------|---------|
| `fundamenta_constitucional` | Article cites CPEUM as basis | "Con fundamento en el Art. 27 Constitucional..." |
| `supletoriedad` | Law applies subsidiarily to another | "En lo no previsto, se aplicará supletoriamente el CFPC" |
| `remision_a_tratado` | Article references international treaty | "Conforme al Convenio OIT No. 98..." |
| `plazo_procesal` | Reference establishes a procedural deadline | "Dentro de los 15 días previstos en el artículo 120" |

**Current strengths**: The regex-based cross-reference parser is solid — it handles enumerations, ranges, abbreviated forms, and cross-code resolution with aliases. It correctly identifies intra-code vs. cross-code references.

**Improvement**: Add `fundamenta_constitucional` detection to the category patterns:
```python
("fundamenta_constitucional", re.compile(
    r"const(?:ituc(?:ional|i[oó]n)|ituy(?:e|en))|art[ií]culo\s+\d+\s+(?:de\s+la\s+)?[Cc]onstituci[oó]n|cpeum",
    re.IGNORECASE,
))
```

#### Tesis → Article

Currently discovered via embedding cosine similarity with threshold 0.75. This is **methodologically weak** for the following reasons:

1. **Semantic similarity ≠ legal citation**: A tesis about "interés legítimo" may be semantically similar to multiple articles that mention "interés" but legally relevant only to Art. 107 CPEUM fracción I.
2. **Tesis text structure**: The `rubro` (heading) is the most information-dense part — the `texto` contains the legal reasoning but also procedural boilerplate that creates false similarity. The current embedding uses `rubro || '. ' || LEFT(texto, 2000)` which dilutes the signal.
3. **Missing explicit citation extraction**: Most tesis explicitly cite the articles they interpret ("...en términos del artículo 123 fracción VII de la Constitución Federal..."). These explicit citations are the ground-truth links and should be extracted with regex before falling back to semantic similarity.

**Proposed improvement — two-pass linking**:

Pass 1 (regex): Extract explicit article citations from tesis `texto`. These are high-confidence links.
```python
# In juris_linker.py — add before cosine similarity
TESIS_ARTICLE_CITATION = re.compile(
    r"art[ií]culo\s+(\d+[\w\s-]*?)(?:\s+(?:fracción|inciso)\s+[\w]+)?"
    r"\s+(?:de\s+la\s+)?(?:Ley|Código|Constituci[oó]n)\s+([\w\s]+?)(?:[,;.])",
    re.IGNORECASE,
)
```

Pass 2 (semantic): Cosine similarity at 0.75 for links not found via regex. Mark these `discovery_method = 'semantic'`.

Pass 1 links should be stored with `discovery_method = 'regex'` and a higher base `relevance_score` (0.95 vs 0.75).

This distinction already has infrastructure support — `ArticleJurisprudence.discoveryMethod` exists.

#### CIDH Case → Article

Same structural problem as tesis linking. The `fullText` of CIDH cases contains explicit references to CADH articles, CPEUM articles, and domestic law articles. These should be extracted first.

Additionally, CIDH cases follow a predictable structure:
- "Hechos" section: facts (low citation density)
- "Fundamentos de Derecho" section: legal basis (high citation density)
- "Resolutivos" section: operative paragraphs (high relevance)

The embedding is currently computed over the full `fullText` which is heavily diluted by the Hechos section. A better embedding strategy: embed the "Consideraciones" and "Resolutivos" sections separately, or use a `summary` field that focuses on the legal holdings.

### 2.3 Temporal Relationships

#### Article Version Chain

Currently implemented: `ArticleVersion` records with `valid_from`/`valid_to`. This enables point-in-time reconstruction.

**Key query pattern** (not yet exposed in UI or API):
```sql
-- "What did Article 47 LFT say on 2024-01-01?"
SELECT av.content
FROM article_versions av
JOIN articles a ON a.id = av.article_id
WHERE a.code_id = 'ley_federal_del_trabajo'
  AND a.article_num = '47'
  AND av.valid_from <= '2024-01-01'
  AND (av.valid_to IS NULL OR av.valid_to > '2024-01-01');
```

This query is gold for litigators arguing about law that was in effect at the time of a contract, offense, or administrative act. It should be exposed as a first-class API endpoint: `/api/articulos/[id]/historial?fecha=2024-01-01`.

**Gap**: Version records exist but the `decreto` link (`ArticleVersion.decreeId`) is rarely populated. The reform decree is the authoritative source of the effective date. Without it, `valid_from` is the scrape detection date, not the legal effective date.

**Gap**: The system does not track **jurisprudence version chains** fully — `JurisprudenceVersion` exists but there is no `valid_from`/`valid_to` on tesis. Jurisprudence can be interrupted (interrupted jurisprudencia loses binding force), superseded by new jurisprudence on the same topic, or contradict earlier tesis. None of this temporal structure is currently modeled.

**Proposed field additions to `Jurisprudence`**:
```prisma
vigente          Boolean  @default(true)
interrumpida     Boolean  @default(false)
supersedidaPorId String?  @map("superseded_by_id")
// Self-referential: which newer jurisprudencia replaces this one
```

#### Reform Velocity

**Currently not computed** but all raw data exists. Reform velocity measures how frequently a law changes over time — a key signal for litigators who need to know whether their legal research is likely to become stale.

```sql
-- Reform velocity: changes per law per year
SELECT
  lc.id,
  lc.name,
  DATE_TRUNC('year', av.detected_at) AS year,
  COUNT(*) AS changes
FROM article_versions av
JOIN articles a ON a.id = av.article_id
JOIN legal_codes lc ON lc.id = a.code_id
WHERE av.version_number > 1
GROUP BY lc.id, lc.name, year
ORDER BY changes DESC;
```

This is a **materialized view** candidate — compute it weekly after each scrape run and expose via API.

### 2.4 Semantic Relationships

#### Article → Article (semantic similarity)

Currently implemented via `discover_semantic_relations` in `semantic_relations.py`. Uses cosine similarity within the same `code_id`.

**Key gap**: Semantic similarity is computed **only within a single code**. Inter-code semantic similarity is not computed. This means the system cannot identify that Art. 1910 Código Civil Federal (civil liability) is semantically related to Art. 47 LFT (employer termination causes) in the context of wrongful termination cases.

Cross-code semantic similarity is expensive (all-pairs across ~50K articles) but can be computed selectively for high-value cross-code pairs known from practice area knowledge:

```python
HIGH_VALUE_CROSS_CODE_PAIRS = [
    ("ley_federal_del_trabajo", "codigo_civil_federal"),
    ("ley_de_amparo", "constitucion_politica_federal"),
    ("codigo_penal_federal", "codigo_nacional_de_procedimientos_penales"),
    ("ley_federal_de_proteccion_al_consumidor", "codigo_civil_federal"),
]
```

#### Concept → Article, Concept → Jurisprudencia

Currently: `ConceptArticle` and `ConceptJurisprudence` exist but are empty. Both have `discoveryMethod` and `relevance` fields, which is correct infrastructure.

**Population strategy** (behavioral-first, not editorial):

Phase 1 (when 10+ active users): Mine `ArticleNote.selectedText` for recurring legal terms. Terms appearing in >3 distinct users' notes are strong concept candidates.

Phase 2 (when 50+ users): Cluster search queries by their article result neighborhoods using k-means on article embeddings. Each cluster centroid represents a latent concept.

Phase 3 (AI-assisted): For each candidate concept from Phase 1-2, use GPT-4o to generate a definition grounded in the articles it links to. Require a lawyer review before `status = 'published'`.

---

## 3. Knowledge Graph Structure

### 3.1 Node Types

The following node types form the core of the legal knowledge graph. All correspond to existing Prisma models with the proposed additions noted.

| Node Type | Prisma Model | Count | Embeddings | Priority |
|-----------|-------------|-------|-----------|----------|
| `Norma` | `LegalCode` | 481 | No | Existing |
| `Articulo` | `Article` | ~50K | Yes | Existing |
| `Tesis` | `Jurisprudence` | 5K (74K target) | Pending | Existing |
| `CasoCIDH` | `CidhCase` | 312 | Pending | Existing |
| `ConceptoJuridico` | `LegalConcept` | 0 | Pending | Empty |
| `Tema` | `LegalTopic` | 53 | No | Populated |
| `Decreto` | `ReformDecree` | Partial | No | Existing |
| `Expediente` | `Expediente` | User data | No | Existing |
| `Argumento` | `CaseArgument` | User data | No | Existing |

#### Node attributes essential for graph traversal

**`Articulo` node** — add these for graph intelligence:
```prisma
nivelNormativo   Int?     @map("nivel_normativo")     // 1-8
esTransitorio    Boolean  @default(false) @map("es_transitorio")
derogado         Boolean  @default(false)
citationInDegree Int      @default(0) @map("citation_in_degree")  // # of articles that cite this one
citationScore    Float    @default(0.0) @map("citation_score")    // weighted by citing article importance
```

**`Tesis` node** — add:
```prisma
esObligatoria    Boolean  @default(false) @map("es_obligatoria")
epochNumber      Int?     @map("epoch_number")
vigente          Boolean  @default(true)
instanciaRank    Int?     @map("instancia_rank")  // 1=SCJN Pleno, 2=SCJN Sala, 3=TCC
```

### 3.2 Edge Types

Each edge type in the graph corresponds to either an existing junction table or a proposed one.

#### Existing Edge Types

| Edge | Table | Attributes | Quality |
|------|-------|-----------|---------|
| `Articulo -[CITA]-> Articulo` | `article_relations` | type, weight, confidence, category, discoveryMethod | Good — needs `fundamenta_constitucional` category |
| `Tesis -[INTERPRETA]-> Articulo` | `article_jurisprudence` | relevanceScore, discoveryMethod, context | Weak — needs regex pass |
| `CasoCIDH -[APLICA]-> Articulo` | `article_cidh` | relevanceScore, discoveryMethod, context | Weak — needs text extraction |
| `ConceptoJuridico -[DEFINE]-> Articulo` | `concept_articles` | relevance, context, discoveryMethod | Empty |
| `Articulo -[VERSIONA]-> ArticuloVersion` | `article_versions` | valid_from, valid_to, decree | Good — decree link sparse |
| `Norma -[CONTIENE]-> Articulo` | FK article.code_id | | Implicit only |
| `Decreto -[REFORMA]-> Articulo` | `decree_articles` | changeType | changeType needs enum |

#### Proposed New Edge Types

| Edge | Table | Purpose |
|------|-------|---------|
| `Norma -[REGLAMENTA]-> Norma` | `legal_code_relations` | Maps reglamento → ley |
| `Articulo -[FUNDAMENTA_EN]-> Articulo` | `article_relations` with new type | CPEUM article as constitutional basis |
| `Tesis -[SUPERA]-> Tesis` | `jurisprudence_relations` | When newer juris replaces older |
| `Tesis -[CONTRADICE]-> Tesis` | `jurisprudence_relations` | Pre-unification contradicting tesis |
| `Argumento -[CITA]-> Articulo` | `argument_sources` (sourceType='article') | Already exists, used correctly |
| `Argumento -[CITA]-> Tesis` | `argument_sources` (sourceType='jurisprudence') | Already exists |
| `Argumento -[RESULTO]-> Resultado` | New table | **High-value** — outcome annotation |

#### Proposed `jurisprudence_relations` table

```prisma
model JurisprudenceRelation {
  id                String   @id @default(uuid())
  sourceId          String   @map("source_id")
  targetId          String   @map("target_id")
  relationType      String   @map("relation_type")
  // "supera", "contradice", "confirma", "complementa"
  context           String?  @db.Text
  confidence        Float    @default(1.0)
  createdAt         DateTime @default(now()) @map("created_at")

  source  Jurisprudence @relation("SourceJuris", fields: [sourceId], references: [id], onDelete: Cascade)
  target  Jurisprudence @relation("TargetJuris", fields: [targetId], references: [id], onDelete: Cascade)

  @@unique([sourceId, targetId, relationType])
  @@index([sourceId])
  @@index([targetId])
  @@map("jurisprudence_relations")
}
```

#### Proposed `legal_code_relations` table

```prisma
model LegalCodeRelation {
  id             String    @id @default(uuid())
  sourceCodeId   String    @map("source_code_id") @db.VarChar(50)
  targetCodeId   String    @map("target_code_id") @db.VarChar(50)
  relationType   String    @map("relation_type")
  // "reglamenta", "modifica", "supletoria", "especial_sobre_general"
  createdAt      DateTime  @default(now()) @map("created_at")

  sourceCode LegalCode @relation("SourceCode", fields: [sourceCodeId], references: [id])
  targetCode LegalCode @relation("TargetCode", fields: [targetCodeId], references: [id])

  @@unique([sourceCodeId, targetCodeId, relationType])
  @@map("legal_code_relations")
}
```

This enables critical graph queries: "Which laws regulate this article's parent law?" and "What supplementary law applies when this code is silent?"

### 3.3 Implementation Strategy (Prisma/PostgreSQL)

#### Graph Traversal via Materialized Views

PostgreSQL does not have native graph traversal (no Cypher/SPARQL), but WITH RECURSIVE CTE queries provide effective graph traversal for legal citation networks. These are the two most valuable traversal patterns:

**Pattern 1: Citation impact — "all articles that cite article X, transitively"**

```sql
-- Find all articles with citation chains reaching Art. 47 LFT
WITH RECURSIVE citation_chain AS (
  -- Base case: direct citations
  SELECT
    ar.source_article_id AS citing_id,
    1 AS depth,
    ARRAY[ar.source_article_id] AS path
  FROM article_relations ar
  WHERE ar.target_article_id = $target_article_id
    AND ar.relation_type != 'similitud'  -- exclude semantic similarity
  UNION ALL
  -- Recursive: citations of citations
  SELECT
    ar.source_article_id,
    cc.depth + 1,
    cc.path || ar.source_article_id
  FROM article_relations ar
  JOIN citation_chain cc ON ar.target_article_id = cc.citing_id
  WHERE cc.depth < 3  -- max depth to prevent runaway queries
    AND ar.source_article_id != ALL(cc.path)  -- prevent cycles
)
SELECT DISTINCT citing_id, MIN(depth) AS min_depth
FROM citation_chain
GROUP BY citing_id;
```

**Pattern 2: Reform cascade — "all articles affected by a decree"**

```sql
-- Find all articles changed by a decree and their downstream dependents
SELECT
  da.article_id,
  da.change_type,
  COUNT(ar.source_article_id) AS dependent_articles
FROM decree_articles da
LEFT JOIN article_relations ar ON ar.target_article_id = da.article_id
WHERE da.decree_id = $decree_id
GROUP BY da.article_id, da.change_type
ORDER BY dependent_articles DESC;
```

**Pattern 3: Jurisprudence coverage gap — "articles with no linked tesis"**

```sql
-- Find high-citation articles lacking jurisprudence links
SELECT
  a.id,
  a.article_num,
  a.code_id,
  COUNT(DISTINCT ar.source_article_id) AS citation_count,
  COUNT(DISTINCT aj.jurisprudence_id) AS juris_count
FROM articles a
LEFT JOIN article_relations ar ON ar.target_article_id = a.id
LEFT JOIN article_jurisprudence aj ON aj.article_id = a.id
GROUP BY a.id, a.article_num, a.code_id
HAVING COUNT(DISTINCT aj.jurisprudence_id) = 0
ORDER BY citation_count DESC
LIMIT 50;
```

#### Materialized Views for Graph Metrics

Compute and cache graph-level metrics weekly after each scrape run:

```sql
-- Citation influence score (PageRank-equivalent)
-- Stored in articles.citation_score, updated weekly
CREATE MATERIALIZED VIEW article_citation_metrics AS
SELECT
  a.id AS article_id,
  COUNT(DISTINCT ar_in.source_article_id) AS in_degree,
  COUNT(DISTINCT ar_out.target_article_id) AS out_degree,
  COUNT(DISTINCT aj.jurisprudence_id) AS juris_count,
  COUNT(DISTINCT ac.cidh_case_id) AS cidh_count,
  -- Weighted score: in-degree citations weighted by citing article's own score
  -- (simplified PageRank)
  COUNT(DISTINCT ar_in.source_article_id) * 1.0
    + COUNT(DISTINCT aj.jurisprudence_id) * 2.0
    + COUNT(DISTINCT ac.cidh_case_id) * 3.0 AS importance_score
FROM articles a
LEFT JOIN article_relations ar_in ON ar_in.target_article_id = a.id
  AND ar_in.relation_type != 'similitud'
LEFT JOIN article_relations ar_out ON ar_out.source_article_id = a.id
LEFT JOIN article_jurisprudence aj ON aj.article_id = a.id
LEFT JOIN article_cidh ac ON ac.article_id = a.id
GROUP BY a.id;

CREATE UNIQUE INDEX ON article_citation_metrics(article_id);
```

#### Hybrid Storage Strategy

The existing relational + pgvector architecture is the right approach. External graph databases (Neo4j, etc.) are not needed at this scale.

| Query type | Strategy | Why |
|-----------|---------|-----|
| Article text search | pgvector ANN + tsvector FTS | Already implemented |
| Direct citation lookup | Relational JOIN | O(1) with indexes |
| Citation chain traversal | WITH RECURSIVE CTE | Depth ≤ 4 is fast |
| Similar articles | pgvector HNSW | Already implemented |
| Graph metrics (PageRank) | Materialized view, weekly refresh | Tolerable stale data |
| Concept clustering | pgvector k-means via pg_ml or Python | Offline batch job |
| Time-series reform analysis | Time-bounded JOINs on article_versions | Fast with index on valid_from |

---

## 4. Citation Networks

### 4.1 Legislative Citations

#### Current State Assessment

The cross-reference parser is the most technically mature component of the knowledge graph. It correctly handles:
- Single references: "el artículo 47"
- Abbreviated: "art. 123"
- Enumerations: "artículos 150, 167, 169, 199 Bis, 289 y 302"
- Ranges: implicit via enumeration parsing
- Cross-code with aliases: "del Código Penal" → `codigo_penal_federal`
- Category classification: sancion, procedimiento, definicion, dependencia, remision

#### Gaps in Legislative Citation Coverage

**Gap 1: Constitutional basis citations not distinguished**

The most important citation type for a litigator — citing the CPEUM as the constitutional foundation — falls through as `remision` by default. Add `fundamenta_constitucional` to `CATEGORY_PATTERNS`.

**Gap 2: Cross-code aliases incomplete**

Current aliases cover only 6 codes. Missing important ones for BC practice:
```python
_CROSS_CODE_ALIASES = {
    # ... existing entries ...
    "codigo_de_procedimientos_civiles": "codigo_de_procedimientos_civiles_bc",  # BC state
    "ley_del_trabajo": "ley_federal_del_trabajo",
    "ley_de_amparo": "ley_de_amparo",
    "ley_federal_de_procedimiento_administrativo": "ley_federal_de_procedimiento_administrativo",
    "ley_federal_del_trabajo": "ley_federal_del_trabajo",
    "codigo_de_procedimientos_penales": "codigo_nacional_de_procedimientos_penales",
}
```

**Gap 3: Supletoriedad references not captured**

"Supletoriedad" (subsidiarity) is a fundamental concept in Mexican law: when Law A is silent, Law B applies supplementarily. These are typically stated as "En lo no previsto por esta Ley, se aplicará supletoriamente el Código Civil Federal." This is a cross-code structural relationship that should be a `LegalCodeRelation` of type `supletoria`, not just a cross-reference in article text.

**Gap 4: Transitory article references**

When an article's text is "DEROGADO" or "Se deroga el artículo 47 de la presente Ley", these represent explicit derogation relationships. The current parser would not correctly handle these since they reference the article being modified, not a citation in the usual sense. Add a derogation detector:
```python
DEROGATION_PATTERN = re.compile(
    r"se\s+(?:deroga|abroga)\s+(?:el\s+)?art[ií]culo\s+(\d+[\w\s]*)",
    re.IGNORECASE,
)
```

#### Citation Network Density Expectations

Based on the laws in scope:

| Law | Expected cross-refs | Importance |
|-----|--------------------|---------:|
| Ley Federal del Trabajo | ~800 | Very high — labor is #1 practice area in BC |
| Código Penal Federal | ~1,200 | High |
| CPEUM | ~300 (as target) | Very high — most important target |
| Ley de Amparo | ~400 | High |
| Código Civil Federal | ~600 | High |
| Leyes BC | ~200 total | Medium |

### 4.2 Jurisprudential Citations

#### Tesis Citation Patterns

Mexican jurisprudence follows a structured internal citation format. When a new tesis is issued, it typically cites:
1. The article being interpreted (this is what `article_jurisprudence` captures)
2. Prior tesis on the same topic (creates tesis-to-tesis citation network)
3. The contradicción de tesis number (if the tesis resolved a contradiction)

**Current gap**: No tesis-to-tesis citation network. The `JurisprudenceRelation` table proposed above would enable this.

**Extracting tesis-to-tesis citations from `precedentes` field**: The `Jurisprudence.precedentes` field contains the procedural history — this often lists prior tesis that were contradicted, confirmed, or superseded. This is machine-readable text that could be parsed to populate `jurisprudence_relations`.

```python
# Extract prior tesis registry numbers from precedentes text
TESIS_REGISTRY_PATTERN = re.compile(
    r"(?:Registro\s+(?:digital|núm\.?):\s*|REGISTRO:\s*)(\d+)",
    re.IGNORECASE,
)
TESIS_NUM_PATTERN = re.compile(
    r"\b(\d+[ao]?\./J\.\s*\d+/\d{4}(?:\s*\(\d+[ao]?\.\))?)\b",
    re.IGNORECASE,
)
```

#### Binding Force Network

The binding force of jurisprudencia creates an implicit authority hierarchy in citations. When building arguments, a litigator should preferentially cite:

1. SCJN Pleno jurisprudencia (highest authority)
2. SCJN Salas jurisprudencia
3. Tribunales Colegiados de Circuito (TCC) jurisprudencia (binding in their circuit)
4. SCJN Pleno tesis aislada
5. SCJN Salas tesis aislada
6. TCC tesis aislada

This ranking should be encoded as `Jurisprudence.instanciaRank` (1-6) to enable the argument builder to automatically prioritize higher-authority sources.

### 4.3 Cross-domain Citations

#### The Convencionalidad Layer

The most underutilized dimension in the current system is the CIDH → domestic law citation network. Mexican courts since 2011 must perform control de convencionalidad, meaning they must consider CIDH jurisprudence when interpreting domestic law.

**Practical example**: An argument about arbitrary detention should cite:
1. Art. 16 CPEUM (domestic constitutional basis)
2. Art. 7 CADH (international treaty basis)
3. CIDH case: *Cabrera García y Montiel Flores vs. México* (2010, binding on Mexico)
4. SCJN tesis applying the CIDH standard in the Mexican context

Currently, the system cannot build this cross-domain chain. The CIDH cases are linked to articles by embedding similarity but:
- The CADH articles are not in the database as articles
- The link between CADH articles and CPEUM articles is not modeled
- The link between CIDH cases and the tesis they generated in Mexico is not modeled

**Proposed addition**: The 82 articles of the CADH (Convención Americana sobre Derechos Humanos) should be added as a separate `LegalCode` entry with `jurisdiction = 'internacional'`. This would allow the full citation chain to be built.

#### Practice-Area Citation Clusters

The most valuable segmentation for a litigation platform is by practice area. The citation networks look different within each:

| Practice Area | Characteristic citation pattern |
|--------------|--------------------------------|
| **Laboral** | LFT ↔ CPEUM Art. 123 ↔ Convenios OIT ↔ LFT tesis TCC |
| **Amparo** | Ley de Amparo ↔ CPEUM Art. 103/107 ↔ SCJN Pleno tesis |
| **Penal** | CPF ↔ CNPP ↔ CPEUM Art. 16/20 ↔ CADH Art. 7-9 |
| **Civil/Familia** | CCF ↔ CPEUM Art. 4 ↔ CADH Art. 17-19 ↔ SCJN tesis |
| **Administrativo** | LFPA ↔ CFF ↔ CPEUM Art. 14/16 ↔ TCC tesis |
| **Mercantil** | Código de Comercio ↔ LGSM ↔ CCF (supletorio) |

The `UserPreference.practiceAreas` field combined with `UsageEvent` data will eventually reveal which citation patterns are actually used by practitioners vs. which are theoretically correct.

### 4.4 Citation Metrics

#### Proposed Metrics (all computable from existing data once populated)

**Article-level metrics**:

| Metric | SQL computation | Value for litigator |
|--------|----------------|---------------------|
| `citation_in_degree` | COUNT of `article_relations` where target = article | Identifies "pivotal" articles that many others depend on |
| `citation_out_degree` | COUNT of `article_relations` where source = article | Identifies articles with broad procedural scope |
| `juris_density` | COUNT of linked tesis / citation in-degree | Articles with many citations but few tesis are underinterpreted |
| `reform_velocity` | COUNT of versions / years active | High-velocity articles = research may go stale |
| `cidh_relevance` | MAX(article_cidh.relevance_score) | Convencionalidad importance |

**Law-level metrics**:

| Metric | Computation | Value |
|--------|-------------|-------|
| `inter_code_citations` | Cross-code article_relations count | Measures how "connected" a law is to others |
| `reform_frequency` | COUNT(reform_decrees) / years | Predicts future reform probability |
| `juris_coverage` | % of articles with ≥1 linked tesis | Data completeness indicator |

**Network-level metrics** (require periodic batch computation):

| Metric | Method | Value |
|--------|--------|-------|
| PageRank per article | Power iteration over citation graph | Overall legal importance |
| Community detection | Louvain algorithm on citation edges | Reveals natural law "clusters" |
| Temporal citation drift | Compare citation patterns pre/post major reforms | Measures reform impact |

---

## 5. Future Data Assets

### 5.1 Computed Assets

#### Article Importance Score (citation PageRank)

**What**: A continuous score (0-1) for each article reflecting its importance in the legal citation network, weighted by the importance of citing articles. Similar to academic citation impact.

**How to compute**:
```sql
-- Simplified PageRank using materialized view
-- Full PageRank requires iterative computation (Python batch job)
-- Materialized approximation sufficient for ranking
SELECT
  a.id,
  (in_degree * 1.0 + juris_count * 2.5 + cidh_count * 4.0) /
  (SELECT MAX(in_degree * 1.0 + juris_count * 2.5 + cidh_count * 4.0)
   FROM article_citation_metrics) AS importance_score
FROM article_citation_metrics acm
JOIN articles a ON a.id = acm.article_id;
```

**Storage**: `articles.citationScore` (Float, updated weekly via scrape cron).

**Value for litigators**: Search results ranked by importance score, not just embedding similarity. Enables "most important articles in labor law" as a feature.

#### Jurisprudence Coverage Gap Index

**What**: For each article, what fraction of its sub-topics have interpretive jurisprudencia? An article with high citation importance but low jurisprudence coverage represents a research opportunity.

**How**: Computed as `juris_count / max(1, citation_in_degree)`. Articles with score < 0.1 and high citation importance are flagged as "jurisprudence gaps."

**Value**: Alerts lawyers that their target article has limited interpretive precedent — they may need to build novel arguments rather than citing existing jurisprudence.

#### Reform Impact Score

**What**: When a reform is detected, which other articles are affected downstream (via citation chains)?

**How**: After each scrape run that detects a change, execute the cascade query (Pattern 2 in Section 3.3) and store the affected article count and list in the `ReformDecree` record.

```prisma
// Add to ReformDecree
cascadeImpact    Json?    @map("cascade_impact")
// { "directArticles": ["id1","id2"], "transitiveCount": 47, "practiceAreas": ["laboral","civil"] }
```

**Value**: The notification sent to users who follow a law can say "This reform directly affects 8 articles and has downstream impact on 47 additional articles across your followed practice areas." This transforms reform alerts from "law changed" to "here is what changed and why it matters to you."

### 5.2 Temporal Assets

#### Article Text Snapshots

**Current state**: The `article_versions` table with `valid_from`/`valid_to` is the correct foundation.

**What is still missing**:
1. The `decreeId` link is rarely populated, so `valid_from` is the scrape detection date, not the legal effective date. Build a DOF scraper to backfill `reform_decrees.publish_date` and `effective_date`.
2. No API endpoint to query article text at a specific date. Add: `GET /api/articulos/[id]/texto?fecha=2024-01-01`.
3. No diff display between versions. The `changedFields` JSON in `ArticleVersion` is populated but no UI shows the diff.

**The temporal moat**: By 2027, Neonomos will have 2+ years of weekly snapshots. A competitor starting today would have current text only. This is irreversible — the data cannot be reconstructed from current sources.

#### Legislative Timeline

A materialized timeline view per law:

```sql
CREATE MATERIALIZED VIEW law_reform_timeline AS
SELECT
  lc.id AS code_id,
  lc.name,
  rd.publish_date,
  rd.decree_number,
  COUNT(DISTINCT da.article_id) AS articles_affected,
  ARRAY_AGG(da.change_type) AS change_types
FROM legal_codes lc
JOIN reform_decrees rd ON rd.code_id = lc.id
JOIN decree_articles da ON da.decree_id = rd.id
GROUP BY lc.id, lc.name, rd.id, rd.publish_date, rd.decree_number
ORDER BY rd.publish_date DESC;
```

This powers a "reform history" view for any law — a highly requested feature by lawyers managing multi-year disputes where the applicable law changed during the dispute.

#### Temporal Jurisprudence Validity

When an article is reformed, existing jurisprudencia that interprets the prior text may become obsolete. This creates a temporal validity problem: a tesis valid before 2023 may not apply to the post-2023 version of the article.

**Detection rule**: If `ArticleVersion.valid_from` > `ArticleJurisprudence.createdAt`, the jurisprudence link was established against an older version of the article. Flag these links with:

```prisma
// Add to ArticleJurisprudence
articleVersionId  String?  @map("article_version_id")
// Which version of the article this link was established against
mayBeObsolete     Boolean  @default(false) @map("may_be_obsolete")
```

This is a **uniquely valuable signal** — no legal database currently flags which jurisprudence may have been rendered obsolete by legislative reform.

### 5.3 Semantic Assets

#### Practice-Area Article Embeddings

**Current**: All article embeddings are generated from the same OpenAI model using raw article text. This creates a single embedding space that conflates different types of legal similarity.

**Proposed enhancement**: Generate **practice-area-conditioned summaries** for articles in each practice area using the AI explanation system, then embed those summaries. This creates a more discriminative embedding space for lawyers in each specialization.

For example, Art. 1910 CCF (civil liability) has different legal relevance in:
- Labor practice (liability for wrongful termination)
- Civil practice (tort liability in contracts)
- Administrative practice (state liability)

The same article, conditioned on the practice area context, should produce different embeddings that cluster with different neighbor articles.

**Implementation**: Add a practice-area-specific summary to `articles.knowledgePath` (already a JSON field):

```json
{
  "laboral": "Aplicación en despido injustificado: fundamento para reclamar daños y perjuicios adicionales...",
  "civil": "Responsabilidad civil extracontractual: establece el principio general de reparación del daño...",
  "constitucional": "Base para el derecho a la reparación integral reconocido por la CIDH..."
}
```

#### Legal Argument Fingerprints

**What**: A dense vector representation of a legal argument, computed over the combination of its cited articles and tesis. Two arguments with similar fingerprints address the same legal issue, even if worded differently.

**How**: Compute as the centroid of embeddings of all cited articles and tesis in `argument_sources`. This enables:
- Clustering arguments by legal issue
- Finding prior successful arguments for the same legal issue
- Detecting when a new argument repeats an existing (perhaps failed) one

**Storage**: `case_arguments.embedding` (not currently in schema).

### 5.4 Moat Assessment

The following table assesses the competitive defensibility of each proposed data asset:

| Asset | Build cost | Lead time to replicate | Value to litigator | Moat rating |
|-------|-----------|----------------------|-------------------|------------|
| Article-jurisprudence relevance graph (behavioral) | Medium | 18+ months | Very high | **A** |
| Temporal article snapshots (weekly scrape) | Low — already building | 24+ months (irreversible) | High | **A** |
| Practice-area citation networks | Medium | 12+ months | High | **B** |
| Structured argument corpus with outcomes | High | 24+ months | Very high | **A** |
| Citation importance scores | Low (SQL) | 1 week | Medium | **C** — easily replicated |
| Jurisprudence obsolescence flags | Low (SQL logic) | 1 week | High | **B** — novel signal |
| Article fraction-level models | High | 6 months | Medium | **C** |
| Cross-domain CIDH citation chains | Medium | 6 months | High for human rights practice | **B** |
| Practice-area-conditioned embeddings | Medium | 3 months | Medium | **C** |

**Moat A** = behavioral data + time-based, non-replicable.
**Moat B** = structural insight that competitors could match but haven't yet.
**Moat C** = reproducible with same inputs, value is in UX integration not data uniqueness.

#### Priority sequence for moat construction

**Immediate (0-3 months)**:
1. Execute full scrape + embeddings + link-juris run → populate article-jurisprudence graph (seeds Moat A).
2. Instrument `juris_click` events properly → begin behavioral refinement of Moat A.
3. Populate `ArticleVersion.decreeId` from DOF records → seeds temporal Moat A.
4. Add `es_obligatoria` / `instanciaRank` to `Jurisprudence` → enables argument builder to prioritize binding precedent.

**Short-term (3-6 months)**:
5. Add `jurisprudence_relations` table + parser for tesis-to-tesis citations from `precedentes` field.
6. Implement citation impact score (materialized view) → enables importance-ranked search.
7. Add jurisprudence obsolescence detection → novel signal no competitor offers.
8. Build `ViaProcesal` entity to ground arguments in procedural context.

**Medium-term (6-12 months)**:
9. Add CADH articles as a legal code → enables full convencionalidad citation chains.
10. Practice-area-conditioned embeddings → better search relevance per specialty.
11. Populate `LegalConcept` via behavioral mining (Phase 1) → begins knowledge graph.
12. Argument outcome tracking → begins Moat A for argument corpus.

---

## Appendix A: Schema Extensions Required

The following Prisma schema additions are proposed in priority order. All are additive (no breaking changes to existing models).

### Priority 1: High immediate value, low complexity

```prisma
// Add to Jurisprudence
esObligatoria    Boolean  @default(false) @map("es_obligatoria")
epochNumber      Int?     @map("epoch_number")
vigente          Boolean  @default(true)
instanciaRank    Int?     @map("instancia_rank")

// Add to CidhCase
isAgainstMexico   Boolean @default(false) @map("is_against_mexico")
bindingForMexico  Boolean @default(false) @map("binding_for_mexico")

// Add to Article
esTransitorio    Boolean  @default(false) @map("es_transitorio")
derogado         Boolean  @default(false)

// Add to DecreeArticle
changeTypeEnum   String   @map("change_type_enum") @db.VarChar(20)
// ADICION | REFORMA | DEROGACION | ABROGACION | REUBICACION
```

### Priority 2: Citation network enrichment

```prisma
// New model
model JurisprudenceRelation {
  id           String   @id @default(uuid())
  sourceId     String   @map("source_id")
  targetId     String   @map("target_id")
  relationType String   @map("relation_type")
  context      String?  @db.Text
  confidence   Float    @default(1.0)
  createdAt    DateTime @default(now()) @map("created_at")

  source Jurisprudence @relation("SourceJuris", fields: [sourceId], references: [id], onDelete: Cascade)
  target Jurisprudence @relation("TargetJuris", fields: [targetId], references: [id], onDelete: Cascade)

  @@unique([sourceId, targetId, relationType])
  @@index([sourceId])
  @@index([targetId])
  @@map("jurisprudence_relations")
}

// New model
model LegalCodeRelation {
  id             String   @id @default(uuid())
  sourceCodeId   String   @map("source_code_id") @db.VarChar(50)
  targetCodeId   String   @map("target_code_id") @db.VarChar(50)
  relationType   String   @map("relation_type")
  createdAt      DateTime @default(now()) @map("created_at")

  sourceCode LegalCode @relation("SourceCode", fields: [sourceCodeId], references: [id])
  targetCode LegalCode @relation("TargetCode", fields: [targetCodeId], references: [id])

  @@unique([sourceCodeId, targetCodeId, relationType])
  @@map("legal_code_relations")
}
```

### Priority 3: Argument outcome tracking (highest moat value)

```prisma
// Add to CaseArgument
outcomeType      String?  @map("outcome_type") @db.VarChar(30)
// "aceptado", "rechazado", "modificado", "no_resuelto"
outcomeDate      DateTime? @map("outcome_date") @db.Date
outcomeNotes     String?   @map("outcome_notes") @db.Text

// New model — links outcome to the argument
model ArgumentOutcome {
  id           String   @id @default(uuid())
  argumentId   String   @map("argument_id")
  outcomeType  String   @map("outcome_type") @db.VarChar(30)
  outcomeDate  DateTime @map("outcome_date") @db.Date
  notes        String?  @db.Text
  confidence   Float    @default(1.0)
  createdAt    DateTime @default(now()) @map("created_at")

  argument CaseArgument @relation(fields: [argumentId], references: [id], onDelete: Cascade)

  @@index([argumentId])
  @@map("argument_outcomes")
}
```

---

## Appendix B: Cross-reference Parser Improvements

The following additions to `scraper/src/parsers/cross_references.py` address the gaps identified in Section 4.1:

```python
# Add to CATEGORY_PATTERNS
("fundamenta_constitucional", re.compile(
    r"const(?:ituci[oó]n|itucional)|art[ií]culo\s+\d+\s+(?:de\s+la\s+)?[Cc]onstituci[oó]n",
    re.IGNORECASE,
)),
("supletoriedad", re.compile(
    r"supletoria(?:mente)?|en\s+lo\s+no\s+previsto|a\s+falta\s+de\s+disposici[oó]n",
    re.IGNORECASE,
)),
("derogacion", re.compile(
    r"se\s+deroga|queda\s+derogado|derogado\s+por|abrogado\s+por",
    re.IGNORECASE,
)),

# Add to _CROSS_CODE_ALIASES
"codigo_de_procedimientos_civiles": "codigo_de_procedimientos_civiles_bc",  # BC state-specific
"ley_del_amparo": "ley_de_amparo",
"ley_del_trabajo": "ley_federal_del_trabajo",
"codigo_de_procedimientos_penales": "codigo_nacional_de_procedimientos_penales",
"ley_de_amparo": "ley_de_amparo",
```

---

## Appendix C: Queries for Knowledge Graph Population Assessment

Run these queries periodically to measure knowledge graph completeness:

```sql
-- Coverage: % of articles with at least 1 jurisprudence link
SELECT
  COUNT(*) FILTER (WHERE juris_linked) * 100.0 / COUNT(*) AS juris_coverage_pct
FROM (
  SELECT a.id, COUNT(aj.jurisprudence_id) > 0 AS juris_linked
  FROM articles a
  LEFT JOIN article_jurisprudence aj ON aj.article_id = a.id
  GROUP BY a.id
) t;

-- Coverage: % of jurisprudence with embeddings
SELECT
  COUNT(*) FILTER (WHERE embedding IS NOT NULL) * 100.0 / COUNT(*) AS emb_pct
FROM jurisprudence;

-- Citation network density per code
SELECT
  lc.id,
  lc.name,
  COUNT(DISTINCT a.id) AS article_count,
  COUNT(DISTINCT ar.id) AS relation_count,
  COUNT(DISTINCT ar.id) * 1.0 / NULLIF(COUNT(DISTINCT a.id), 0) AS relations_per_article
FROM legal_codes lc
JOIN articles a ON a.code_id = lc.id
LEFT JOIN article_relations ar ON ar.source_article_id = a.id
  AND ar.relation_type != 'similitud'
GROUP BY lc.id, lc.name
ORDER BY relations_per_article DESC;

-- Top 20 most-cited articles (by other articles)
SELECT
  a.article_num,
  lc.name AS code_name,
  COUNT(DISTINCT ar.source_article_id) AS citing_articles,
  COUNT(DISTINCT aj.jurisprudence_id) AS linked_juris
FROM articles a
JOIN legal_codes lc ON lc.id = a.code_id
LEFT JOIN article_relations ar ON ar.target_article_id = a.id
  AND ar.relation_type != 'similitud'
LEFT JOIN article_jurisprudence aj ON aj.article_id = a.id
GROUP BY a.id, a.article_num, lc.name
ORDER BY citing_articles DESC
LIMIT 20;
```
