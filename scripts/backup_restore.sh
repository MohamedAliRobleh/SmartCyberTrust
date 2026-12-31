#!/bin/bash
# Sauvegarde / restauration du MVP CyberTrust GRC (Etape 4 : "tests de sauvegarde/restauration").
# Usage :
#   ./scripts/backup_restore.sh backup [dossier_sortie]
#   ./scripts/backup_restore.sh restore <fichier_dump.sql.gz>
#   ./scripts/backup_restore.sh test            # cycle complet backup -> restauration dans une base temporaire -> verification
#
# Sauvegarde : pg_dump complet (schema + donnees + policies RLS + triggers) de la base
# Postgres, compresse. Les blobs chiffres du coffre-fort (RustFS/S3, volume vault_data)
# sont des objets opaques pour le serveur (zero-knowledge) : les restaurer revient a
# restaurer le volume Docker lui-meme (voir la section "vault" plus bas), pas une table SQL.
set -euo pipefail
cd "$(dirname "$0")/.."

ENV_FILE=".env"
[ -f "$ENV_FILE" ] || { echo "Fichier .env introuvable." >&2; exit 1; }
set -a; source "$ENV_FILE"; set +a

PG_CONTAINER="ct_postgres"
BACKUP_DIR="${2:-./backups}"

backup() {
    mkdir -p "$BACKUP_DIR"
    local stamp
    stamp="$(date -u +%Y%m%dT%H%M%SZ)"
    local out="${BACKUP_DIR}/cybertrust_grc_${stamp}.sql.gz"
    echo "Sauvegarde de la base '${POSTGRES_DB}' (role ${POSTGRES_USER}) -> ${out}"
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --no-owner --no-privileges \
        | gzip > "$out"
    echo "OK : $(du -h "$out" | cut -f1) ecrits."
    echo "Rappel : le coffre-fort chiffre (RustFS, volume vault_data) n'est pas inclus ici."
    echo "Pour le sauvegarder : docker run --rm -v cybertrustgrc_vault_data:/data -v \$(pwd)/${BACKUP_DIR}:/backup alpine tar czf /backup/vault_data_${stamp}.tar.gz -C /data ."
}

restore() {
    local dump="${2:-}"
    [ -n "$dump" ] || { echo "Usage: $0 restore <fichier_dump.sql.gz>" >&2; exit 1; }
    [ -f "$dump" ] || { echo "Fichier introuvable : $dump" >&2; exit 1; }
    echo "ATTENTION : restaure dans la base '${POSTGRES_DB}' existante (TRUNCATE implicite via DROP/CREATE des objets du dump)."
    read -r -p "Continuer ? (oui/non) " confirm
    [ "$confirm" = "oui" ] || { echo "Annule."; exit 0; }
    gunzip -c "$dump" | docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -v ON_ERROR_STOP=1
    echo "Restauration terminee."
}

test_cycle() {
    local tmp_db="cybertrust_grc_restore_test"
    echo "=== 1. Sauvegarde de la base actuelle ==="
    backup
    local dump
    dump="$(ls -t "${BACKUP_DIR}"/cybertrust_grc_*.sql.gz | head -1)"
    echo "Dump utilise pour le test : $dump"

    echo "=== 2. Creation d'une base temporaire isolee '${tmp_db}' ==="
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d postgres -c "DROP DATABASE IF EXISTS ${tmp_db};"
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d postgres -c "CREATE DATABASE ${tmp_db} OWNER ${POSTGRES_USER};"

    echo "=== 3. Restauration du dump dans la base temporaire ==="
    gunzip -c "$dump" | docker exec -i -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d "${tmp_db}" -v ON_ERROR_STOP=1 > /tmp/restore_test.log 2>&1

    echo "=== 4. Verification : tables + integrite de la chaine d'audit dans la base restauree ==="
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d "${tmp_db}" -c "\dt"
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d "${tmp_db}" -c "SELECT * FROM verify_audit_chain();"

    echo "=== 5. Nettoyage de la base temporaire ==="
    docker exec -e PGPASSWORD="${POSTGRES_PASSWORD}" "$PG_CONTAINER" \
        psql -U "${POSTGRES_USER}" -d postgres -c "DROP DATABASE ${tmp_db};"
    echo "Cycle sauvegarde -> restauration -> verification reussi."
}

case "${1:-}" in
    backup) backup ;;
    restore) restore "$@" ;;
    test) test_cycle ;;
    *) echo "Usage: $0 {backup|restore <fichier>|test}" >&2; exit 1 ;;
esac
