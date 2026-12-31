from pydantic import BaseModel, Field


class GRCAuditInput(BaseModel):
    organization_name: str = Field(..., min_length=2, max_length=150)
    sector: str = Field(..., description="Finance, Santé, Administration, PME, Télécoms")
    mfa_enabled: bool
    encryption_at_rest: bool
    incident_response_plan: bool
    regular_backups: bool
    staff_phishing_training: bool
    access_review_quarterly: bool


def evaluate_grc_maturity(data: GRCAuditInput) -> dict:
    weights = {
        "mfa_enabled": (20, "Déployer l'authentification multifacteur (MFA) sur tous les comptes critiques (ISO 27001 A.9)", "CRITIQUE"),
        "encryption_at_rest": (20, "Activer le chiffrement AES-256 au repos pour les bases de données et sauvegardes (Loi Protection Données)", "CRITIQUE"),
        "regular_backups": (20, "Mettre en place des sauvegardes immuables hors-ligne selon la règle 3-2-1 (NIST PR.IP-4)", "ÉLEVÉE"),
        "incident_response_plan": (15, "Formaliser et tester un Plan de Réponse aux Incidents (PCA/PRA) avec l'ANC", "ÉLEVÉE"),
        "access_review_quarterly": (15, "Instaurer une revue trimestrielle des droits d'accès privilégiés (Principe du Moindre Privilège)", "MOYENNE"),
        "staff_phishing_training": (10, "Lancer des campagnes de sensibilisation anti-phishing pour les collaborateurs", "MOYENNE"),
    }

    score = 0
    remediation_plan = []
    payload = data.model_dump()

    for field, (points, action_title, priority) in weights.items():
        if payload.get(field):
            score += points
        else:
            remediation_plan.append({
                "control": field,
                "recommendation": action_title,
                "priority": priority,
                "status": "À planifier",
            })

    maturity_label = (
        "Exemplaire" if score >= 85
        else "Satisfaisante" if score >= 65
        else "En développement" if score >= 40
        else "Critique"
    )

    # Alignement par referentiel = moyenne des controles qui relevent de ce referentiel
    # (pas une formule inventee sur le score global). Mapping de controles a verifier/etoffer
    # avec un referentiel officiel avant de le presenter comme une certification (voir regles projet).
    iso_controls = ["mfa_enabled", "encryption_at_rest", "access_review_quarterly"]
    nist_controls = ["encryption_at_rest", "regular_backups", "incident_response_plan"]

    def alignment_pct(controls: list[str]) -> int:
        total = len(controls)
        met = sum(1 for c in controls if payload.get(c))
        return round(100 * met / total) if total else 0

    return {
        "platform": "CyberTrust GRC — CyberTrust - CT inc",
        "organization": data.organization_name,
        "sector": data.sector,
        "maturity_score": score,
        "maturity_level": maturity_label,
        "iso27001_alignment": alignment_pct(iso_controls),
        "nist_csf_alignment": alignment_pct(nist_controls),
        "remediation_plan": remediation_plan,
    }
