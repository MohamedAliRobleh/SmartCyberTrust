import { Engagement } from "./engagementsApi";
import { VaultDocument } from "./vaultApi";
import { AppNotification } from "./useNotifications";

/** Un message = un evenement reel du dossier, jamais un texte de demonstration. */
export interface InboxMessage extends AppNotification {
  engagement?: Engagement;
  doc?: VaultDocument;
}

export function buildMessages(engagements: Engagement[], docs: VaultDocument[]): InboxMessage[] {
  const out: InboxMessage[] = [];
  for (const e of engagements) {
    const base = { engagement: e, dateLabel: "" as const };
    out.push({ ...base, id: `offer:${e.id}`, kind: "offer", title: "Nouvelle offre de mission", preview: e.offer_title, date: e.created_at });
    if (e.nda_signed_at) out.push({ ...base, id: `signed:${e.id}`, kind: "signed", silent: true, title: "Accord signé, l'audit commence", preview: "Vous pouvez déposer vos documents.", date: e.nda_signed_at });
    if (e.auditor_submitted_at) out.push({ ...base, id: `submitted:${e.id}`, kind: "submitted", title: "Synthèse remise au RSSI", preview: "L'auditeur a terminé son travail.", date: e.auditor_submitted_at });
    if (e.rssi_validated_at) out.push({ ...base, id: `report:${e.id}`, kind: "report", title: "Votre rapport d'audit est disponible", preview: e.offer_title, date: e.rssi_validated_at });
  }
  for (const d of docs) {
    if (d.is_nda || d.validation_status === "Proposée") continue;
    const refused = d.validation_status === "Rejetée";
    const name = d.name.replace(/\.enc$/, "");
    // La date de la decision n'est pas enregistree en base : on affiche celle du depot, en le disant.
    out.push({ id: `doc:${d.id}:${d.validation_status}`, kind: refused ? "refused" : "accepted", title: refused ? "Document refusé" : "Document validé", preview: name, date: d.created_at, dateLabel: "Document déposé le ", doc: d });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
