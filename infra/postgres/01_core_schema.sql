-- Schema reel utilise par le backend (remplace l'ancien init.sql, jamais branche sur l'API).
-- tenant_id des requetes = org_id resolu cote serveur depuis le token verifie (voir app/core/security.py),
-- jamais une valeur envoyee telle quelle par le client.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE organizations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    sector VARCHAR(100) NOT NULL,
    domain VARCHAR(255) UNIQUE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE app_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    keycloak_sub VARCHAR(255) UNIQUE,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(255),
    role VARCHAR(50) NOT NULL CHECK (role IN ('SUPER_ADMIN', 'AUDITOR', 'CLIENT_RSSI', 'CLIENT_VIEWER')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE engagements (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    offer_title VARCHAR(255) NOT NULL,
    offer_price VARCHAR(100) NOT NULL,
    frameworks JSONB NOT NULL DEFAULT '[]',
    stage VARCHAR(50) NOT NULL DEFAULT 'OFFRE_ENVOYEE'
        CHECK (stage IN ('OFFRE_ENVOYEE', 'NDA_SIGNE_EN_COURS_AUDIT', 'EN_ATTENTE_VALIDATION_RSSI', 'LIVRE_AU_CLIENT')),
    nda_signed_by VARCHAR(255),
    nda_signed_role VARCHAR(255),
    nda_signed_at TIMESTAMPTZ,
    nda_object_key VARCHAR(512),
    nda_sha256 VARCHAR(64),
    auditor_summary TEXT,
    auditor_submitted_at TIMESTAMPTZ,
    rssi_decision VARCHAR(20) CHECK (rssi_decision IN ('APPROUVE', 'RESERVES')),
    rssi_opinion TEXT,
    rssi_signed_by VARCHAR(255),
    rssi_validated_at TIMESTAMPTZ,
    report_signature_sha256 VARCHAR(64),
    created_by_email VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE evidence_documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- NULL = document interne CyberTrust non lie a un client (coffre-fort auditeur).
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    engagement_id UUID REFERENCES engagements(id) ON DELETE SET NULL,
    s3_object_key VARCHAR(512) UNIQUE NOT NULL,
    encrypted_filename VARCHAR(512) NOT NULL,
    sha256_hash VARCHAR(64) NOT NULL,
    iv_base64 VARCHAR(64) NOT NULL,
    salt_base64 VARCHAR(64) NOT NULL,
    size_bytes INT NOT NULL,
    classification VARCHAR(100) NOT NULL DEFAULT 'Confidentiel',
    requirement_codes JSONB NOT NULL DEFAULT '[]',
    is_nda BOOLEAN NOT NULL DEFAULT FALSE,
    validation_status VARCHAR(20) NOT NULL DEFAULT 'Proposée'
        CHECK (validation_status IN ('Proposée', 'Validée', 'Rejetée')),
    reviewer_note TEXT,
    uploaded_by_email VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE grc_audits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    organization_name VARCHAR(255) NOT NULL,
    sector VARCHAR(100) NOT NULL,
    maturity_score INT NOT NULL,
    maturity_level VARCHAR(100) NOT NULL,
    iso27001_alignment INT NOT NULL,
    nist_csf_alignment INT NOT NULL,
    remediation_plan JSONB NOT NULL,
    evaluated_by_email VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE asm_scans (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    org_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    target_domain VARCHAR(255) NOT NULL,
    asm_score INT NOT NULL,
    risk_level VARCHAR(50) NOT NULL,
    details JSONB NOT NULL,
    scanned_by_email VARCHAR(255),
    scanned_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS en defense en profondeur : meme si un bug applicatif oubliait un filtre org_id, Postgres
-- refuse quand meme les lignes d'un autre tenant. Forcee et appliquee reellement par un role
-- applicatif distinct du proprietaire des tables (voir 04_app_role_rls.sh). Le role de l'isolation
-- primaire reste cote application (WHERE org_id = :tenant derive du token verifie, voir
-- app/core/security.py et app/main.py) ; ceci est la seconde ligne de defense, pas la premiere.
--
-- app.is_staff = 'true' (positionne par le backend pour AUDITOR/SUPER_ADMIN, qui voient toutes
-- les organisations) contourne le filtre par organisation ; app.current_org_id reste obligatoire
-- pour CLIENT_RSSI/CLIENT_VIEWER.
ALTER TABLE engagements ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE grc_audits ENABLE ROW LEVEL SECURITY;
ALTER TABLE asm_scans ENABLE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation_engagements ON engagements
    USING (current_setting('app.is_staff', true) = 'true' OR org_id::text = current_setting('app.current_org_id', true));
CREATE POLICY tenant_isolation_evidence ON evidence_documents
    USING (current_setting('app.is_staff', true) = 'true' OR org_id::text = current_setting('app.current_org_id', true));
CREATE POLICY tenant_isolation_grc ON grc_audits
    USING (current_setting('app.is_staff', true) = 'true' OR org_id::text = current_setting('app.current_org_id', true));
CREATE POLICY tenant_isolation_asm ON asm_scans
    USING (current_setting('app.is_staff', true) = 'true' OR org_id::text = current_setting('app.current_org_id', true));
