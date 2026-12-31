# CyberTrust GRC — CyberTrust - CT inc

Plateforme souveraine d'audit de conformité (ISO 27001 / NIST CSF 2.0), de surveillance de surface d'attaque (ASM) et de protection des données (Coffre-fort Zero-Knowledge).

**État réel du code, ce qui est demo/feuille de route, et comment tester : voir [`docs/ETAT_REEL.md`](docs/ETAT_REEL.md), [`docs/GUIDE_TEST.md`](docs/GUIDE_TEST.md) et [`docs/DEMO_5_MIN.md`](docs/DEMO_5_MIN.md).**

## Adresses

Les trois plateformes passent par un seul port, **8443**, en HTTPS :
- Espace client : `https://localhost:8443/`
- Console GRC (auditeur et RSSI) : `https://localhost:8443/grc`
- Keycloak (compte, MFA, administration) : `https://localhost:8443/auth/`

Liste complète des ports : [`docs/GUIDE_TEST.md`](docs/GUIDE_TEST.md), section 4.

## Architecture (code réel, voir `docs/ETAT_REEL.md` pour le détail)
- `frontend/` : Next.js 14, TypeScript, Tailwind CSS ; chiffrement Zero-Knowledge (Web Crypto API, AES-256-GCM) côté navigateur.
- `backend/` : FastAPI (Python 3.12, SQLAlchemy, PostgreSQL + Row-Level Security forcée). Le scan ASM s'exécute de façon synchrone dans le processus API (pas de file Celery séparée pour l'instant — `redis` tourne dans `docker-compose.yml` mais n'est pas encore utilisé par le code).
- `infra/` : Docker Compose, Caddy (reverse-proxy + TLS 1.3 local), Keycloak (IAM/SSO, MFA TOTP imposée par défaut), PostgreSQL 16 + pgvector, RustFS (stockage S3 pour le coffre-fort chiffré), Ollama (copilote IA souverain).
