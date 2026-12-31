#!/bin/bash
# Prepare un fichier .env pret a l'emploi pour un testeur (jury, nouvelle machine) :
# copie .env.example puis remplace chaque valeur "CHANGE_ME_*" par un mot de passe
# aleatoire fort. Ne touche jamais a un .env deja present (pas d'ecrasement silencieux).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
    echo ".env existe deja : rien a faire (supprimez-le d'abord si vous voulez le regenerer)."
    exit 0
fi

cp .env.example .env

while IFS= read -r line; do
    if [[ "$line" =~ ^([A-Z_]+)=CHANGE_ME ]]; then
        key="${BASH_REMATCH[1]}"
        val="$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | cut -c1-24)"
        # Portable entre GNU sed (Linux/Git Bash) et BSD sed (macOS) : fichier de sauvegarde
        # temporaire explicite plutot que la syntaxe -i qui differe entre les deux.
        sed "s|^${key}=.*|${key}=${val}|" .env > .env.tmp && mv .env.tmp .env
    fi
done < .env.example

echo ".env cree avec des mots de passe generes aleatoirement."
echo "Ouvrez .env dans un editeur de texte si vous avez besoin de voir un mot de passe (ex. DEMO_AUDITOR_PASSWORD)."
