"""
Shared fixtures for integration tests that hit real PostgreSQL + pgvector.

Requires: docker compose -f docker-compose.test.yml up -d
Database: postgresql://test:test@localhost:5433/juridicomotor_test

Usage: pytest tests/integration/ -v
"""

import asyncio
import os

import psycopg
import pytest
import pytest_asyncio

TEST_DB_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql://test:test@localhost:5433/juridicomotor_test",
)


def _db_available() -> bool:
    """Check if the test database is reachable (sync, for collection time)."""
    import socket
    try:
        sock = socket.create_connection(("localhost", 5433), timeout=1)
        sock.close()
        return True
    except (ConnectionRefusedError, OSError, socket.timeout):
        return False


# Auto-skip all integration tests if DB is not available
if not _db_available():
    pytest.skip(
        "PostgreSQL test DB not available (run: docker compose -f docker-compose.test.yml up -d)",
        allow_module_level=True,
    )

# DDL to create the minimal schema needed for integration tests.
# Subset of the full Prisma schema — only tables touched by the scraper.
SCHEMA_DDL = """
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE TABLE IF NOT EXISTS legal_codes (
    id VARCHAR(50) PRIMARY KEY,
    name TEXT NOT NULL,
    jurisdiction TEXT NOT NULL,
    code_type TEXT NOT NULL,
    source_url TEXT NOT NULL,
    article_count INT DEFAULT 0,
    last_scraped_at TIMESTAMPTZ,
    last_changed_at TIMESTAMPTZ,
    is_active BOOLEAN DEFAULT TRUE,
    metadata JSONB,
    source_priority INT DEFAULT 1,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS scrape_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id VARCHAR(50) REFERENCES legal_codes(id),
    status TEXT DEFAULT 'running',
    source TEXT NOT NULL,
    articles_found INT DEFAULT 0,
    articles_inserted INT DEFAULT 0,
    articles_updated INT DEFAULT 0,
    articles_unchanged INT DEFAULT 0,
    errors_count INT DEFAULT 0,
    error_details JSONB,
    metadata JSONB,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    duration_seconds FLOAT
);

CREATE TABLE IF NOT EXISTS source_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_url TEXT NOT NULL,
    fetched_at TIMESTAMPTZ DEFAULT NOW(),
    checksum VARCHAR(64) NOT NULL,
    raw_content BYTEA NOT NULL,
    source_type VARCHAR(10) DEFAULT 'html',
    content_size INT DEFAULT 0,
    legal_code_id VARCHAR(50) REFERENCES legal_codes(id) ON DELETE CASCADE,
    scrape_run_id UUID REFERENCES scrape_runs(id) ON DELETE CASCADE,
    UNIQUE(legal_code_id, checksum)
);

CREATE TABLE IF NOT EXISTS articles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id VARCHAR(50) REFERENCES legal_codes(id) ON DELETE CASCADE,
    book TEXT,
    title TEXT,
    chapter TEXT,
    article_num TEXT NOT NULL,
    content TEXT,
    hierarchy_path TEXT,
    content_hash TEXT,
    summary TEXT,
    knowledge_path JSONB,
    embedding vector(1536),
    source_url TEXT,
    source_page_num INT,
    source_document_id UUID REFERENCES source_documents(id) ON DELETE SET NULL,
    last_updated DATE,
    last_verified_at TIMESTAMPTZ,
    UNIQUE(code_id, article_num)
);

CREATE TABLE IF NOT EXISTS article_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
    scrape_run_id UUID REFERENCES scrape_runs(id) ON DELETE CASCADE,
    content TEXT,
    content_hash TEXT,
    book TEXT,
    title TEXT,
    chapter TEXT,
    changed_fields JSONB,
    version_number INT DEFAULT 1,
    effective_date DATE,
    decree_id UUID,
    valid_from DATE DEFAULT CURRENT_DATE,
    valid_to DATE
);

CREATE TABLE IF NOT EXISTS article_relations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    source_article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
    target_article_id UUID REFERENCES articles(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL,
    context TEXT,
    discovery_method TEXT NOT NULL,
    category TEXT,
    UNIQUE(source_article_id, target_article_id, relation_type, discovery_method)
);

CREATE TABLE IF NOT EXISTS user_follows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    code_id VARCHAR(50) REFERENCES legal_codes(id) ON DELETE CASCADE,
    article_id UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, code_id, article_id)
);

CREATE TABLE IF NOT EXISTS notification_failures (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code_id VARCHAR(50) REFERENCES legal_codes(id) ON DELETE CASCADE,
    article_num VARCHAR(50),
    change_type VARCHAR(20),
    error_message TEXT,
    retry_count INT DEFAULT 0,
    next_retry_at TIMESTAMPTZ DEFAULT NOW() + INTERVAL '5 minutes',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS embedding_cache (
    query_hash VARCHAR(64) PRIMARY KEY,
    embedding vector(1536) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);
"""

CLEANUP_DML = """
DELETE FROM notification_failures;
DELETE FROM article_relations;
DELETE FROM article_versions;
DELETE FROM articles;
DELETE FROM source_documents;
DELETE FROM scrape_runs;
DELETE FROM user_follows;
DELETE FROM embedding_cache;
DELETE FROM legal_codes;
"""


@pytest.fixture(scope="session")
def event_loop():
    loop = asyncio.new_event_loop()
    yield loop
    loop.close()


@pytest_asyncio.fixture(scope="session")
async def db_schema():
    """Create the test schema once per session."""
    async with await psycopg.AsyncConnection.connect(TEST_DB_URL) as conn:
        await conn.execute(SCHEMA_DDL)
        await conn.commit()
    yield
    # Don't drop — tmpfs cleans up when container stops


@pytest_asyncio.fixture
async def db_conn(db_schema):
    """Provide a clean connection with data wiped between tests."""
    async with await psycopg.AsyncConnection.connect(TEST_DB_URL) as conn:
        await conn.execute(CLEANUP_DML)
        await conn.commit()
        yield conn


@pytest_asyncio.fixture
async def seed_legal_code(db_conn):
    """Insert a test legal code and return its id."""
    code_id = "test_penal_bc"
    await db_conn.execute(
        """
        INSERT INTO legal_codes (id, name, jurisdiction, code_type, source_url)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (id) DO NOTHING
        """,
        (code_id, "Código Penal para BC (test)", "bc", "codigo", "https://example.com"),
    )
    await db_conn.commit()
    return code_id
