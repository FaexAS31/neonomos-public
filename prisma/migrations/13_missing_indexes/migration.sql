-- Migration 13: Add missing indexes identified in audit
-- ScrapeRun.status: used in status queries, no index
-- ArticleRelation.relationType: frequently filtered, no index

CREATE INDEX idx_scrape_runs_status ON scrape_runs(status);
CREATE INDEX idx_article_relations_relation_type ON article_relations(relation_type);
