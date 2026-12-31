# Architecture Technique — CyberTrust GRC (CyberTrust - CT inc)

## 1. Vue d'ensemble
CyberTrust GRC est une plateforme modulaire conteneurisée reposant sur une séparation stricte des responsabilités :
- **Passerelle Reverse Proxy (`ct_gateway` - Caddy 2) :** Point d'entrée unique en **TLS 1.3 réel** (`https://localhost:8443`, CA interne Caddy persistée, redirection 301 depuis le HTTP clair), appliquant les en-têtes de sécurité OWASP (`HSTS`, `CSP` sans `unsafe-eval`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`). Keycloak est servi sous la même origine (`/auth/*`) pour éviter tout blocage mixed-content lors de l'échange de jeton OIDC.
- **Interface Web (`ct_frontend` - Next.js 14 / TypeScript) :** Tableaux de bord analytiques et module cryptographique **Zero-Knowledge** exécuté localement via la *Web Crypto API* (AES-256-GCM, phrase secrète jamais transmise).
- **API & Moteurs Métier (`ct_backend` - FastAPI Python) :** Évaluation de maturité GRC (ISO/IEC 27001, NIST CSF 2.0, Directives ANC) et scanner ASM non-intrusif (TLS, DNS, en-têtes HTTP) avec anti-SSRF serveur réel (résolution + validation d'IP publique, revalidation à chaque redirection).
- **Persistance & Stockage Souverain (`ct_postgres` & `ct_s3_vault`) :** PostgreSQL 16 avec isolation multi-tenant par **Row-Level Security forcée** (rôle applicatif restreint `ct_app`, distinct du propriétaire des tables — voir `infra/postgres/04_app_role_rls.sh`) et stockage objet S3 compatible pour les archives chiffrées. Journal d'audit `audit_logs` en chaîne de hachage SHA-256 append-only, vérifiable via `verify_audit_chain()`.
- **Gestion des Identités (`ct_keycloak`) :** Fournisseur SSO/IAM (royaume, rôles RBAC et clients SPA provisionnés par `infra/keycloak/init-iam.sh`), authentification multifacteur TOTP imposée par défaut à tous les comptes, démo comprise (désactivable avec `MFA_REQUIRED=false` pour un testeur sans téléphone — voir `docs/GUIDE_TEST.md`).

État détaillé (annoncé / réel / feuille de route) : voir `docs/ETAT_REEL.md`.
