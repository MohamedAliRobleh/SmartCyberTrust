export type FrameworkId = "ISO 27001" | "NIST CSF 2.0" | "Directive ANC";
export type ValidationStatus = "Proposée" | "Validée" | "Rejetée";

export interface GrcRequirement {
  code: string;
  framework: FrameworkId;
  title: string;
  description: string;
}

export interface EvidenceDocument {
  id: string;
  name: string;
  size: string;
  hash: string;
  fullHash: string;
  date: string;
  uploadedBy: string;
  requirementCodes: string[];
  validationStatus: ValidationStatus;
  reviewerNote?: string;
  isBackend?: boolean;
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

export const INITIAL_EVIDENCE_DOCS: EvidenceDocument[] = [
  {
    id: "c1",
    name: "Statuts_et_Registre_Commerce.pdf.enc",
    size: "3,4 Mo",
    hash: "91a4b2...e810",
    fullHash: "91a4b2c78f03d419e82104b5a7c93d1208f4e2a17b89c3d4567890abcde810",
    date: "28 déc. 2026",
    uploadedBy: "direction@entreprise-client.dj",
    requirementCodes: ["ISO A.5.1", "NIST GV.OC", "ANC-01"],
    validationStatus: "Validée",
    reviewerNote: "Pièce officielle conforme et vérifiée par le pôle audit.",
  },
  {
    id: "c2",
    name: "Procedure_Sauvegarde_Interne.docx.enc",
    size: "1,2 Mo",
    hash: "5c8d11...44a9",
    fullHash: "5c8d11e49a20b731f64829c0e1d74a8539b2c6f10e84d92716354890abcd44a9",
    date: "20 déc. 2026",
    uploadedBy: "direction@entreprise-client.dj",
    requirementCodes: ["ISO A.8.13", "NIST PR.DS", "ANC-04"],
    validationStatus: "Proposée",
  },
];

const STORAGE_KEY = "ct_grc_evidence_mesh_v1";

export function loadEvidenceMesh(): EvidenceDocument[] {
  if (typeof window === "undefined") return INITIAL_EVIDENCE_DOCS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_EVIDENCE_DOCS));
      return INITIAL_EVIDENCE_DOCS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_EVIDENCE_DOCS;
  } catch {
    return INITIAL_EVIDENCE_DOCS;
  }
}

export function saveEvidenceMesh(docs: EvidenceDocument[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
  } catch {
    // Ignore storage quota errors
  }
}

export function computeMeshMetrics(docs: EvidenceDocument[]) {
  const validatedDocs = docs.filter((d) => d.validationStatus === "Validée");
  const validatedCodes = new Set<string>();
  validatedDocs.forEach((d) => d.requirementCodes.forEach((c) => validatedCodes.add(c)));

  const allLinkedCodes = new Set<string>();
  docs.forEach((d) => d.requirementCodes.forEach((c) => allLinkedCodes.add(c)));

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
