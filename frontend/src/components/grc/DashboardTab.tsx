"use client";

import React, { useState } from "react";
import { ChevronRight, FileCheck2 } from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import { Engagement } from "@/lib/engagementsApi";
import { computeMeshMetrics } from "@/lib/grcMeshStore";
import { VaultDocument } from "@/lib/vaultApi";
import { Avatar } from "./Avatar";
import { NewClientButton, NewClientDrawer } from "./NewClientDrawer";
import { EmptyState, Meter, Notice, PanelHeader, STAGES, Tag, stageInfo, stageTone } from "./ui";

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export function DashboardTab({
  authFetch, engagements, docs, isRssi, riskCount, onCreated, onOpenEngagement, onOpenEvidence,
}: {
  authFetch: AuthFetch;
  engagements: Engagement[];
  docs: VaultDocument[];
  /** Le RSSI controle : ni creation de client, ni decision sur les preuves (refusees aussi par l'API). */
  isRssi: boolean;
  riskCount: number;
  onCreated: () => Promise<void>;
  onOpenEngagement: (id: string) => void;
  onOpenEvidence: () => void;
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [created, setCreated] = useState<Engagement | null>(null);
  const metrics = computeMeshMetrics(docs);
  const pendingDocs = docs.filter((d) => d.validation_status === "Proposée").length;
  const openCount = engagements.filter((e) => e.stage !== "LIVRE_AU_CLIENT").length;
  const toValidate = engagements.filter((e) => e.stage === "EN_ATTENTE_VALIDATION_RSSI").length;
  // Pour le RSSI, ce qui attend son avis passe en tete.
  const rows = isRssi ? [...engagements].sort((a, b) => Number(b.stage === "EN_ATTENTE_VALIDATION_RSSI") - Number(a.stage === "EN_ATTENTE_VALIDATION_RSSI")) : engagements;
  const newClient = () => setDrawerOpen(true);

  return (
    <>
      {/* La chaine des dossiers : meme motif que la chaine de validation dans l'onglet Dossiers. */}
      <section className="rounded-2xl bg-[#0A192F] px-5 py-7 text-white dark:bg-[#0F1E38] sm:px-9 sm:py-9">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{isRssi ? "Dossiers à valider" : "Tableau de bord"}</h1>
            <p className="mt-1.5 text-[15px] text-slate-300">
              {isRssi
                ? toValidate ? `${plural(toValidate, "dossier attend", "dossiers attendent")} votre avis` : "Aucun dossier n'attend votre avis"
                : `${plural(openCount, "dossier ouvert", "dossiers ouverts")}, ${plural(pendingDocs, "preuve à examiner", "preuves à examiner")}`}
            </p>
          </div>
          {!isRssi && <NewClientButton onClick={newClient} />}
        </div>
        <ol aria-label="Dossiers par étape" className="mt-9 grid grid-cols-4">
          {STAGES.map((s, i) => {
            const count = engagements.filter((e) => e.stage === s.id).length;
            const tone = !count ? "border-2 border-slate-600 bg-[#0A192F] text-slate-400 dark:bg-[#0F1E38]"
              : s.id === "EN_ATTENTE_VALIDATION_RSSI" ? "bg-amber-400 text-slate-950" : "bg-emerald-500 text-slate-950";
            return (
              <li key={s.id} className="relative pr-2">
                {i < STAGES.length - 1 && <span aria-hidden className="absolute left-6 right-0 top-6 h-0.5 bg-slate-600" />}
                <span className={`relative flex h-12 w-12 items-center justify-center rounded-full text-xl font-bold tabular-nums ${tone}`}>{count}</span>
                <p className={`mt-3 text-[13px] font-semibold sm:text-[15px] ${count ? "" : "text-slate-300"}`}>{s.short}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {created && (
        <Notice tone="good" onClose={() => setCreated(null)}>
          Dossier créé pour <strong>{created.company_name}</strong>.{" "}
          <button className="font-semibold underline underline-offset-2" onClick={() => onOpenEngagement(created.id)}>Ouvrir le dossier</button>
        </Notice>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <section className="panel overflow-hidden">
          <PanelHeader title="Clients" description="La prochaine étape de chaque dossier." />
          {!isRssi && pendingDocs > 0 && (
            <button onClick={onOpenEvidence} className="flex w-full items-center gap-4 border-b border-slate-200 bg-amber-50 px-5 py-4 text-left text-amber-950 hover:bg-amber-100 dark:border-slate-800 dark:bg-amber-950 dark:text-amber-100">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-400 text-slate-950"><FileCheck2 className="h-5 w-5" aria-hidden /></span>
              <span className="flex-1 font-semibold">{plural(pendingDocs, "preuve attend", "preuves attendent")} votre décision</span>
              <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
            </button>
          )}
          {engagements.length === 0 ? (
            <EmptyState title="Aucun client" action={!isRssi && <button className="btn btn-primary" onClick={newClient}>Ajouter un client</button>}>
              {isRssi ? "Les dossiers apparaissent ici dès que l'auditeur crée un client." : "Ajoutez un premier client pour ouvrir son dossier et publier l'offre."}
            </EmptyState>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {rows.map((e) => {
                const step = STAGES.findIndex((s) => s.id === e.stage) + 1;
                return (
                  <li key={e.id}>
                    <button onClick={() => onOpenEngagement(e.id)} className="group flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <Avatar name={e.company_name} size={44} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold">{e.company_name}</span>
                        <span className="muted block text-sm">{stageInfo(e.stage).next}</span>
                      </span>
                      <span className="hidden w-44 shrink-0 sm:block">
                        <Tag tone={stageTone(e.stage)}>{stageInfo(e.stage).short}</Tag>
                        <span className="mt-2 flex gap-1" role="img" aria-label={`Étape ${step} sur ${STAGES.length}`}>
                          {STAGES.map((s, i) => <span key={s.id} className={`h-1 flex-1 rounded-full ${i < step ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"}`} />)}
                        </span>
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="panel">
          <PanelHeader title="Couverture" description="Tous dossiers confondus, preuves validées seulement." />
          <div className="space-y-5 p-5">
            <p><span className="text-4xl font-bold tabular-nums tracking-tight">{metrics.maturityScore}</span><span className="muted"> sur 100</span></p>
            <Meter label="ISO 27001" value={metrics.isoPct} />
            <Meter label="NIST CSF 2.0" value={metrics.nistPct} />
            <Meter label="Directive ANC" value={metrics.ancPct} />
            <p className="muted text-[13px]">
              {metrics.totalDocumentsCount === 0
                ? "Aucun document déposé pour le moment."
                : `${plural(metrics.validatedDocumentsCount, "document validé", "documents validés")} sur ${metrics.totalDocumentsCount}.`}
              {riskCount > 0 && ` ${plural(riskCount, "risque créé", "risques créés")} depuis le scanner pendant cette session.`}
            </p>
          </div>
        </section>
      </div>

      {!isRssi && <NewClientDrawer open={drawerOpen} authFetch={authFetch} onClose={() => setDrawerOpen(false)} onCreated={async (e) => { await onCreated(); setCreated(e); }} />}
    </>
  );
}
