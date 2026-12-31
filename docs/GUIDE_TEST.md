# Guide de test — CyberTrust GRC

Reproduit les critères d'acceptation du brief de durcissement : « un parcours complet passe dans deux navigateurs séparés ; un fichier chiffré puis déchiffré a le même SHA-256 que l'original ; une requête sans jeton est refusée ; un scan vers une IP privée est refusé ». Chaque section donne la commande ou le geste exact et le résultat attendu.

## 0. Démarrer la plateforme

```bash
docker compose up -d --build
```

Attendre que `keycloak-init` se termine (il attend que Keycloak réponde, puis crée le royaume, les rôles et les comptes de démo) :

```bash
docker logs ct_keycloak_init --tail 15 -f
```

Dernière ligne attendue : `Keycloak cybertrust configure avec succes : roles RBAC, 2 clients SPA (PKCE S256), 3 comptes de demo.`

Les mots de passe des comptes de démo sont dans `.env` (`DEMO_AUDITOR_PASSWORD`, `DEMO_RSSI_PASSWORD`, `DEMO_CLIENT_PASSWORD`) — jamais affichés ici ni commités. Comptes :

| Rôle | Email |
|---|---|
| AUDITOR | `auditeur@cybertrust.inc` |
| SUPER_ADMIN (RSSI/COMSI) | `rssi@cybertrust.inc` |
| CLIENT_RSSI | `direction@entreprise-client.dj` |

## 1. Accès à la plateforme

Ouvrir **`https://localhost:8443/`** (portail client) et **`https://localhost:8443/grc`** (console auditeur). Au premier accès, le navigateur affiche un avertissement de certificat : normal, c'est une CA locale générée par Caddy pour le TLS 1.3 (pas de CA publique possible pour `localhost`). Cliquer « Avancé » → « Continuer » une seule fois par navigateur.

## 2. Une requête sans jeton est refusée

```bash
curl -sk -o /dev/null -w "%{http_code}\n" https://localhost:8443/api/v1/organizations
```

Résultat attendu : `401`. Vérifié réellement le 2026-12-31 (voir `docs/ETAT_REEL.md`, constat #6).

## 3. Un scan vers une IP privée est refusé

Dans la console auditeur (`/grc`), onglet « Scanner ASM », lancer un scan sur une cible qui résout vers une IP privée (ex. un nom de domaine local pointant vers `10.x`, `172.16-31.x`, `192.168.x`, ou `127.0.0.1`/`localhost`). Résultat attendu : l'API répond `400` avec un message explicite (`SsrfBlockedError`), aucun scan n'est exécuté. Reproductible directement :

```bash
curl -sk -X POST https://localhost:8443/api/v1/asm/scan \
  -H "Authorization: Bearer <jeton AUDITOR>" -H "Content-Type: application/json" \
  -d '{"domain":"localhost"}'
```

**Ne scanner que des domaines dont la propriété ou l'autorisation est confirmée** (règle du projet) ; ne jamais utiliser `anc.dj` par défaut.

## 4. Un fichier chiffré puis déchiffré a le même SHA-256

1. Portail client ou console auditeur, onglet coffre-fort → « Chiffrer & Déposer » → choisir un fichier → saisir une phrase secrète (8 caractères minimum) → confirmer.
2. Noter l'empreinte SHA-256 affichée dans le tableau après l'upload.
3. Cliquer sur le document pour le télécharger → ressaisir la **même** phrase secrète.
4. Comparer le fichier téléchargé à l'original : `sha256sum fichier_original` doit être strictement identique à l'empreinte affichée à l'étape 2.
5. Contre-test : ressaisir une phrase secrète **différente** → le déchiffrement doit échouer avec une erreur explicite (pas de fichier corrompu silencieux, pas de contenu de substitution).

## 5. Parcours complet dans deux navigateurs séparés

Utiliser deux profils/navigateurs différents (ou un onglet normal + une fenêtre de navigation privée) pour simuler deux postes distincts.

**Navigateur A — Auditeur** (`https://localhost:8443/grc`, connexion `auditeur@cybertrust.inc`) :
1. Onglet « Dossiers & Validation RSSI » → créer un nouveau dossier (organisation, secteur, domaine, email du contact client, offre).
2. Le dossier apparaît avec le statut `OFFRE_ENVOYEE`.

**Navigateur B — Client** (`https://localhost:8443/`, connexion `direction@entreprise-client.dj`) :
3. Le dossier créé par l'auditeur est visible (preuve que les données viennent bien de PostgreSQL, pas d'un `localStorage` local au navigateur A).
4. Signer le NDA (nom, rôle, phrase secrète pour le chiffrement du NDA) → statut passe à `NDA_SIGNE_EN_COURS_AUDIT`.
5. Déposer une pièce d'audit chiffrée dans le coffre-fort (même mécanisme qu'à la section 4).

**Navigateur A — Auditeur :**
6. Le NDA signé et la pièce déposée par le client (navigateur B) sont visibles.
7. Valider/rejeter la pièce déposée (onglet preuves).
8. Renseigner une synthèse d'audit réelle (pas de texte préempli) → soumettre au RSSI → statut `EN_ATTENTE_VALIDATION_RSSI`.

**Navigateur A (ou un troisième) — RSSI** (connexion `rssi@cybertrust.inc`, rôle SUPER_ADMIN) :
9. Valider ou réserver la décision, avec un avis réel → statut `LIVRE_AU_CLIENT`. Une signature SHA-256 du rapport est calculée et stockée.

**Navigateur B — Client :**
10. Le dossier affiche désormais la décision RSSI réelle. Télécharger le rapport PDF (« Historique ») → le PDF contient les vraies données de l'audit et la décision RSSI persistée, pas un formulaire fixe.

## 6. Intégrité du journal d'audit

```bash
curl -sk https://localhost:8443/api/v1/audit/verify-chain -H "Authorization: Bearer <jeton AUDITOR ou SUPER_ADMIN>"
```

Résultat attendu : `{"valid": true, "broken_at_seq_id": null, "total_rows_checked": N}` où `N` croît à chaque action des sections précédentes (chaque action métier écrit une ligne dans `audit_logs`).

## 7. Isolation multi-tenant (RLS Postgres)

Scénario technique (nécessite un accès à la base, réservé à l'équipe) : avec le contexte Postgres positionné sur l'organisation A (`SET app.current_org_id = '<id org A>'; SET app.is_staff = 'false';`), une requête sur `engagements` ne retourne aucune ligne de l'organisation B — vérifié et documenté dans `docs/ETAT_REEL.md` (constat #11).

## 8. Sauvegarde / restauration

```bash
./scripts/backup_restore.sh test
```

Exécute un cycle complet : sauvegarde de la base actuelle → restauration dans une base temporaire isolée → vérification des tables et de `verify_audit_chain()` → nettoyage. Doit se terminer par `Cycle sauvegarde -> restauration -> verification reussi.`
