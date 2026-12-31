# Architecture Technique — CyberTrust GRC (CyberTrust - CT inc)

## 1. Vue d'ensemble
CyberTrust GRC est une plateforme modulaire conteneurisée reposant sur une séparation stricte des responsabilités :
- **Passerelle Reverse Proxy (`ct_gateway` - Caddy 2) :** Point d'entrée unique appliquant les en-têtes de sécurité OWASP (`HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`).
- **Interface Web (`ct_frontend` - Next.js / TypeScript) :** Tableaux de bord analytiques et module cryptographique **Zero-Knowledge** exécuté localement via la *Web Crypto API*.
- **API & Moteurs Métier (`ct_backend` - FastAPI Python) :** Évaluation de maturité GRC (ISO/IEC 27001, NIST CSF 2.0, Directives ANC) et scanner ASM non-intrusif (TLS, DNS SPF/DMARC, En-têtes HTTP).
- **Persistance & Stockage Souverain (`ct_postgres` & `ct_s3_vault`) :** PostgreSQL 16 avec isolation multi-tenant (*Row-Level Security*) et stockage objet S3 compatible pour les archives chiffrées.
- **Gestion des Identités (`ct_keycloak`) :** Fournisseur SSO/IAM prêt pour l'authentification multifacteur (MFA / WebAuthn / TOTP).
