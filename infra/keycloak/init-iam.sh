#!/bin/sh
set -e

echo "Attente du démarrage de Keycloak..."
until /opt/keycloak/bin/kcadm.sh config credentials \
  --server http://localhost:8080/auth \
  --realm master \
  --user "${KC_BOOTSTRAP_ADMIN_USERNAME}" \
  --password "${KC_BOOTSTRAP_ADMIN_PASSWORD}" 2>/dev/null; do
  sleep 3
done

echo "Configuration du royaume CyberTrust inc (Zero Trust & MFA)..."
if ! /opt/keycloak/bin/kcadm.sh get realms/cybertrust >/dev/null 2>&1; then
  /opt/keycloak/bin/kcadm.sh create realms \
    -s realm=cybertrust \
    -s displayName="CyberTrust inc — IAM Souverain" \
    -s enabled=true \
    -s sslRequired=none \
    -s bruteForceProtected=true \
    -s failureFactor=5
fi

# Activer TOTP MFA obligatoire à la première connexion
/opt/keycloak/bin/kcadm.sh update authentication/required-actions/CONFIGURE_TOTP \
  -r cybertrust \
  -s enabled=true \
  -s defaultAction=true || true

# Créer les rôles RBAC (Moindre Privilège & Besoin d'en connaître)
for ROLE in SUPER_ADMIN CISO_CLIENT AUDITOR DATA_STEWARD; do
  /opt/keycloak/bin/kcadm.sh create roles -r cybertrust -s name=$ROLE 2>/dev/null || true
done

# Créer le client OIDC PKCE
if ! /opt/keycloak/bin/kcadm.sh get clients -r cybertrust -q clientId=cybertrust-frontend | grep -q cybertrust-frontend; then
  /opt/keycloak/bin/kcadm.sh create clients -r cybertrust \
    -s clientId=cybertrust-frontend \
    -s enabled=true \
    -s publicClient=true \
    -s standardFlowEnabled=true \
    -s 'redirectUris=["http://localhost:8080/*","http://localhost:3000/*"]' \
    -s 'webOrigins=["http://localhost:8080","http://localhost:3000"]' \
    -s 'attributes={"pkce.code.challenge.method":"S256"}'
fi

# Créer l'utilisateur RSSI
if ! /opt/keycloak/bin/kcadm.sh get users -r cybertrust -q username=rssi@cybertrust.inc | grep -q rssi@cybertrust.inc; then
  /opt/keycloak/bin/kcadm.sh create users -r cybertrust \
    -s username=rssi@cybertrust.inc \
    -s email=rssi@cybertrust.inc \
    -s firstName=Directeur \
    -s lastName=RSSI \
    -s enabled=true \
    -s emailVerified=true
  /opt/keycloak/bin/kcadm.sh set-password -r cybertrust \
    --username rssi@cybertrust.inc \
    --new-password "${KEYCLOAK_ADMIN_PASSWORD}"
  /opt/keycloak/bin/kcadm.sh add-roles -r cybertrust \
    --uusername rssi@cybertrust.inc \
    --rolename CISO_CLIENT --rolename SUPER_ADMIN
fi

echo "Keycloak CyberTrust inc configuré avec succès !"
