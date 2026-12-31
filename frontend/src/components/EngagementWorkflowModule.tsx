"use client";

import React, { useState, useEffect } from "react";
import {
  Building2, PlusCircle, Bell, FileSignature, CheckCircle2,
  Send, ShieldCheck, UserCheck, FileDown, Sparkles,
} from "lucide-react";
import {
  ClientEngagement,
  AdminNotification,
  loadEngagements,
  saveEngagements,
  loadAdminNotifications,
  markAllNotificationsRead,
  computeTextSha256,
} from "@/lib/workflowStore";

export function EngagementWorkflowModule({
  onDownloadPdf,
}: {
  onDownloadPdf: () => void;
}) {
  const [engagements, setEngagements] = useState<ClientEngagement[]>([]);
  const [notifications, setNotifications] = useState<AdminNotification[]>([]);

  // Formulaire création dossier client + offre
  const [companyName, setCompanyName] = useState("");
  const [sector, setSector] = useState("Télécommunications");
  const [domain, setDomain] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [offerTitle, setOfferTitle] = useState("Audit Complet ISO 27001, NIST CSF 2.0 & Directive ANC");
  const [offerPrice, setOfferPrice] = useState("1 200 000 DJF — Forfait Audit");

  // États Auditeur & RSSI (Human-in-the-Loop)
  const [auditorDrafts, setAuditorDrafts] = useState<Record<string, string>>({});
  const [rssiOpinions, setRssiOpinions] = useState<Record<string, string>>({});
  const [rssiDecisions, setRssiDecisions] = useState<Record<string, "APPROUVE" | "RESERVES">>({});

  useEffect(() => {
    setEngagements(loadEngagements());
    setNotifications(loadAdminNotifications());
  }, []);

  const handleCreateClientAndOffer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim() || !domain.trim() || !clientEmail.trim()) return;

    const nextNum = engagements.length + 1;
    const newEng: ClientEngagement = {
      id: `ENG-2026-0${nextNum}`,
      tenantCode: `Tenant #0${nextNum}`,
      companyName: companyName.trim(),
      sector,
      domain: domain.trim().toLowerCase(),
      clientEmail: clientEmail.trim(),
      offerTitle,
      offerPrice,
      frameworks: ["ISO 27001", "NIST CSF 2.0", "Directive ANC"],
      stage: "OFFRE_ENVOYEE",
    };

    const updated = [newEng, ...engagements];
    setEngagements(updated);
    saveEngagements(updated);
    setCompanyName("");
    setDomain("");
    setClientEmail("");
  };

  const handleSubmitToRssi = (engId: string) => {
    const summary =
      auditorDrafts[engId] ||
      "Audit documentaire et technique (ASM + Preuves SHA-256) achevé. Conformité globale satisfaisante avec 2 recommandations mineures.";
    const updated = engagements.map((e) =>
      e.id === engId
        ? {
            ...e,
            stage: "EN_ATTENTE_VALIDATION_RSSI" as const,
            auditorSummary: summary,
            auditorSubmittedAt: new Date().toLocaleString("fr-CA"),
          }
        : e
    );
    setEngagements(updated);
    saveEngagements(updated);
  };

  const handleRssiValidateAndDeliver = async (eng: ClientEngagement) => {
    const decision = rssiDecisions[eng.id] || "APPROUVE";
    const opinion =
      rssiOpinions[eng.id] ||
      "Avis favorable du RSSI / COMSI : les contrôles critiques (MFA, chiffrement AES-256, sauvegarde) sont prouvés et conformes aux exigences ANC.";
    const validatedAt = new Date().toLocaleString("fr-CA");
    const sig = await computeTextSha256(`${eng.id}|${eng.companyName}|${decision}|${opinion}|${validatedAt}`);

    const updated = engagements.map((e) =>
      e.id === eng.id
        ? {
            ...e,
            stage: "LIVRE_AU_CLIENT" as const,
            rssiDecision: decision,
            rssiOpinion: opinion,
            rssiSignedBy: "RSSI / COMSI — CyberTrust inc",
            rssiValidatedAt: validatedAt,
            reportSignatureSha256: sig,
          }
        : e
    );
    setEngagements(updated);
    saveEngagements(updated);
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      {/* Notifications Admin (NDA Signé & Archivé dans MinIO/S3) */}
      <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold flex items-center gap-2">
            <Bell className="w-4 h-4 text-emerald-600" />
            Notifications Admin &amp; Silo NDA MinIO/S3
            {unreadCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-500 text-white">
                {unreadCount} nouvelle(s)
              </span>
            )}
          </h2>
          {notifications.length > 0 && (
            <button
              onClick={() => {
                markAllNotificationsRead();
                setNotifications(loadAdminNotifications());
              }}
              className="text-xs font-bold text-blue-600 hover:underline"
            >
              Marquer tout comme lu
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500">
            Aucune notification pour l&apos;instant. Dès qu&apos;un client acceptera une offre et signera le NDA sur le Portail Client, la lettre signée et son empreinte SHA-256 apparaîtront ici.
          </p>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n) => (
              <div key={n.id} className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700 text-xs space-y-1">
                <div className="flex justify-between items-center">
                  <p className="font-extrabold text-emerald-900 dark:text-emerald-300">{n.title}</p>
                  <span className="text-[11px] text-slate-500">{n.createdAt}</span>
                </div>
                <p className="text-slate-700 dark:text-slate-300">{n.message}</p>
                {n.sha256 && (
                  <p className="font-mono text-[10px] text-emerald-800 dark:text-emerald-400 break-all">
                    Silo S3 ID : {n.s3VaultId} • SHA-256 : {n.sha256}
                  </p>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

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
            placeholder="Nom de la compagnie (ex: Djibouti Telecom)"
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2"
          />
          <input
            required
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="Domaine cible ASM (ex: intnet.dj)"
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
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 bg-[#0A192F] hover:bg-slate-800 text-white font-bold rounded-lg px-4 py-2"
          >
            <PlusCircle className="w-4 h-4 text-emerald-400" /> Créer Dossier &amp; Envoyer Offre
          </button>
        </form>
      </section>

      {/* Pipeline Auditeur -> Validation RSSI / COMSI (Human-in-the-Loop) -> Livraison Client */}
      <section className="space-y-4">
        <h2 className="text-sm font-extrabold flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-emerald-600" />
          2. Suivi des Missions &amp; Validation Humaine (Auditeur → RSSI / COMSI → Client)
        </h2>

        {engagements.map((eng) => (
          <div key={eng.id} className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4 text-xs">
            <div className="flex flex-wrap justify-between items-start gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-slate-400">{eng.id} • {eng.tenantCode}</span>
                  <span className="px-2.5 py-0.5 rounded-full font-bold bg-blue-50 text-blue-700">{eng.companyName}</span>
                </div>
                <h3 className="text-base font-extrabold mt-1">{eng.offerTitle}</h3>
                <p className="text-slate-500">Client : {eng.clientEmail} • Domaine ASM : {eng.domain}</p>
              </div>
              <span className="px-3 py-1 rounded-full font-extrabold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200">
                Étape : {eng.stage}
              </span>
            </div>

            {/* Étape Auditeur : Soumettre le projet de rapport au RSSI */}
            {(eng.stage === "OFFRE_ENVOYEE" || eng.stage === "NDA_SIGNE_EN_COURS_AUDIT") && (
              <div className="space-y-3 bg-slate-50 dark:bg-slate-900/50 p-4 rounded-xl border border-slate-200 dark:border-slate-700">
                <p className="font-bold text-slate-800 dark:text-slate-200">
                  Phase Auditeur : Synthèse des preuves GRC &amp; constats ASM avant revue RSSI / COMSI
                </p>
                <textarea
                  rows={2}
                  value={auditorDrafts[eng.id] ?? "Audit documentaire (ISO 27001 / NIST / ANC) et scan ASM terminés. Preuves SHA-256 vérifiées. Soumis pour approbation RSSI."}
                  onChange={(e) => setAuditorDrafts({ ...auditorDrafts, [eng.id]: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5"
                />
                <button
                  onClick={() => handleSubmitToRssi(eng.id)}
                  className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-bold"
                >
                  <Send className="w-3.5 h-3.5" /> Soumettre le Rapport au RSSI / COMSI
                </button>
              </div>
            )}

            {/* Étape Human-in-the-Loop : Validation du RSSI / COMSI */}
            {eng.stage === "EN_ATTENTE_VALIDATION_RSSI" && (
              <div className="space-y-3 bg-amber-50/70 dark:bg-amber-500/10 p-4 rounded-xl border border-amber-300 dark:border-amber-700">
                <p className="font-extrabold text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Validation Human-in-the-Loop requise — Avis du RSSI / COMSI
                </p>
                <p className="text-slate-700 dark:text-slate-300">
                  <strong>Note de l&apos;auditeur ({eng.auditorSubmittedAt}) :</strong> {eng.auditorSummary}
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
                  value={rssiOpinions[eng.id] ?? "Avis favorable du RSSI / COMSI : conformité vérifiée par preuves cryptographiques SHA-256. Autorisation de remise sécurisée au client."}
                  onChange={(e) => setRssiOpinions({ ...rssiOpinions, [eng.id]: e.target.value })}
                  className="w-full rounded-lg border border-slate-300 bg-white dark:bg-slate-900 p-2.5"
                />

                <button
                  onClick={() => handleRssiValidateAndDeliver(eng)}
                  className="inline-flex items-center gap-1.5 bg-[#10B981] hover:bg-emerald-600 text-white px-4 py-2 rounded-lg font-bold shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" /> Valider (RSSI) &amp; Publier au Client de manière sécurisée
                </button>
              </div>
            )}

            {/* Étape Finale : Rapport Validé & Livré au Client */}
            {eng.stage === "LIVRE_AU_CLIENT" && (
              <div className="p-4 rounded-xl bg-emerald-50/80 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-700 space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <p className="font-extrabold text-emerald-800 dark:text-emerald-300">
                    ✔ Rapport Validé par {eng.rssiSignedBy} ({eng.rssiDecision}) et livré sur le Portail Client
                  </p>
                  <button
                    onClick={onDownloadPdf}
                    className="inline-flex items-center gap-1.5 bg-[#1D4ED8] text-white px-3 py-1.5 rounded-lg font-bold"
                  >
                    <FileDown className="w-3.5 h-3.5" /> Télécharger PDF Certifié
                  </button>
                </div>
                <p className="text-slate-700 dark:text-slate-300"><strong>Avis RSSI :</strong> {eng.rssiOpinion}</p>
                <p className="font-mono text-[10px] text-emerald-800 dark:text-emerald-400 break-all">
                  Signature SHA-256 : {eng.reportSignatureSha256}
                </p>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
