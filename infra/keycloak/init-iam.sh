#!/bin/sh
set -e

KC_URL="http://keycloak:8080/auth"
REALM="${KEYCLOAK_REALM:-cybertrust}"
KCADM="/opt/keycloak/bin/kcadm.sh"

echo "Attente du demarrage de Keycloak (${KC_URL})..."
until $KCADM config credentials \
  --server "$KC_URL" \
  --realm master \
  --user "${KC_BOOTSTRAP_ADMIN_USERNAME}" \
  --password "${KC_BOOTSTRAP_ADMIN_PASSWORD}" 2>/dev/null; do
  sleep 3
done

echo "Configuration du royaume ${REALM} (Zero Trust & MFA)..."
if ! "$KCADM" get "realms/$REALM" >/dev/null 2>&1; then
  "$KCADM" create realms \
    -s "realm=$REALM" \
    -s 'displayName=CyberTrust inc — IAM Souverain' \
    -s enabled=true \
    -s sslRequired=none \
    -s bruteForceProtected=true \
    -s failureFactor=5
fi

# Jeton d'acces : 30 min (le defaut Keycloak de 5 min expirait en pleine demo des qu'un
# auditeur passait plus de 5 min a lire le tableau de bord avant son premier scan ASM —
# constat remonte par un testeur reel). Session SSO (porte le jeton de rafraichissement,
# utilise par le frontend pour renouveler silencieusement le jeton d'acces) : 60 min
# d'inactivite, 4h au total.
"$KCADM" update "realms/$REALM" \
  -s accessTokenLifespan=1800 \
  -s ssoSessionIdleTimeout=3600 \
  -s ssoSessionMaxLifespan=14400

# MFA TOTP imposee par defaut : tout nouveau compte doit enregistrer une application
# d'authentification a sa premiere connexion. MFA_REQUIRED=false (dans .env) ne sert qu'a un
# testeur sans telephone — voir docs/GUIDE_TEST.md.
MFA_REQUIRED="${MFA_REQUIRED:-true}"
if [ "$MFA_REQUIRED" != "false" ]; then MFA_REQUIRED=true; fi
"$KCADM" update authentication/required-actions/CONFIGURE_TOTP \
  -r "$REALM" \
  -s enabled=true \
  -s "defaultAction=$MFA_REQUIRED"

# Roles RBAC (Moindre Privilege & Besoin d'en connaitre) — alignes sur PROJET_CYBERTRUST_INC_A_Z.md
for ROLE in SUPER_ADMIN AUDITOR CLIENT_RSSI CLIENT_VIEWER; do
  "$KCADM" create roles -r "$REALM" -s "name=$ROLE" 2>/dev/null || true
done

create_spa_client() {
  CLIENT_ID="$1"
  if ! "$KCADM" get clients -r "$REALM" -q "clientId=$CLIENT_ID" | grep -q "\"$CLIENT_ID\""; then
    "$KCADM" create clients -r "$REALM" \
      -s "clientId=$CLIENT_ID" \
      -s enabled=true \
      -s publicClient=true \
      -s standardFlowEnabled=true \
      -s directAccessGrantsEnabled=false \
      -s 'redirectUris=["https://localhost:8443/*","http://localhost:3000/*"]' \
      -s 'webOrigins=["https://localhost:8443","http://localhost:3000"]' \
      -s 'attributes={"pkce.code.challenge.method":"S256"}'
    echo "Client $CLIENT_ID cree."
  else
    echo "Client $CLIENT_ID deja present."
  fi
}

create_spa_client cybertrust-grc-spa
create_spa_client cybertrust-portal-spa

create_demo_user() {
  USERNAME="$1"; EMAIL="$2"; FIRST="$3"; LAST="$4"; ROLE="$5"; PASSWORD="$6"
  if ! "$KCADM" get users -r "$REALM" -q "username=$USERNAME" | grep -q "\"$USERNAME\""; then
    "$KCADM" create users -r "$REALM" \
      -s "username=$USERNAME" \
      -s "email=$EMAIL" \
      -s "firstName=$FIRST" \
      -s "lastName=$LAST" \
      -s enabled=true \
      -s emailVerified=true
    "$KCADM" set-password -r "$REALM" --username "$USERNAME" --new-password "$PASSWORD"
    "$KCADM" add-roles -r "$REALM" --uusername "$USERNAME" --rolename "$ROLE"
    echo "Utilisateur $EMAIL cree avec le role $ROLE."
  else
    echo "Utilisateur $EMAIL deja present."
  fi
}

# Comptes de demonstration (mots de passe dans .env, jamais commites — voir docs/GUIDE_TEST.md)
create_demo_user "auditeur@cybertrust.inc" "auditeur@cybertrust.inc" "Auditeur" "CyberTrust" "AUDITOR" "${DEMO_AUDITOR_PASSWORD}"
create_demo_user "rssi@cybertrust.inc" "rssi@cybertrust.inc" "Directeur" "RSSI" "SUPER_ADMIN" "${DEMO_RSSI_PASSWORD}"
create_demo_user "direction@entreprise-client.dj" "direction@entreprise-client.dj" "Direction" "EntrepriseCliente" "CLIENT_RSSI" "${DEMO_CLIENT_PASSWORD}"

# Applique la regle aux comptes de demo, y compris s'ils existaient deja. Un compte qui a
# deja enregistre son application n'est pas touche : ce script est rejoue a chaque "up".
apply_mfa() {
  USER_ID=$("$KCADM" get users -r "$REALM" -q "username=$1" -q exact=true --fields id --format csv --noquotes)
  if [ -z "$USER_ID" ]; then echo "Compte $1 introuvable, MFA non appliquee." >&2; exit 1; fi
  if "$KCADM" get "users/$USER_ID/credentials" -r "$REALM" | grep -q '"type" : "otp"'; then
    echo "MFA deja active pour $1."
  elif [ "$MFA_REQUIRED" = "true" ]; then
    "$KCADM" update "users/$USER_ID" -r "$REALM" -s 'requiredActions=["CONFIGURE_TOTP"]'
    echo "MFA a configurer a la prochaine connexion pour $1."
  else
    "$KCADM" update "users/$USER_ID" -r "$REALM" -s 'requiredActions=[]'
    echo "ATTENTION : MFA non imposee pour $1 (MFA_REQUIRED=false)."
  fi
}
apply_mfa "auditeur@cybertrust.inc"
apply_mfa "rssi@cybertrust.inc"
apply_mfa "direction@entreprise-client.dj"

echo "Keycloak ${REALM} configure avec succes : roles RBAC, 2 clients SPA (PKCE S256), 3 comptes de demo."
