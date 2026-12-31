# Guide de test — CyberTrust GRC

Pour un membre du jury ou un testeur externe, sans connaissance préalable du projet. Prévu pour **Windows**, **macOS** et **Linux**, et essayé sous Windows et Linux. Les différences entre systèmes sont signalées à chaque étape.

Durée prévue : 15-20 minutes la première fois (dont ~5-10 min de téléchargement en arrière-plan), puis quelques minutes pour les démarrages suivants.

## 0. Prérequis

**Un seul logiciel à installer : Docker Desktop.** Tout le reste (base de données, serveur d'identité, API, interface web, IA) est packagé dedans — rien d'autre à configurer manuellement.

- **Windows 10/11** : télécharger [Docker Desktop pour Windows](https://www.docker.com/products/docker-desktop/). L'installateur peut demander d'activer **WSL2** — accepter et redémarrer si demandé.
- **macOS** (Intel ou Apple Silicon) : télécharger [Docker Desktop pour Mac](https://www.docker.com/products/docker-desktop/), choisir la version correspondant à votre puce (Intel ou Apple Silicon/M-series).
- **Linux** : installer [Docker Engine + Docker Compose](https://docs.docker.com/engine/install/) selon votre distribution (ou Docker Desktop pour Linux, qui fonctionne aussi).

**Configuration recommandée de la machine** : 16 Go de RAM (8 Go minimum, en acceptant un chargement plus lent du copilote IA), 30 Go d'espace disque libre (les images et les modèles d'IA occupent près de 20 Go). Dans Docker Desktop (Windows/Mac), vérifier dans *Settings → Resources* que **8 Go de RAM au moins** sont alloués à Docker.

Vérifier que Docker fonctionne en ouvrant un terminal (voir §1) et en tapant :
```bash
docker --version
docker compose version
```
Les deux doivent répondre avec un numéro de version, sans erreur.

**Quel terminal utiliser ?**
- **macOS / Linux** : l'application *Terminal* standard convient pour toutes les commandes de ce guide.
- **Windows** : utiliser **Git Bash** (installé automatiquement avec [Git for Windows](https://git-scm.com/download/win)) plutôt que PowerShell ou l'Invite de commandes — les scripts du projet (`.sh`) sont écrits pour un shell de type Unix, que Git Bash fournit sur Windows. Après installation de Git, clic droit dans le dossier du projet → *« Git Bash Here »*.

## 1. Récupérer le projet

**Option A — avec Git** (recommandé) :
```bash
git clone https://github.com/MohamedAliRobleh/SmartCyberTrust.git
cd SmartCyberTrust
```

**Option B — sans Git** : sur la page [github.com/MohamedAliRobleh/SmartCyberTrust](https://github.com/MohamedAliRobleh/SmartCyberTrust), bouton vert **« Code »** → **« Download ZIP »**, puis extraire l'archive et ouvrir un terminal dans le dossier extrait.

## 2. Configurer l'environnement (une seule fois)

Le projet a besoin d'un fichier `.env` contenant des mots de passe internes (base de données, identité). Un script génère ce fichier automatiquement avec des valeurs aléatoires fortes — rien à inventer :

```bash
bash scripts/setup_env.sh
```

Résultat attendu : `.env cree avec des mots de passe generes aleatoirement.` Ce fichier reste **local à votre machine** et n'est jamais envoyé nulle part (il est explicitement exclu de Git).

## 3. Démarrer la plateforme

```bash
docker compose up -d --build
```

Premier démarrage : compte plusieurs minutes (construction des images + téléchargement du modèle IA `qwen3:8b`, ~5 Go, et `bge-m3`, ~1,2 Go — la durée dépend de votre connexion internet). Les démarrages suivants sont beaucoup plus rapides.

Attendre que la configuration de l'identité (Keycloak) se termine :
```bash
docker logs ct_keycloak_init --tail 15 -f
```
Dernière ligne attendue : `Keycloak cybertrust configure avec succes : roles RBAC, 2 clients SPA (PKCE S256), 3 comptes de demo.` (Ctrl+C pour quitter l'affichage des logs une fois cette ligne vue — la plateforme continue de tourner.)

Pour vérifier que tout est démarré :
```bash
docker compose ps
```
Tous les services doivent afficher `Up` (ou `Up (healthy)`).

## 4. Accéder à la plateforme

Ouvrir dans un navigateur :

| Plateforme | Pour qui | Adresse | Port |
|---|---|---|---|
| **Espace client** | le client | `https://localhost:8443/` | 8443 |
| **Console GRC** | l'auditeur et le RSSI | `https://localhost:8443/grc` | 8443 |
| **Keycloak : mon compte** (mot de passe, MFA) | chaque utilisateur | `https://localhost:8443/auth/realms/cybertrust/account/` | 8443 |
| **Keycloak : administration** | l'administrateur | `https://localhost:8443/auth/admin/` | 8443 |

Les trois plateformes partagent le port 8443 : c'est le point d'entrée unique, en HTTPS. Un compte ouvert sur le mauvais portail est redirigé vers le sien.

Les autres ports sont techniques. Ceux qui sont ouverts ne répondent que sur cette machine (`127.0.0.1`), jamais sur le réseau :

| Port | Service | Usage |
|---|---|---|
| 8080 | Passerelle Caddy (HTTP) | redirige vers `https://localhost:8443` |
| 3000 | Interface web (Next.js) | accès direct, diagnostic seulement |
| 8000 | API (FastAPI) | accès direct, diagnostic seulement |
| 8180 | Keycloak | accès direct, diagnostic seulement |
| 9000 et 9001 | Coffre-fort S3 (RustFS) | stockage chiffré et sa console |
| aucun | PostgreSQL, Redis, Ollama | internes à Docker, non accessibles depuis la machine |

**Avertissement de certificat au premier accès : normal.** La plateforme utilise un vrai chiffrement TLS 1.3, mais avec un certificat généré localement (pas de certificat public possible pour `localhost`). Le navigateur affiche un avertissement de confidentialité — cliquer **« Avancé »** puis **« Continuer vers localhost »** (le libellé exact varie selon le navigateur). À faire une seule fois par navigateur et par machine.

## 5. Comptes de démonstration

Les mots de passe ont été générés à l'étape 2, dans le fichier `.env` (ouvrable avec le Bloc-notes, TextEdit, VS Code, etc.) :

| Rôle | Email | Variable dans `.env` |
|---|---|---|
| AUDITOR | `auditeur@cybertrust.inc` | `DEMO_AUDITOR_PASSWORD` |
| SUPER_ADMIN (RSSI/COMSI) | `rssi@cybertrust.inc` | `DEMO_RSSI_PASSWORD` |
| CLIENT_RSSI | `direction@entreprise-client.dj` | `DEMO_CLIENT_PASSWORD` |

Se connecter via le bouton unique **« Authentification Unique Keycloak SSO + MFA »** — il n'y a volontairement aucun champ mot de passe sur les pages de CyberTrust elles-mêmes, uniquement sur l'écran Keycloak qui s'affiche ensuite.

### Qui peut faire quoi

L'auditeur et le RSSI utilisent la même adresse (`/grc`) ; c'est le compte qui donne le rôle, affiché en bas à gauche. L'API refuse (403) toute action hors du rôle, quel que soit l'écran.

| Action | Client | Auditeur | RSSI |
|---|---|---|---|
| Créer un client et son offre | non | **oui** | non |
| Scanner un domaine | non | **oui** | non |
| Valider ou refuser une preuve, évaluer les contrôles | non | **oui** | non |
| Rédiger et transmettre la synthèse | non | **oui** | non |
| Rendre l'avis final et livrer le rapport | non | non | **oui** |
| Consulter les dossiers et les preuves | les siens | tous | tous |

L'avis du RSSI exige une synthèse transmise, et chacune de ces deux étapes ne se fait qu'une fois (409 sinon).

### Double authentification (MFA)

Elle est imposée aux trois comptes. Il faut un téléphone avec une application d'authentification (Google Authenticator, Microsoft Authenticator, FreeOTP…).

1. **Première connexion** : après le mot de passe, Keycloak affiche un QR code. Le scanner, saisir le code à 6 chiffres, valider.
2. **Connexions suivantes** : mot de passe, puis code affiché par l'application.
3. Chaque compte a sa propre entrée dans l'application : trois entrées pour les trois rôles.

**Sans téléphone** : mettre `MFA_REQUIRED=false` dans `.env`, puis `docker compose up -d keycloak-init`. À réserver aux tests ; cela n'enlève pas la MFA d'un compte qui l'a déjà configurée.

**Après un `docker compose down`** : les comptes Keycloak sont recréés au démarrage suivant. Supprimer les anciennes entrées de l'application et scanner le nouveau QR code. Un simple `docker compose stop` puis `start` conserve les inscriptions.

## 6. Scénarios de test

### 6.1 Une requête sans authentification est refusée

```bash
curl -sk -o /dev/null -w "%{http_code}\n" https://localhost:8443/api/v1/organizations
```
Résultat attendu : `401`.

### 6.2 Un scan vers une cible privée est refusé

Console auditeur → onglet « Scanner ASM » → lancer un scan sur `localhost`. Résultat attendu : message d'erreur explicite, aucun scan exécuté (protection anti-SSRF côté serveur, pas seulement dans le navigateur).

**Ne scanner que des domaines dont vous avez la propriété ou l'autorisation confirmée.**

### 6.3 Un fichier chiffré puis déchiffré a la même empreinte SHA-256

1. Coffre-fort → « Chiffrer & Déposer » → choisir un fichier → saisir une phrase secrète (8 caractères minimum).
2. Noter l'empreinte SHA-256 affichée après l'upload.
3. Télécharger le document → ressaisir la **même** phrase secrète → le fichier se déchiffre dans le navigateur.
4. Vérifier que le fichier téléchargé a la même empreinte que l'original :
   - **Windows (PowerShell)** : `Get-FileHash fichier_telecharge -Algorithm SHA256`
   - **macOS** : `shasum -a 256 fichier_telecharge`
   - **Linux** : `sha256sum fichier_telecharge`
5. Contre-test : ressaisir une phrase secrète différente → le déchiffrement doit échouer avec une erreur explicite (jamais un fichier corrompu silencieux).

### 6.4 Parcours complet dans deux navigateurs séparés

Utiliser deux navigateurs différents (ou un onglet normal + une fenêtre de navigation privée) pour simuler deux postes distincts.

**Navigateur A — Auditeur** (`/grc`, compte `auditeur@cybertrust.inc`) : dans « Tableau de bord », cliquer sur « Nouveau client » et remplir le panneau (organisation, secteur, domaine, email du client, offre).

**Navigateur B — Client** (`/`, compte `direction@entreprise-client.dj`) : la boîte de réception signale la nouvelle offre créée par l'auditeur ; ouvrir le message (preuve qu'il vient bien de la base de données partagée, pas d'un stockage local au navigateur A). Cliquer sur « Lire et signer » (nom, fonction, phrase secrète), puis dans « Mes documents » sur « Déposer un document », en cochant les exigences que la pièce prouve.

**Navigateur A — Auditeur** : la pièce déposée par le client est visible ; la valider dans « Preuves & conformité », choisir le dossier actif en haut de la page, répondre aux six contrôles et enregistrer l'évaluation (elle alimente le score du rapport client) ; puis, dans « Dossiers, offres & RSSI », rédiger une synthèse réelle et la transmettre au RSSI.

**Compte RSSI** (`rssi@cybertrust.inc`, même navigateur ou un troisième) : valider avec un avis réel.

**Navigateur B — Client** : dans « Mes rapports », télécharger le rapport PDF — il contient les vraies données de ce dossier précis, pas un gabarit fixe.

### 6.5 Vérification technique optionnelle (pour un testeur à l'aise avec les outils développeur)

Intégrité du journal d'audit — dans la console, « Gouvernance & accès » → « Vérifier la chaîne ». En ligne de commande, la même vérification nécessite un jeton d'accès (récupérable dans l'onglet *Réseau* des outils développeur du navigateur, après une action dans la console : chercher l'en-tête `Authorization: Bearer ...` d'une requête vers `/api/v1/...`) :
```bash
curl -sk https://localhost:8443/api/v1/audit/verify-chain -H "Authorization: Bearer <jeton copié>"
```
Résultat attendu : `{"valid": true, "broken_at_seq_id": null, ...}`.

## 7. Arrêter la plateforme

```bash
docker compose down
```
Conserve la base de données et le coffre-fort pour la prochaine fois. Les inscriptions MFA sont à refaire (voir section 5) ; `docker compose stop` les conserve. Ne **jamais** ajouter `-v` à cette commande sans le vouloir explicitement : cela supprimerait définitivement toutes les données.

## 8. Problèmes courants

| Symptôme | Cause probable / solution |
|---|---|
| `docker: command not found` | Docker Desktop n'est pas démarré, ou pas installé. Lancer l'application Docker Desktop et attendre l'icône verte avant de relancer les commandes. |
| Un port est déjà utilisé (`port is already allocated`) | Un autre programme utilise déjà le port 8443, 8080, 3000, 8000, 8180, 9000 ou 9001. Fermer ce programme, ou signaler lequel pour adapter `docker-compose.yml`. |
| `ct_keycloak_init` reste bloqué sur « Attente du demarrage de Keycloak » | Normal pendant 30-90 secondes au premier démarrage (Keycloak est lent à initialiser). Au-delà de 3 minutes, vérifier `docker logs ct_keycloak` pour une erreur. |
| Le copilote IA affiche « sans IA : le modèle se charge encore » | Normal après le démarrage : le modèle se charge en arrière-plan (6 minutes mesurées sur un PC portable sans carte graphique utilisée, plus le téléchargement la première fois, voir `docker logs ct_ollama_pull`). Les extraits du corpus s'affichent en attendant. Réessayer ensuite : une réponse prend environ une minute sur ce type de machine. |
| Rien ne se passe en cliquant sur les boutons / page blanche | Vérifier que l'avertissement de certificat (étape 4) a bien été accepté sur `https://localhost:8443`, pas seulement sur `http://localhost:3000`. |
| Antivirus ou pare-feu d'entreprise bloque l'accès | Certains pare-feux d'entreprise bloquent les ports non standards même en local. Tester depuis un réseau personnel si possible. |
