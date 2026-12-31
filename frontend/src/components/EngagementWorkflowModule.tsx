"use client";

import React, { useState } from "react";
import {
  Building2, PlusCircle, FileSignature, CheckCircle2,
  Send, ShieldCheck, UserCheck, FileDown, AlertTriangle, Loader2,
} from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import {
  Engagement, createEngagement, submitAudit, rssiValidate, downloadEngagementPdf,
} from "@/lib/engagementsApi";

/** Dossiers client / offre / NDA / validation RSSI, pilotes par /api/v1/engagements en
 * PostgreSQL : plus aucune donnee en localStorage (constat #9), donc visibles de la meme
 * maniere dans deux navigateurs differents (auditeur et client). */
export function EngagementWorkflowModule({
  authFetch,
  engagements,
  onEngagementsChanged,
}: {
  authFetch: AuthFetch;
  engagements: Engagement[];
  onEngagementsChanged: () => void | Promise<void>;
}) {
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyEngagementId, setBusyEngagementId] = useState<string | null>(null);

  const [companyName, setCompanyName] = useState("");
  const [sector, setSector] = useState("Télécommunications");
  const [domain, setDomain] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [offerTitle, setOfferTitle] = useState("Audit Complet ISO 27001, NIST CSF 2.0 & Directive ANC");
  const [offerPrice, setOfferPrice] = useState("");

  const [auditorDrafts, setAuditorDrafts] = useState<Record<string, string>>({});
  const [rssiOpinions, setRssiOpinions] = useState<Record<string, string>>({});
  const [rssiDecisions, setRssiDecisions] = useState<Record<string, "APPROUVE" | "RESERVES">>({});

  const handleCreateClientAndOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !domain.trim() || !clientEmail.trim() || !offerPrice.trim()) return;
    setCreating(true);
    setCreateError(null);
    try {
      await createEngagement(authFetch, {
        company_name: companyName.trim(),
        sector,
        domain: domain.trim().toLowerCase(),
        client_email: clientEmail.trim().toLowerCase(),
        offer_title: offerTitle,
        offer_price: offerPrice.trim(),
      });
      setCompanyName("");
      setDomain("");
      setClientEmail("");
      setOfferPrice("");
      await onEngagementsChanged();
    } catch (err: any) {
      setCreateError(err.message || "Échec de la création du dossier.");
    } finally {
      setCreating(false);
    }
  };

  const handleSubmitToRssi = async (engId: string) => {
    const summary = auditorDrafts[engId]?.trim();
    if (!summary) {
      setActionError("Rédigez une synthèse d'audit avant de soumettre au RSSI.");
      return;
    }
    setBusyEngagementId(engId);
    setActionError(null);
    try {
      await submitAudit(authFetch, engId, summary);
      await onEngagementsChanged();
    } catch (err: any) {
      setActionError(err.message || "Échec de la soumission au RSSI.");
    } finally {
      setBusyEngagementId(null);
    }
  };

  const handleRssiValidateAndDeliver = async (eng: Engagement) => {
    const decision = rssiDecisions[eng.id] || "APPROUVE";
    const opinion = rssiOpinions[eng.id]?.trim();
    if (!opinion) {
      setActionError("Rédigez l'avis du RSSI / COMSI avant de valider.");
      return;
    }
    setBusyEngagementId(eng.id);
    setActionError(null);
    try {
      await rssiValidate(authFetch, eng.id, decision, opinion);
      await onEngagementsChanged();
    } catch (err: any) {
      setActionError(err.message || "Échec de la validation RSSI.");
    } finally {
      setBusyEngagementId(null);
    }
  };

  const handleDownloadPdf = async (eng: Engagement) => {
    setBusyEngagementId(eng.id);
    setActionError(null);
    try {
      const blob = await downloadEngagementPdf(authFetch, eng.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Rapport_Audit_CyberTrust_${eng.company_name.replace(/\s+/g, "_")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setActionError(err.message || "Échec du téléchargement du rapport PDF.");
    } finally {
      setBusyEngagementId(null);
    }
  };

  return (
    <div className="space-y-6">
      {actionError && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Création Dossier Client & Émission d'Offre */}
      <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <h2 className="text-sm font-extrabold flex items-center gap-2">
          <Building2 className="w-4 h-4 text-blue-600" />
          1. Créer un Dossier Client &amp; Émettre une Offre de Mission
        </h2>

        <form onSubmit={handleCreateClientAndOffer} className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <input
            required
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            placeholder="Nom de la compagnie"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
          />
          <input
            required
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domaine cible ASM (dont la propriété est confirmée)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
          />
          <input
            required
            type="email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="Email contact client"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
          />
          <input
            value={offerTitle}
            onChange={(e) => setOfferTitle(e.target.value)}
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 md:col-span-2"
          />
          <input
            required
            value={offerPrice}
            onChange={(e) => setOfferPrice(e.target.value)}
            placeholder="Prix / modalité de l'offre"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
          />
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center justify-center gap-1.5 bg-[#0A192F] hover:bg-slate-800 text-white font-bold rounded-lg px-4 py-2 md:col-span-3 disabled:opacity-60"
          >
            {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlusCircle className="w-4 h-4 text-emerald-400" />}
            {creating ? "Création..." : "Créer Dossier & Envoyer Offre"}
          </button>
        </form>
        {createError && <p className="text-xs text-red-600 font-semibold">{createError}</p>}
      </section>

      {/* Pipeline Auditeur -> Validation RSSI / COMSI (Human-in-the-Loop) -> Livraison Client */}
      <section className="space-y-4">
        <h2 className="text-sm font-extrabold flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-emerald-600" />
          2. Suivi des Missions &amp; Validation Humaine (Auditeur → RSSI / COMSI → Client)
        </h2>

        {engagements.length === 0 && (
          <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500">
            Aucun dossier client pour l&apos;instant. Créez-en un ci-dessus.
          </div>
        )}

        {engagements.map((eng) => {
          const busy = busyEngagementId === eng.id;
          return (
            <div key={eng.id} className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 text-xs">
              <div className="flex flex-wrap justify-between items-start gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-slate-400">{eng.id.slice(0, 8)} • {eng.tenant_code}</span>
                    <span className="px-2.5 py-0.5 rounded-full font-bold bg-blue-50 text-blue-700">{eng.company_name}</span>
                  </div>
                  <h3 className="text-base font-extrabold mt-1">{eng.offer_title}</h3>
                  <p className="text-slate-500">Domaine ASM : {eng.domain}</p>
                </div>
                <span className="px-3 py-1 rounded-full font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                  Étape : {eng.stage}
                </span>
              </div>

              {eng.nda_signed_at && (
                <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200 text-emerald-950 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <FileSignature className="w-4 h-4 text-emerald-600" />
                    NDA signé par {eng.nda_signed_by} ({eng.nda_signed_role}) le {eng.nda_signed_at}
                  </p>
                  <p className="font-mono text-[11px] text-emerald-800 break-all">SHA-256 : {eng.nda_sha256}</p>
                </div>
              )}

              {eng.stage === "OFFRE_ENVOYEE" && (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-900">
                  En attente : le client doit accepter l&apos;offre et signer le NDA sur le Portail Client.
                </div>
              )}

              {eng.stage === "NDA_SIGNE_EN_COURS_AUDIT" && (
                <div className="space-y-3 bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                  <p className="font-bold text-slate-800 dark:text-slate-200">
                    Phase Auditeur : Synthèse des preuves GRC &amp; constats ASM avant revue RSSI / COMSI
                  </p>
                  <textarea
                    rows={2}
                    value={auditorDrafts[eng.id] ?? ""}
                    onChange={(e) => setAuditorDrafts({ ...auditorDrafts, [eng.id]: e.target.value })}
                    placeholder="Synthèse réelle de l'audit (preuves validées, constats ASM, écarts restants)..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5"
                  />
                  <button
                    onClick={() => handleSubmitToRssi(eng.id)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Soumettre le Rapport au RSSI / COMSI
                  </button>
                </div>
              )}

              {eng.stage === "EN_ATTENTE_VALIDATION_RSSI" && (
                <div className="space-y-3 bg-amber-50/70 dark:bg-amber-500/10 p-4 rounded-xl border border-amber-300 dark:border-amber-700">
                  <p className="font-extrabold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    Validation Human-in-the-Loop requise — Avis du RSSI / COMSI
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    <strong>Note de l&apos;auditeur ({eng.auditor_submitted_at}) :</strong> {eng.auditor_summary}
                  </p>

                  <div className="flex flex-wrap gap-3 items-center">
                    <label className="font-bold">Décision COMSI / RSSI :</label>
                    <select
                      value={rssiDecisions[eng.id] || "APPROUVE"}
                      onChange={(e) => setRssiDecisions({ ...rssiDecisions, [eng.id]: e.target.value as any })}
                      className="rounded-lg border border-slate-300 bg-white dark:bg-slate-900 px-3 py-1.5 font-bold"
                    >
                      <option value="APPROUVE">APPROUVÉ POUR LIVRAISON CLIENT</option>
                      <option value="RESERVES">APPROUVÉ AVEC RÉSERVES MINEURES</option>
                    </select>
                  </div>

                  <textarea
                    rows={2}
                    value={rssiOpinions[eng.id] ?? ""}
                    onChange={(e) => setRssiOpinions({ ...rssiOpinions, [eng.id]: e.target.value })}
                    placeholder="Avis réel du RSSI / COMSI sur la conformité et l'autorisation de remise..."
                    className="w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-900 p-2.5"
                  />

                  <button
                    onClick={() => handleRssiValidateAndDeliver(eng)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 bg-[#10B981] hover:bg-emerald-600 text-white px-4 py-2 rounded-lg font-bold shadow-xs disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    Valider (RSSI) &amp; Publier au Client de manière sécurisée
                  </button>
                </div>
              )}

              {eng.stage === "LIVRE_AU_CLIENT" && (
                <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700 space-y-2">
                  <div className="flex flex-wrap justify-between items-center gap-2">
                    <p className="font-extrabold text-emerald-800 dark:text-emerald-300">
                      ✔ Rapport Validé par {eng.rssi_signed_by} ({eng.rssi_decision}) et livré sur le Portail Client
                    </p>
                    <button
                      onClick={() => handleDownloadPdf(eng)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 bg-[#1D4ED8] text-white px-3 py-1.5 rounded-lg font-bold disabled:opacity-60"
                    >
                      {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileDown className="w-3.5 h-3.5" />}
                      Télécharger le Rapport PDF
                    </button>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300"><strong>Avis RSSI :</strong> {eng.rssi_opinion}</p>
                  <p className="font-mono text-[10px] text-emerald-800 dark:text-emerald-400 break-all">
                    Signature SHA-256 : {eng.report_signature_sha256}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
