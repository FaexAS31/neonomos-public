// Knowledge Graph types (Spec 010)

export interface LegalConceptSummary {
  id: string;
  name: string;
  slug: string;
  definition: string;
  practiceArea: string | null;
  sourceCount: number;
  topicName: string | null;
  topicSlug: string | null;
}

export interface ConceptArticleLink {
  id: string;
  articleNum: string;
  codeId: string;
  codeName: string;
  relevance: number;
  snippet: string;
}

export interface ConceptJurisprudenceLink {
  id: string;
  rubro: string;
  tipo: string;
  relevance: number;
}

export interface LegalConceptDetail extends LegalConceptSummary {
  topic: { id: string; name: string; slug: string } | null;
  articles: ConceptArticleLink[];
  jurisprudence: ConceptJurisprudenceLink[];
  relatedConcepts: { id: string; name: string; slug: string }[];
}

export interface LegalTopicNode {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  practiceArea: string;
  depth: number;
  conceptCount: number;
  articleCount: number;
  children: LegalTopicNode[];
}

export interface GuideSection {
  title: string;
  content: string;
  articleRefs: string[];
}

export interface LegalGuideData {
  id: string;
  title: string;
  slug: string;
  content: string;
  sections: GuideSection[];
  topic: { id: string; name: string; slug: string; practiceArea: string };
  articleCount: number;
  status: string;
}
