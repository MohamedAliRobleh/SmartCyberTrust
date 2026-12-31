# Démo en 5 minutes — CyberTrust GRC

Script resserré pour une présentation devant le jury de l'ANC. Chaque minute cible un message précis et une action concrète ; rien n'est préparé à l'avance dans l'interface (pas de données pré-remplies cachées), tout se passe devant le jury.

Prérequis : plateforme démarrée (`docker compose up -d --build`, voir `docs/GUIDE_TEST.md` §0), deux fenêtres de navigateur ouvertes (une sur `https://localhost:8443/grc`, une sur `https://localhost:8443/`), avertissement de certificat local déjà accepté une fois dans chacune.

**Copilote IA :** démarrer la plateforme au moins 15 minutes avant, puis poser une question d'essai. Sans carte graphique, une réponse prend environ une minute : la lancer avant de commenter l'écran suivant.

## Minute 1 — Le problème et l'authentification réelle (pas de maquette)

Montrer l'écran de connexion de la console GRC : **un seul bouton, « Authentification Unique Keycloak SSO + MFA »** — aucun champ mot de passe sur cette page. Se connecter avec le compte auditeur : mot de passe, puis code à 6 chiffres du téléphone (enregistrer les trois comptes dans l'application **avant** la démo). Message : *« Chaque rôle (auditeur, RSSI, client) passe par un fournisseur d'identité réel, Keycloak, pas par un formulaire qui accepterait n'importe quoi. »*

## Minute 2 — Créer un dossier client et scanner sa surface d'attaque

Dans la console auditeur : créer un nouveau dossier (organisation + domaine **dont la propriété est confirmée** — jamais `anc.dj` par défaut). Lancer un scan ASM sur ce domaine. Montrer le badge `scan_mode: LIVE` et les constats réels (certificat TLS, DNS, en-têtes HTTP). Message : *« Le scan interroge vraiment le domaine, avec une protection anti-SSRF côté serveur : si on tente de scanner une IP privée, le serveur refuse — on peut le montrer en direct avec `localhost`. »*

## Minute 3 — Le client signe et dépose une preuve chiffrée (Zero-Knowledge)

Basculer sur le portail client (second navigateur/profil, compte client). La boîte de réception affiche « Vous avez une nouvelle offre » ; ouvrir le message : *« Il vient de PostgreSQL, pas du navigateur de l'auditeur. »* Cliquer sur « Lire et signer » pour le NDA (phrase secrète saisie à l'instant). Dans « Mes documents », déposer un fichier avec une phrase secrète. Message : *« Le chiffrement AES-256-GCM se fait dans ce navigateur, avant l'envoi. Le serveur ne reçoit jamais la phrase secrète ni la clé — seulement un blob chiffré. »*

## Minute 4 — L'auditeur valide, le RSSI livre, le client reçoit un vrai rapport

Retour console auditeur : la preuve déposée par le client est visible, la valider dans « Preuves & conformité », puis y répondre aux six contrôles et cliquer sur « Enregistrer l'évaluation » (sans cette étape, le rapport du client affiche un score de 0). Dans « Dossiers, offres & RSSI », rédiger une synthèse d'audit réelle et la transmettre au RSSI. Se connecter en RSSI (ou utiliser une troisième session), valider avec un avis réel. Retour portail client : télécharger le rapport PDF. Message : *« Ce PDF contient la vraie décision RSSI et les vrais scores de maturité de ce dossier — pas un gabarit figé. »*

## Minute 5 — Le copilote IA souverain et l'intégrité du journal d'audit

Dans la console auditeur, poser une question normative réelle au copilote (ex. *« Que couvre le contrôle ISO 27001 A.8.24 ? »*). Montrer que la réponse cite ses sources (corpus vectoriel ou corpus normatif de repli, explicitement étiqueté si c'est le cas). Terminer dans « Gouvernance & accès » avec le bouton « Vérifier la chaîne » (il appelle `GET /api/v1/audit/verify-chain`) : *« Chaque action que vous venez de voir — scan, signature NDA, validation, décision RSSI — a été journalisée dans une chaîne de hachage SHA-256 vérifiable. Si une ligne était modifiée après coup, même par un accès direct à la base, cette vérification le détecterait et indiquerait exactement laquelle. On ne dit pas infalsifiable — on dit falsification détectable, et on vient de le démontrer. »*

## Ce qu'il ne faut pas dire (garde-fous)

- Jamais « rapport certifié » → toujours « rapport d'audit ».
- Jamais « infalsifiable » → toujours « falsification détectable ».
- Ne jamais citer de résultat, client, chiffre ou texte ANC non fourni officiellement.
- Si l'onglet « Cartographie (démo) » est montré, le dire explicitement : *« C'est une démonstration de principe, pas encore connectée aux données réelles — c'est sur notre feuille de route. »*
