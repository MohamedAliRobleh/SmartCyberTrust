"use client";

import React, { useState } from "react";
import { Check, Download, Loader2 } from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import { Engagement, downloadEngagementPdf, rssiValidate, submitAudit } from "@/lib/engagementsApi";
import { Avatar } from "./Avatar";
import { EmptyState, NavId, Notice, PageHeader, STAGES, Tag, formatDate, saveBlob, stageInfo, stageTone } from "./ui";

type StepState = "done" | "current" | "todo";

/** Un maillon de la chaine d'approbation : scelle (plein) quand l'etape est signee. */
function ChainStep({ state, title, last, children }: { state: StepState; title: string; last?: boolean; children?: React.ReactNode }) {
  return (
    <li className="relative flex gap-4 pb-8 last:pb-0" aria-current={state === "current" ? "step" : undefined}>
      {!last && (
        <span aria-hidden className={`absolute bottom-0 left-[13px] top-7 w-0.5 ${state === "done" ? "bg-emerald-600" : "bg-slate-200 dark:bg-slate-700"}`} />
      )}
      <span
        aria-hidden
        className={`relative mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
          state === "done" ? "bg-emerald-600 text-white"
            : state === "current" ? "border-2 border-amber-500 bg-white ring-4 ring-amber-500/15 dark:bg-[#0F1E38]"
            : "border-2 border-slate-300 bg-white dark:border-slate-600 dark:bg-[#0F1E38]"
        }`}
      >
        {state === "done" ? <Check className="h-4 w-4" strokeWidth={3} /> : state === "current" ? <span className="h-2 w-2 rounded-full bg-amber-500" /> : null}
      </span>
      <div className="min-w-0 flex-1">
        <h3 className={`pt-0.5 text-[15px] font-bold ${state === "todo" ? "text-slate-500 dark:text-slate-400" : ""}`}>
          {title}
          <span className="sr-only">{state === "done" ? " (terminé)" : state === "current" ? " (en cours)" : " (à venir)"}</span>
        </h3>
        {children && <div className="mt-2 space-y-3 text-sm">{children}</div>}
      </div>
    </li>
  );
}

function Fingerprint({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return <p className="muted text-[13px]">{label} <code className="break-all">{value}</code></p>;
}

function EngagementDetail({ eng, authFetch, isRssi, onChanged, onNavigate }: {
  eng: Engagement; authFetch: AuthFetch; isRssi: boolean; onChanged: () => Promise<void>; onNavigate: (id: NavId) => void;
}) {
  const [summary, setSummary] = useState("");
  const [opinion, setOpinion] = useState("");
  const [decision, setDecision] = useState<"APPROUVE" | "RESERVES" | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err: any) {
      setError(err.message || "L'opération a échoué. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  const position = STAGES.findIndex((s) => s.id === eng.stage);
  const delivered = eng.stage === "LIVRE_AU_CLIENT";
  // Maillons : offre, NDA, audit, avis RSSI, livraison. "position" etapes sont deja franchies apres l'offre.
  const stateOf = (step: number): StepState => (delivered || step <= position ? "done" : step === position + 1 ? "current" : "todo");
  const spinner = busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />;

  return (
    <article className="panel">
      <div className="border-b border-slate-200 p-5 dark:border-slate-800 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-4">
            <Avatar name={eng.company_name} size={56} />
            <div className="min-w-0">
              <h2 className="text-xl font-bold tracking-tight">{eng.company_name}</h2>
              <p className="muted mt-0.5 text-sm">{eng.offer_title}</p>
            </div>
          </div>
          <Tag tone={stageTone(eng.stage)}>{stageInfo(eng.stage).short}</Tag>
        </div>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          {[["Référence", eng.tenant_code], ["Secteur", eng.sector], ["Domaine", eng.domain], ["Offre", eng.offer_price]].map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="muted text-[13px]">{k}</dt>
              <dd className="break-words font-semibold">{v || "Non renseigné"}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="p-5 sm:p-6">
        {error && <div className="mb-5"><Notice tone="bad">{error}</Notice></div>}
        <ol>
          <ChainStep state="done" title="Offre publiée sur le portail client" />

          <ChainStep state={stateOf(1)} title={eng.nda_signed_at ? "Accord de confidentialité signé" : "Signature de l'accord de confidentialité"}>
            {eng.nda_signed_at ? (
              <>
                <p>Signé par <strong>{eng.nda_signed_by}</strong> ({eng.nda_signed_role}), le {formatDate(eng.nda_signed_at)}.</p>
                <Fingerprint label="Empreinte SHA-256" value={eng.nda_sha256} />
              </>
            ) : (
              <p className="muted">Le client accepte l&apos;offre et signe le NDA depuis son portail. Rien à faire de votre côté.</p>
            )}
          </ChainStep>

          <ChainStep state={stateOf(2)} title={eng.auditor_submitted_at ? "Synthèse d'audit transmise" : "Audit et synthèse"}>
            {eng.stage === "NDA_SIGNE_EN_COURS_AUDIT" && (isRssi ? (
              <p className="muted">L&apos;auditeur examine les preuves et rédige sa synthèse. Vous rendrez votre avis ensuite.</p>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); run(async () => { await submitAudit(authFetch, eng.id, summary.trim()); await onChanged(); }); }} className="space-y-3">
                <div className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate("evidence")}>Examiner les preuves</button>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate("asm")}>Scanner le domaine</button>
                </div>
                <div>
                  <label className="field-label" htmlFor="summary">Synthèse pour le RSSI</label>
                  <textarea id="summary" rows={5} className="field" value={summary} onChange={(e) => setSummary(e.target.value)}
                    placeholder="Preuves validées, constats du scan, écarts restants" />
                </div>
                <button type="submit" disabled={busy || !summary.trim()} className="btn btn-primary">{spinner}Transmettre au RSSI</button>
              </form>
            ))}
            {eng.auditor_submitted_at && (
              <>
                <p className="whitespace-pre-line">{eng.auditor_summary}</p>
                <p className="muted text-[13px]">Transmise le {formatDate(eng.auditor_submitted_at)}.</p>
              </>
            )}
          </ChainStep>

          <ChainStep state={stateOf(3)} title={eng.rssi_validated_at ? "Avis du RSSI rendu" : "Avis du RSSI"}>
            {eng.stage === "EN_ATTENTE_VALIDATION_RSSI" && (isRssi ? (
              <form
                onSubmit={(e) => { e.preventDefault(); if (decision) run(async () => { await rssiValidate(authFetch, eng.id, decision, opinion.trim()); await onChanged(); }); }}
                className="space-y-4"
              >
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => onNavigate("evidence")}>Consulter les preuves</button>
                <fieldset>
                  <legend className="field-label">Décision</legend>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {([["APPROUVE", "Approuver", "Le rapport peut être livré tel quel."], ["RESERVES", "Approuver avec réserves", "Le rapport est livré avec des réserves mineures."]] as const).map(([value, label, help]) => (
                      <label key={value} className={`flex cursor-pointer gap-3 rounded-md border p-3 ${decision === value ? "border-emerald-600 bg-emerald-50 dark:bg-emerald-950" : "border-slate-300 dark:border-slate-600"}`}>
                        <input type="radio" name="decision" className="mt-1 accent-emerald-700" checked={decision === value} onChange={() => setDecision(value)} />
                        <span><span className="block font-semibold">{label}</span><span className="muted block text-[13px]">{help}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div>
                  <label className="field-label" htmlFor="opinion">Avis motivé</label>
                  <textarea id="opinion" rows={4} className="field" value={opinion} onChange={(e) => setOpinion(e.target.value)} />
                </div>
                <button type="submit" disabled={busy || !decision || !opinion.trim()} className="btn btn-primary">{spinner}Valider et livrer au client</button>
              </form>
            ) : (
              <p className="muted">En attente d&apos;un compte RSSI. Un auditeur ne peut pas valider son propre audit.</p>
            ))}
            {eng.rssi_validated_at && (
              <>
                <p><Tag tone={eng.rssi_decision === "RESERVES" ? "wait" : "good"}>{eng.rssi_decision === "RESERVES" ? "Approuvé avec réserves" : "Approuvé"}</Tag></p>
                <p className="whitespace-pre-line">{eng.rssi_opinion}</p>
                <p className="muted text-[13px]">{eng.rssi_signed_by}, le {formatDate(eng.rssi_validated_at)}.</p>
              </>
            )}
          </ChainStep>

          <ChainStep last state={stateOf(4)} title={delivered ? "Rapport livré au client" : "Livraison du rapport"}>
            {delivered && (
              <>
                <button disabled={busy} className="btn btn-secondary"
                  onClick={() => run(async () => saveBlob(await downloadEngagementPdf(authFetch, eng.id), `Rapport_Audit_CyberTrust_${eng.company_name.replace(/\s+/g, "_")}.pdf`))}>
                  {spinner || <Download className="h-4 w-4" aria-hidden />}Télécharger le rapport PDF
                </button>
                <Fingerprint label="Empreinte de la décision, SHA-256" value={eng.report_signature_sha256} />
              </>
            )}
          </ChainStep>
        </ol>
      </div>
    </article>
  );
}

