export type EngagementStage =
  | "OFFRE_ENVOYEE"
  | "NDA_SIGNE_EN_COURS_AUDIT"
  | "EN_ATTENTE_VALIDATION_RSSI"
  | "LIVRE_AU_CLIENT";

export interface ClientEngagement {
  id: string;
  tenantCode: string;
  companyName: string;
  sector: string;
  domain: string;
  clientEmail: string;
  offerTitle: string;
  offerPrice: string;
  frameworks: string[];
  stage: EngagementStage;
  ndaSignedBy?: string;
  ndaSignedRole?: string;
  ndaSignedAt?: string;
  ndaS3Id?: string;
  ndaSha256?: string;
  auditorSummary?: string;
  auditorSubmittedAt?: string;
  rssiDecision?: "APPROUVE" | "RESERVES";
  rssiOpinion?: string;
  rssiSignedBy?: string;
  rssiValidatedAt?: string;
  reportSignatureSha256?: string;
}

export interface AdminNotification {
  id: string;
  title: string;
  message: string;
  s3VaultId?: string;
  sha256?: string;
  createdAt: string;
  read: boolean;
}

const WORKFLOW_KEY = "ct_grc_engagements_v1";
const NOTIF_KEY = "ct_grc_admin_notifs_v1";

export const INITIAL_ENGAGEMENTS: ClientEngagement[] = [
  {
    id: "ENG-2026-01",
    tenantCode: "Tenant #01",
    companyName: "Banque Nationale",
    sector: "Finance",
    domain: "anc.dj",
    clientEmail: "direction@entreprise-client.dj",
    offerTitle: "Pack Conformité ISO/IEC 27001, NIST CSF 2.0 & Directives ANC",
    offerPrice: "Inclus — Contrat Cadre 2026",
    frameworks: ["ISO 27001", "NIST CSF 2.0", "Directive ANC"],
    stage: "OFFRE_ENVOYEE",
  },
];

export function loadEngagements(): ClientEngagement[] {
  if (typeof window === "undefined") return INITIAL_ENGAGEMENTS;
  try {
    const raw = window.localStorage.getItem(WORKFLOW_KEY);
    if (!raw) {
      window.localStorage.setItem(WORKFLOW_KEY, JSON.stringify(INITIAL_ENGAGEMENTS));
      return INITIAL_ENGAGEMENTS;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : INITIAL_ENGAGEMENTS;
  } catch {
    return INITIAL_ENGAGEMENTS;
  }
}

export function saveEngagements(items: ClientEngagement[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(WORKFLOW_KEY, JSON.stringify(items));
}

export function loadAdminNotifications(): AdminNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(NOTIF_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function pushAdminNotification(notif: AdminNotification) {
  if (typeof window === "undefined") return;
  const existing = loadAdminNotifications();
  window.localStorage.setItem(NOTIF_KEY, JSON.stringify([notif, ...existing]));
}

export function markAllNotificationsRead() {
  if (typeof window === "undefined") return;
  const updated = loadAdminNotifications().map((n) => ({ ...n, read: true }));
  window.localStorage.setItem(NOTIF_KEY, JSON.stringify(updated));
}

export async function computeTextSha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
