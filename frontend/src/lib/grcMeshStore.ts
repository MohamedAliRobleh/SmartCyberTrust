export type FrameworkId = "ISO 27001" | "NIST CSF 2.0" | "Directive ANC";

export interface GrcRequirement {
  code: string;
  framework: FrameworkId;
  title: string;
  description: string;
}

export const GRC_REQUIREMENTS: GrcRequirement[] = [
  { code: "ISO A.5.1", framework: "ISO 27001", title: "Politiques de sécurité de l'information", description: "Existence d'une gouvernance formelle, statuts juridiques et responsabilités approuvées par la direction." },
  { code: "ISO A.5.15", framework: "ISO 27001", title: "Contrôle d'accès & Moindre Privilège", description: "Attribution des droits selon le besoin d'en connaître et authentification forte (MFA)." },
  { code: "ISO A.8.13", framework: "ISO 27001", title: "Sauvegarde des informations", description: "Copies de sauvegarde régulières, chiffrées et testées selon une politique documentée." },
  { code: "NIST GV.OC", framework: "NIST CSF 2.0", title: "Contexte organisationnel & Gouvernance", description: "Identification des obligations légales, réglementaires et contractuelles de l'organisation." },
  { code: "NIST PR.AA", framework: "NIST CSF 2.0", title: "Gestion des identités et des accès", description: "Vérification des identités, gestion du cycle de vie (JML) et contrôle d'accès." },
  { code: "NIST PR.DS", framework: "NIST CSF 2.0", title: "Protection des données (Repos & Transit)", description: "Confidentialité et intégrité des données sensibles assurées par chiffrement et sauvegardes." },
  { code: "ANC-01", framework: "Directive ANC", title: "Conformité institutionnelle & Souveraineté", description: "Enregistrement légal, hébergement souverain et gouvernance nationale de cybersécurité." },
  { code: "ANC-04", framework: "Directive ANC", title: "Continuité d'activité & Résilience", description: "Procédures de sauvegarde hors-ligne et plan de reprise d'activité (PRA/PCA)." },
  { code: "ANC-07", framework: "Directive ANC", title: "Notification des incidents (72h)", description: "Processus de détection, journalisation et signalement à l'autorité sous 72 heures." },
];

/** Calcule les pourcentages de couverture par référentiel a partir des VRAIS documents
 * persistes en base (plus de données d'exemple figées en localStorage, constat #9). */
export function computeMeshMetrics(docs: { requirement_codes: string[]; validation_status: string }[]) {
  const validatedDocs = docs.filter((d) => d.validation_status === "Validée");
  const validatedCodes = new Set<string>();
  validatedDocs.forEach((d) => d.requirement_codes.forEach((c) => validatedCodes.add(c)));

  const allLinkedCodes = new Set<string>();
  docs.forEach((d) => d.requirement_codes.forEach((c) => allLinkedCodes.add(c)));

  const calcFrameworkPct = (fw: FrameworkId) => {
    const fwReqs = GRC_REQUIREMENTS.filter((r) => r.framework === fw);
    if (fwReqs.length === 0) return 0;
    const covered = fwReqs.filter((r) => validatedCodes.has(r.code)).length;
    return Math.round((covered / fwReqs.length) * 100);
  };

  const isoPct = calcFrameworkPct("ISO 27001");
  const nistPct = calcFrameworkPct("NIST CSF 2.0");
  const ancPct = calcFrameworkPct("Directive ANC");
  const maturityScore = Math.round((isoPct + nistPct + ancPct) / 3);

  return {
    isoPct,
    nistPct,
    ancPct,
    maturityScore,
    totalRequirementsCovered: allLinkedCodes.size,
    validatedRequirementsCount: validatedCodes.size,
    totalDocumentsCount: docs.length,
    validatedDocumentsCount: validatedDocs.length,
  };
}
