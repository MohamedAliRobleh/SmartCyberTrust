# PROMPT MAÎTRE & ARCHITECTURE DE RÉFÉRENCE (A → Z) — CYBERTRUST INC

## 1. Identité, Vision & Problématique Résolue
* **Nom de la plateforme :** **CyberTrust inc** *(nom de code : DjibTrust GRC / AegisData)*.
* **Problématique :** Les institutions publiques, banques, opérateurs télécoms, cliniques et PME manipulent des données de plus en plus critiques, mais ne disposent ni des équipes d'audit internes ni des budgets pour piloter leur conformité (**ISO/IEC 27001**, **NIST CSF 2.0**, **Directives ANC**). Les tableurs Excel n'offrent aucune preuve cryptographique opposable, et les outils SaaS étrangers exposent les données sensibles hors de la juridiction souveraine.
* **Proposition de valeur :** Une plateforme souveraine tout-en-un qui automatise l'évaluation de maturité cyber (0–100), audite sans agent la surface d'attaque externe (ASM), cartographie les données sensibles, protège les preuves via un Coffre-Fort **Zero-Knowledge (AES-256-GCM côté client)** et intègre un **Copilote IA Souverain (`Qwen 3` + `PostgreSQL pgvector`)** encadré par une validation humaine obligatoire (**Human-in-the-Loop RSSI / COMSI**).

---

## 2. Architecture Technique Complète (6 Couches — Zero Trust & Open Source)
1. **Exposition & Séparation des Portails (Zero Exposure) :**
   * **Portail Client Entreprise (`/`) :** Surface publique dédiée aux entreprises clientes (acceptation des offres, signature électronique du NDA, dépôt de preuves chiffrées, consultation des rapports validés).
   * **Console Outil GRC (`/grc`) :** Espace privé réservé aux Auditeurs, RSSI / COMSI et Super-Admins.
   * **Reverse Proxy Caddy :** Terminaison TLS 1.3 stricte et en-têtes défensifs (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`).
2. **Frontend (Next.js 14 + React + TypeScript + Tailwind CSS) :**
   * Typographie haute lisibilité (**Inter** + **JetBrains Mono**) et design responsive (cartes empilées sur mobile `< 768px`, tableaux complets sur desktop `>= 768px`).
   * Cryptographie native dans le navigateur via **Web Crypto API** (`PBKDF2-SHA256` + `AES-256-GCM`).
3. **Gestion des Identités & Accès (Keycloak IAM / SSO) :**
   * **OIDC Authorization Code + PKCE `S256`** avec validation `state`/`nonce` anti-CSRF et **MFA (TOTP / WebAuthn)** obligatoire.
   * **RBAC & Gouvernance IAM :** Rôles `SUPER_ADMIN`, `AUDITOR`, `CLIENT_RSSI`, `CLIENT_VIEWER` appliquant le **Moindre Privilège**, le **Besoin d'en Connaître (Need-to-Know)**, la **Défense en Profondeur** et le cycle **Joiner-Mover-Leaver (JML)**.
4. **Backend API & Workers (FastAPI + Celery + Redis) :**
   * Endpoints REST modulaires : `/api/v1/grc`, `/api/asm/scan`, `/api/v1/vault`, `/api/v1/ai/rag`.
   * Protection **Anti-SSRF** stricte sur le Scanner ASM (blocage IP privées `127.0.0.1`, `10.x`, `192.168.x`, `169.254.x`, `localhost`) avec timeouts courts (`5s`).
5. **Base de Données & Stockage Silo (PostgreSQL 16 `pgvector` + MinIO S3) :**
   * **Multi-Tenancy isolé :** Row-Level Security (RLS) par `tenant_id`.
   * **Journal d'Audit Immuable (`audit_logs`) :** Table append-only protégée par trigger PostgreSQL bloquant tout `UPDATE`/`DELETE`, avec chaînage cryptographique **SHA-256**.
   * **Stockage Objet S3 (`ct-zero-knowledge-vault`) :** Archive uniquement les blobs `.enc` chiffrés et les NDA signés.
6. **Intelligence Artificielle Souveraine & RAG (`Ollama` + `qwen3:8b` + `bge-m3` + `pgvector`) :**
   * 100 % auto-hébergé sur le réseau interne Docker (`ct_ollama`), vectorisation `bge-m3` (1024 dimensions) et recherche cosinus (`<=>`) cloisonnée par `tenant_id`.
   * **Règle d'or Zero-Knowledge :** L'IA n'accède jamais aux documents chiffrés `.enc` du Coffre-Fort.

---

## 3. Les 5 Piliers Fonctionnels & Workflow de Bout en Bout
1. **Onboarding & Workflow Complet :** Création Dossier Client & Offre (Admin `/grc`) → Acceptation & Signature électronique du NDA archivée dans MinIO/S3 avec notification Admin (Client `/`) → Dépôt de preuves & Maillage « Répondre une fois » → Audit ASM & Validation des preuves (Auditeur `/grc`) → Validation Human-in-the-Loop (RSSI / COMSI) & Livraison sécurisée au client.
2. **Audit GRC & Maillage « Répondre une fois » :** Une preuve couvre plusieurs référentiels (`ISO 27001`, `NIST CSF 2.0`, `Directive ANC`), recalculant automatiquement le Score de Maturité (0–100) + exports PDF, SoA CSV et OSCAL JSON.
3. **Scanner ASM Non-Intrusif (`Map → Prove → Risk`) :** Audit externe sans agent (DNS SPF/DMARC, TLS 1.3, HSTS/CSP) et conversion directe en Risque GRC.
4. **Cartographie des Données (démonstration de principe) :** Illustration des silos et flux Zero Trust à isoler, classification de principe des actifs sensibles (*Public, Interne, Confidentiel, Critique*) ; le registre des traitements connecté aux données réelles de l'organisation est sur la feuille de route (voir `docs/ETAT_REEL.md`).
5. **Coffre-Fort Zero-Knowledge & Copilote IA Souverain :** Chiffrement local AES-256-GCM en 4 étapes + génération de modèles de PSSI, PCA et Plans de Remédiation par `qwen3:8b` + `pgvector`.

---

## 4. Prompt Maître Réutilisable
> *« Tu travailles sur le projet **CyberTrust inc**, une plateforme souveraine de Gouvernance, Risque & Conformité (GRC), Scanner ASM et Coffre-Fort Zero-Knowledge. L'architecture repose sur Next.js 14 (TypeScript/Tailwind) avec séparation stricte entre le Portail Client (`/`) et la Console Auditeur (`/grc`), un backend FastAPI (Python 3.12), Keycloak (OIDC PKCE `S256` + MFA), PostgreSQL 16 avec `pgvector` et journal d'audit append-only chaîné SHA-256 (`audit_logs`), MinIO (stockage S3 chiffré AES-256-GCM côté client via Web Crypto API), et Ollama en local (`qwen3:8b` + `bge-m3`) avec validation humaine obligatoire par le RSSI (Human-in-the-Loop). Respecte strictement les principes Zero Trust, Anti-SSRF, Moindre Privilège et Zero-Knowledge sans jamais exposer de données en clair ni casser le schéma de base de données. »*
