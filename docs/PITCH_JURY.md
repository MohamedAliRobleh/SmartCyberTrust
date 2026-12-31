# Dossier de Présentation — CyberTrust GRC (CyberTrust - CT inc)

## 1. Problématique
La transformation numérique des institutions publiques, banques, opérateurs télécoms et PME crée un besoin urgent de conformité (ISO 27001, NIST CSF, directives de l'ANC) et de protection des données sensibles. Or, la majorité des organisations manquent d'outils souverains accessibles pour mesurer leur maturité cyber et sécuriser leurs échanges critiques.

## 2. Notre Solution : CyberTrust GRC
Développée par **CyberTrust - CT inc**, la plateforme réunit 4 capacités clés dans un environnement souverain :
1. **Audit GRC Dynamique :** Calcul instantané du score de maturité cyber et génération d'un plan d'action priorisé.
2. **Scanner ASM en Direct :** Vérification automatisée et non-intrusive de la surface d'attaque externe (certificats TLS 1.3, anti-usurpation email SPF/DMARC, en-têtes HTTP).
3. **Cartographie des Données (démonstration de principe) :** Illustration des silos et flux Zero Trust à isoler ; le registre des traitements connecté aux données réelles de l'organisation est sur la feuille de route (voir `docs/ETAT_REEL.md`).
4. **Coffre-Fort Zero-Knowledge :** Partage et archivage chiffré de bout en bout (AES-256-GCM côté client) : le serveur ne détient jamais la phrase secrète ni la clé de déchiffrement, seulement des blobs chiffrés.

## 3. Modèle Économique & Déploiement
- **Offre Découverte (Gratuite) :** Diagnostic de maturité GRC de base et scan ASM rapide pour sensibiliser les PME.
- **Offre Entreprise / Secteur Critique (SaaS / On-Premise) :** Audits complets, monitoring continu, coffre-fort Zero-Knowledge et hébergement souverain.
