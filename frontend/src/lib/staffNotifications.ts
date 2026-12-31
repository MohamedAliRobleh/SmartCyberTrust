import { Engagement } from "./engagementsApi";
import { VaultDocument } from "./vaultApi";
import { AppNotification } from "./useNotifications";

export interface StaffNotification extends AppNotification {
  target: "engagements" | "evidence";
  engagementId: string | null;
}

/** Ce que les autres ont fait et qui concerne ce role ; jamais ses propres actions. */
export function buildStaffNotifications(engagements: Engagement[], docs: VaultDocument[], isRssi: boolean, ownEmail: string): StaffNotification[] {
  const out: StaffNotification[] = [];
  for (const e of engagements) {
    const base = { preview: e.company_name, dateLabel: "" as const, target: "engagements" as const, engagementId: e.id };
    if (isRssi) {
      if (e.auditor_submitted_at && e.stage === "EN_ATTENTE_VALIDATION_RSSI") out.push({ ...base, id: `todo:${e.id}:${e.auditor_submitted_at}`, kind: "submitted", title: "Une synthèse attend votre avis", date: e.auditor_submitted_at });
      continue;
    }
    if (e.nda_signed_at) out.push({ ...base, id: `nda:${e.id}`, kind: "signed", title: "Accord de confidentialité signé", date: e.nda_signed_at });
    if (e.rssi_validated_at) out.push({ ...base, id: `avis:${e.id}`, kind: "report", title: "Le RSSI a rendu son avis", date: e.rssi_validated_at });
  }
  if (!isRssi) {
    for (const d of docs) {
      if (d.is_nda || !d.org_id || d.uploaded_by_email === ownEmail || d.validation_status !== "Proposée") continue;
      const owner = engagements.find((e) => e.id === d.engagement_id) ?? engagements.find((e) => e.org_id === d.org_id);
      out.push({ id: `piece:${d.id}`, kind: "evidence", title: "Nouvelle preuve à examiner", preview: `${owner ? `${owner.company_name} : ` : ""}${d.name.replace(/\.enc$/, "")}`, date: d.created_at, dateLabel: "", target: "evidence", engagementId: owner?.id ?? null });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
