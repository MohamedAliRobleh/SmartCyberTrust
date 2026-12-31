CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS audit_logs (
    seq_id BIGSERIAL PRIMARY KEY,
    event_id UUID NOT NULL DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(100) NOT NULL,
    actor_sub VARCHAR(255) NOT NULL,
    actor_email VARCHAR(255) NOT NULL,
    action VARCHAR(120) NOT NULL,
    resource_type VARCHAR(80) NOT NULL,
    resource_id VARCHAR(255) NOT NULL,
    outcome VARCHAR(20) NOT NULL CHECK (outcome IN ('SUCCESS', 'DENIED', 'ERROR')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    prev_hash CHAR(64) NOT NULL,
    entry_hash CHAR(64) NOT NULL UNIQUE
);

CREATE OR REPLACE FUNCTION compute_audit_chain_hash()
RETURNS TRIGGER AS $$
DECLARE
    last_hash CHAR(64);
    canonical_payload TEXT;
BEGIN
    -- Verrou advisory de transaction : sans lui, deux INSERT concurrents liraient tous deux
    -- le meme dernier entry_hash avant que l'un des deux ne commite, et produiraient une
    -- chaine qui bifurque (deux lignes avec le meme prev_hash) au lieu d'une chaine lineaire.
    -- Relache automatiquement a la fin de la transaction (pg_advisory_xact_lock).
    PERFORM pg_advisory_xact_lock(hashtext('audit_logs_chain'));

    SELECT entry_hash INTO last_hash FROM audit_logs ORDER BY seq_id DESC LIMIT 1;
    IF last_hash IS NULL THEN
        last_hash := repeat('0', 64);
    END IF;
    NEW.prev_hash := last_hash;
    -- Toutes les colonnes significatives de la ligne entrent dans le hash (resource_type et metadata
    -- etaient omis avant correction lot 1 : une alteration silencieuse de ces colonnes ne cassait pas la chaine).
    canonical_payload := concat_ws('|', NEW.prev_hash, NEW.tenant_id, NEW.actor_sub, NEW.actor_email, NEW.action, NEW.resource_type, NEW.resource_id, NEW.outcome, NEW.metadata::text, extract(epoch from NEW.created_at)::text);
    NEW.entry_hash := encode(digest(canonical_payload, 'sha256'), 'hex');
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_chain ON audit_logs;
CREATE TRIGGER trg_audit_logs_chain BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION compute_audit_chain_hash();

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'SECURITY VIOLATION: audit_logs is append-only (UPDATE/DELETE forbidden).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- Recalcule la chaine depuis la genese (prev_hash = 64 zeros) et s'arrete a la premiere ligne
-- dont le hash recalcule ne correspond pas a entry_hash : falsification detectable (jamais
-- "infalsifiable", cf. regles du concours). Une alteration directe en base (hors trigger,
-- par ex. un superutilisateur modifiant le fichier de donnees) romprait le hash recalcule
-- meme si la colonne elle-meme semble inchangee dans un dump SQL simple.
CREATE OR REPLACE FUNCTION verify_audit_chain()
RETURNS TABLE(valid BOOLEAN, broken_at_seq_id BIGINT, total_rows BIGINT) AS $$
DECLARE
    rec RECORD;
    expected_prev CHAR(64) := repeat('0', 64);
    recomputed CHAR(64);
    row_count BIGINT := 0;
BEGIN
    FOR rec IN SELECT * FROM audit_logs ORDER BY seq_id ASC LOOP
        row_count := row_count + 1;
        IF rec.prev_hash IS DISTINCT FROM expected_prev THEN
            RETURN QUERY SELECT FALSE, rec.seq_id, row_count;
            RETURN;
        END IF;
        recomputed := encode(digest(
            concat_ws('|', rec.prev_hash, rec.tenant_id, rec.actor_sub, rec.actor_email, rec.action,
                      rec.resource_type, rec.resource_id, rec.outcome, rec.metadata::text,
                      extract(epoch from rec.created_at)::text),
            'sha256'
        ), 'hex');
        IF recomputed IS DISTINCT FROM rec.entry_hash THEN
            RETURN QUERY SELECT FALSE, rec.seq_id, row_count;
            RETURN;
        END IF;
        expected_prev := rec.entry_hash;
    END LOOP;
    RETURN QUERY SELECT TRUE, NULL::BIGINT, row_count;
END;
$$ LANGUAGE plpgsql;
