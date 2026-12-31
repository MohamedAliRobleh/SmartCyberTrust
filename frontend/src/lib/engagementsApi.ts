import { AuthFetch, readApiError } from "./apiClient";

export type EngagementStage =
  | "OFFRE_ENVOYEE"
  | "NDA_SIGNE_EN_COURS_AUDIT"
  | "EN_ATTENTE_VALIDATION_RSSI"
  | "LIVRE_AU_CLIENT";

export interface Organization {
  id: string;
  tenant_code: string;
  name: string;
  sector: string;
  domain: string;
}

/** Reflete exactement _engagement_to_dict() cote backend (app/main.py) : ces dossiers
 * client / offre / NDA / validation RSSI vivent desormais en PostgreSQL, plus en
 * localStorage (constat #9 — aucun partage entre deux navigateurs auparavant). */
export interface Engagement {
  id: string;
  tenant_code: string;
  company_name: string;
  sector: string;
  domain: string;
  org_id: string;
  offer_title: string;
  offer_price: string;
  frameworks: string[];
  stage: EngagementStage;
  created_at: string;
  nda_signed_by: string | null;
  nda_signed_role: string | null;
  nda_signed_at: string | null;
  nda_sha256: string | null;
  auditor_summary: string | null;
  auditor_submitted_at: string | null;
  rssi_decision: "APPROUVE" | "RESERVES" | null;
  rssi_opinion: string | null;
  rssi_signed_by: string | null;
  rssi_validated_at: string | null;
  report_signature_sha256: string | null;
}

async function unwrap<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) throw new Error(await readApiError(res, fallback));
  return res.json();
}

export async function listOrganizations(authFetch: AuthFetch): Promise<Organization[]> {
  const res = await authFetch("/api/v1/organizations");
  return unwrap(res, "Impossible de charger les organisations.");
}

export async function listEngagements(authFetch: AuthFetch): Promise<Engagement[]> {
  const res = await authFetch("/api/v1/engagements");
  return unwrap(res, "Impossible de charger les dossiers clients.");
}

export async function createEngagement(
  authFetch: AuthFetch,
  payload: {
    company_name: string;
    sector: string;
    domain: string;
    client_email: string;
    offer_title: string;
    offer_price: string;
    frameworks?: string[];
  }
): Promise<Engagement> {
  const res = await authFetch("/api/v1/engagements", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return unwrap(res, "Échec de la création du dossier client.");
}

export async function signNda(
  authFetch: AuthFetch,
  engagementId: string,
  payload: { signer_name: string; signer_role: string; nda_object_key: string; nda_sha256: string }
): Promise<Engagement> {
  const res = await authFetch(`/api/v1/engagements/${engagementId}/nda`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return unwrap(res, "Échec de la signature du NDA.");
}

export async function submitAudit(authFetch: AuthFetch, engagementId: string, summary: string): Promise<Engagement> {
  const res = await authFetch(`/api/v1/engagements/${engagementId}/submit-audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ summary }),
  });
  return unwrap(res, "Échec de la soumission au RSSI.");
}

export async function rssiValidate(
  authFetch: AuthFetch,
  engagementId: string,
  decision: "APPROUVE" | "RESERVES",
  opinion: string
): Promise<Engagement> {
  const res = await authFetch(`/api/v1/engagements/${engagementId}/rssi-validate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision, opinion }),
  });
  return unwrap(res, "Échec de la validation RSSI.");
}

export async function downloadEngagementPdf(authFetch: AuthFetch, engagementId: string): Promise<Blob> {
  const res = await authFetch(`/api/v1/grc/report/pdf/engagement/${engagementId}`);
  if (!res.ok) throw new Error(await readApiError(res, "Échec du téléchargement du rapport PDF."));
  return res.blob();
}
