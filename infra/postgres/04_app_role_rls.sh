#!/bin/sh
# Durcissement Etape 4 (defense en profondeur, isolation multi-tenant) :
# 01_core_schema.sql declare deja des politiques RLS, mais elles ne protegent rien tant que
# l'application se connecte avec le role proprietaire des tables (POSTGRES_USER=ct_admin),
# qui contourne toujours RLS. Ce script cree un role applicatif distinct, sans droit de
# proprietaire, et force RLS meme pour le proprietaire (FORCE ROW LEVEL SECURITY) au cas ou
# la propriete changerait un jour. Execute par docker-entrypoint-initdb.d apres 01-03 (ordre
# alphabetique), uniquement au tout premier demarrage du volume pg_data.
set -eu

: "${APP_DB_USER:?APP_DB_USER doit etre defini (voir .env)}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD doit etre defini (voir .env)}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-SQL
    DO \$\$
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '$APP_DB_USER') THEN
            CREATE ROLE $APP_DB_USER WITH LOGIN PASSWORD '$APP_DB_PASSWORD' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
        END IF;
    END
    \$\$;

    GRANT USAGE ON SCHEMA public TO $APP_DB_USER;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
        organizations, app_users, engagements, evidence_documents, grc_audits, asm_scans, audit_logs, rag_knowledge_chunks
        TO $APP_DB_USER;
    -- audit_logs est append-only (trigger de 02_audit_logs_immutable.sql interdit UPDATE/DELETE
    -- cote serveur) ; le GRANT UPDATE/DELETE ci-dessus reste sans effet pratique sur cette table
    -- mais est retire explicitement pour que le principe du moindre privilege soit visible au GRANT.
    REVOKE UPDATE, DELETE ON audit_logs FROM $APP_DB_USER;
    -- Cles BIGSERIAL : sans ce droit, tout INSERT dans ces deux tables est refuse.
    GRANT USAGE ON SEQUENCE audit_logs_seq_id_seq, rag_knowledge_chunks_id_seq TO $APP_DB_USER;

    -- RLS forcee : s'applique meme si $APP_DB_USER devenait un jour proprietaire des tables.
    ALTER TABLE engagements FORCE ROW LEVEL SECURITY;
    ALTER TABLE evidence_documents FORCE ROW LEVEL SECURITY;
    ALTER TABLE grc_audits FORCE ROW LEVEL SECURITY;
    ALTER TABLE asm_scans FORCE ROW LEVEL SECURITY;
SQL

echo "Role applicatif '$APP_DB_USER' cree, RLS forcee sur les tables multi-tenant."