/** Dossiers client / offre / NDA / avis RSSI, pilotes par /api/v1/engagements (PostgreSQL),
 * donc visibles a l'identique pour l'auditeur, le RSSI et le client. */
export function EngagementsTab({ authFetch, engagements, selectedId, isRssi, onSelect, onChanged, onNavigate }: {
  authFetch: AuthFetch;
  engagements: Engagement[];
  selectedId: string | null;
  isRssi: boolean;
  onSelect: (id: string) => void;
  onChanged: () => Promise<void>;
  onNavigate: (id: NavId) => void;
}) {
  const selected = engagements.find((e) => e.id === selectedId) ?? engagements[0];

  return (
    <>
      <PageHeader title="Dossiers, offres et RSSI" description="Chaque dossier avance maillon par maillon, de l'offre au rapport livré. Aucun rapport ne part sans l'avis du RSSI." />
      {!selected ? (
        <section className="panel">
          <EmptyState title="Aucun dossier" action={!isRssi && <button className="btn btn-primary" onClick={() => onNavigate("dashboard")}>Créer un client</button>}>
            Les dossiers apparaissent ici dès qu&apos;un client est créé depuis le tableau de bord.
          </EmptyState>
        </section>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[260px_minmax(0,1fr)]">
          <nav aria-label="Liste des dossiers" className="panel max-h-[70vh] overflow-y-auto">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {engagements.map((e) => {
                const active = e.id === selected.id;
                return (
                  <li key={e.id}>
                    <button onClick={() => onSelect(e.id)} aria-current={active ? "true" : undefined}
                      className={`flex w-full items-center gap-3 px-4 py-3.5 text-left ${active ? "bg-emerald-50 dark:bg-emerald-950" : "hover:bg-slate-50 dark:hover:bg-slate-800/50"}`}>
                      <Avatar name={e.company_name} size={36} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-semibold">{e.company_name}</span>
                        <span className="muted block text-[13px]">{stageInfo(e.stage).short}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <EngagementDetail key={selected.id} eng={selected} authFetch={authFetch} isRssi={isRssi} onChanged={onChanged}
            onNavigate={(id) => { onSelect(selected.id); onNavigate(id); }} />
        </div>
      )}
    </>
  );
}
