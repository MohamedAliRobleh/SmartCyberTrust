CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS rag_knowledge_chunks (
    id BIGSERIAL PRIMARY KEY,
    tenant_id VARCHAR(100) NULL,
    framework VARCHAR(80) NOT NULL,
    control_code VARCHAR(50) NOT NULL,
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    embedding vector(1024),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
