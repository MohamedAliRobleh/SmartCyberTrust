-- Extensions de sécurité et UUID
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Organisations (Tenants)
CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    sector VARCHAR(100) NOT NULL, -- Finance, Santé, Administration, PME, Télécoms
    domain VARCHAR(255) UNIQUE NOT NULL,
    maturity_score NUMERIC(5,2) DEFAULT 0.00,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Utilisateurs & Rôles (RBAC)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    keycloak_sub VARCHAR(255) UNIQUE NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'AUDITOR', 'CISO_CLIENT', 'VIEWER')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Audits GRC (ISO 27001 / NIST CSF 2.0 / Directives ANC)
CREATE TABLE grc_audits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    framework VARCHAR(100) NOT NULL, -- ISO27001, NIST_CSF_2, ANC_DIRECTIVE
    score NUMERIC(5,2) DEFAULT 0.00,
    status VARCHAR(50) DEFAULT 'IN_PROGRESS',
    responses JSONB NOT NULL DEFAULT '{}',
    remediation_plan JSONB NOT NULL DEFAULT '[]',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Scans ASM (Attack Surface Management)
CREATE TABLE asm_scans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    target_domain VARCHAR(255) NOT NULL,
    asm_score INT DEFAULT 0,
    tls_status JSONB DEFAULT '{}',
    email_security JSONB DEFAULT '{}', -- SPF, DKIM, DMARC
    http_headers JSONB DEFAULT '{}',
    exposed_ports JSONB DEFAULT '[]',
    scanned_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Coffre-Fort Zero-Knowledge (Métadonnées uniquement, fichiers chiffrés sur MinIO)
CREATE TABLE vault_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    encrypted_filename VARCHAR(512) NOT NULL,
    minio_object_key VARCHAR(512) UNIQUE NOT NULL,
    sha256_hash VARCHAR(64) NOT NULL,
    iv_base64 VARCHAR(64) NOT NULL, -- Vecteur d'initialisation AES-GCM
    classification VARCHAR(50) DEFAULT 'CONFIDENTIAL',
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Activation du Row-Level Security (RLS) pour isolation multi-tenant
ALTER TABLE grc_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE asm_scans ENABLE ROW LEVEL SECURITY;
ALTER TABLE vault_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_grc ON grc_audits
    USING (org_id::text = current_setting('app.current_org_id', true));

CREATE POLICY tenant_isolation_asm ON asm_scans
    USING (org_id::text = current_setting('app.current_org_id', true));

CREATE POLICY tenant_isolation_vault ON vault_documents
    USING (org_id::text = current_setting('app.current_org_id', true));
