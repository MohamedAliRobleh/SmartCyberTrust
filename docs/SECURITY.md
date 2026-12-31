# Politique Security-by-Design — CyberTrust - CT inc

## 1. Cryptographie Zero-Knowledge
- **Dérivation de clé :** PBKDF2-HMAC-SHA256 (150 000 itérations, sel aléatoire 128 bits par fichier).
- **Chiffrement symétrique :** AES-256-GCM avec vecteur d'initialisation (IV) unique de 96 bits généré côté client.
- **Intégrité :** Empreinte SHA-256 calculée avant chiffrement et enregistrée pour audit.
- **Souveraineté :** La phrase secrète ne quitte jamais le navigateur ; le serveur S3 ne stocke que des blobs chiffrés illisibles.

## 2. Durcissement des Conteneurs & Réseau
- Exécution des processus applicatifs (`backend`, `frontend`) sous utilisateurs non-privilégiés (`UID 10001` / `1001`).
- Exposition réseau strictement limitée à l'interface locale (`127.0.0.1`) derrière le reverse proxy Caddy.
- Validation stricte des entrées via Pydantic (protection contre l'injection de commandes et SSRF sur le scanner ASM).
