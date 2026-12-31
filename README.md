# CyberTrust GRC — CyberTrust - CT inc

Plateforme souveraine d'audit de conformité (ISO 27001 / NIST CSF 2.0), de surveillance de surface d'attaque (ASM) et de protection des données (Coffre-fort Zero-Knowledge).

## Architecture
- `frontend/` : Next.js (TypeScript, Tailwind CSS, Web Crypto API AES-256-GCM)
- `backend/` : FastAPI (Python, SQLAlchemy, PostgreSQL RLS, Validation stricte)
- `worker-asm/` : Celery + Redis (Audit non-intrusif TLS, DNS, DMARC/SPF, HTTP Headers)
- `infra/` : Docker Compose, Caddy (TLS), Keycloak (IAM/MFA), PostgreSQL, MinIO
