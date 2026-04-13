// Knowledge Graph types
export type {
  LegalConceptSummary,
  LegalConceptDetail,
  ConceptArticleLink,
  ConceptJurisprudenceLink,
  LegalTopicNode,
  LegalGuideData,
  GuideSection,
} from "./knowledge";

// Document taxonomy categories
export type DocumentCategory = "codigo" | "constitucion" | "ley" | "organica" | "reglamento";

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  codigo: "Códigos",
  constitucion: "Constituciones",
  ley: "Leyes",
  organica: "Leyes Orgánicas",
  reglamento: "Reglamentos",
};

export const DOCUMENT_CATEGORY_ORDER: DocumentCategory[] = [
  "codigo",
  "constitucion",
  "ley",
  "organica",
  "reglamento",
];

// Article hierarchy structure for the tree navigation
export interface HierarchyNode {
  id: string;
  label: string;
  type: "book" | "title" | "chapter" | "article";
  articleId?: string;
  hasRelations?: boolean;
  children?: HierarchyNode[];
}

// Knowledge path types for guided learning
export interface LegalRequirement {
  element: string;
  explanation: string;
}

export interface CaseInterpretation {
  title: string;
  reference: string;
  summary: string;
  sourceUrl: string | null;
}

export interface KnowledgePath {
  coreConcept: string | null;
  legalRequirements: LegalRequirement[];
  caseInterpretations: CaseInterpretation[];
  jurisprudentialMeaning: string | null;
}

// Article with full details
export interface ArticleDetail {
  id: string;
  codeId: string;
  book: string;
  title: string;
  chapter: string;
  articleNum: string;
  content: string;
  hierarchyPath: string;
  lastUpdated: string | null;
  relations: ArticleRelation[];
  versionCount: number;
  lastReformDate: string | null;
  lastReformDecree: { number: string | null; description: string | null } | null;
  vigencyStatus: "vigente" | "reformado_reciente" | "sin_reformas";
  summary: string | null;
  knowledgePath: KnowledgePath | null;
  jurisprudence?: ArticleJurisprudenceData;
  sourceUrl: string | null;
  sourcePageNum: number | null;
  verificationStatus: "verified" | "unverified" | "stale" | "mismatch";
  lastVerifiedAt: string | null;
  hasSourceDocument: boolean;
}

// Relation between articles
export interface ArticleRelation {
  id: string;
  targetArticleId: string;
  targetArticleNum: string;
  relationType: string;
  context: string | null;
  direction: "outgoing" | "incoming";
  snippet?: string;
}

// Search result
export interface SearchResult {
  id: string;
  articleNum: string;
  title: string;
  chapter: string;
  book: string;
  content: string;
  hierarchyPath: string;
  relevance: number;
  codeId: string;
  codeName: string;
  jurisdiction: string;
}

// Expediente (case workspace)
export interface ExpedienteData {
  id: string;
  name: string;
  description: string | null;
  status: "active" | "archived";
  isDefault: boolean;
  articleCount: number;
  noteCount: number;
  createdAt: string;
}

// Article note (highlight + annotation, general, or doctrine citation)
export interface ArticleNoteData {
  id: string;
  noteType: "highlight" | "general" | "doctrine";
  selectedText: string | null;
  startOffset: number | null;
  endOffset: number | null;
  noteContent: string;
  color: string;
  doctrineAuthor: string | null;
  doctrineWork: string | null;
  doctrinePage: string | null;
  createdAt: string;
}

// Personal connection between articles
export interface CaseConnectionData {
  id: string;
  sourceArticleId: string;
  sourceArticleNum: string;
  targetArticleId: string;
  targetArticleNum: string;
  note: string | null;
}

// Jurisprudence types
export interface TesisListItem {
  id: string;
  registroDigital: string;
  tipo: string;
  epoca: string | null;
  instancia: string | null;
  materia: string[];
  tesisNum: string | null;
  rubro: string;
  sourceUrl: string | null;
  scrapedAt: string;
}

export interface TesisDetail extends TesisListItem {
  texto: string;
  precedentes: string | null;
}

export interface CidhCaseListItem {
  id: string;
  caseName: string;
  caseNumber: string | null;
  country: string | null;
  decisionDate: string | null;
  caseType: string | null;
  summary: string | null;
  sourceUrl: string | null;
  scrapedAt: string;
}

export interface CidhCaseDetail extends CidhCaseListItem {
  fullText: string;
}

// Linked jurisprudence for article view
export interface LinkedTesis {
  id: string;
  registroDigital: string;
  tipo: string;
  epoca: string | null;
  instancia: string | null;
  rubro: string;
  relevanceScore: number;
}

export interface LinkedCidhCase {
  id: string;
  caseName: string;
  country: string | null;
  caseType: string | null;
  relevanceScore: number;
}

export interface ArticleJurisprudenceData {
  tesis: LinkedTesis[];
  cidh: LinkedCidhCase[];
}

// Case argument
export interface CaseArgumentData {
  id: string;
  title: string;
  argumentType: string;
  position: number;
  content: string;
  status: string;
  createdAt: string;
  updatedAt: string;
  sources: ArgumentSourceData[];
}

export interface ArgumentSourceData {
  id: string;
  sourceType: string;
  sourceId: string;
  excerpt: string | null;
  position: number;
}

// User session
export interface UserSession {
  id: string;
  email: string;
  trialEndsAt: string;
  subscriptionStatus: "trialing" | "active" | "past_due" | "canceled" | "expired";
}
