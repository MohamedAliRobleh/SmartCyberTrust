"use client";

import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { AuthFetch, readApiError } from "@/lib/apiClient";
import { Engagement } from "@/lib/engagementsApi";
import { FrameworkId, GRC_REQUIREMENTS, computeMeshMetrics } from "@/lib/grcMeshStore";
import { ValidationStatus, VaultDocument } from "@/lib/vaultApi";
import { EmptyState, Notice, PageHeader, PanelHeader, Tag, Tone, saveBlob } from "./ui";

const CONTROLS = [
  ["mfa_enabled", "Authentification multifacteur sur les comptes critiques"],
  ["encryption_at_rest", "Chiffrement des données au repos"],
  ["regular_backups", "Sauvegardes régulières et testées"],
  ["incident_response_plan", "Plan de réponse aux incidents formalisé"],
  ["access_review_quarterly", "Revue trimestrielle des droits d'accès"],
  ["staff_phishing_training", "Sensibilisation du personnel au phishing"],
] as const;

const FRAMEWORKS: FrameworkId[] = ["ISO 27001", "NIST CSF 2.0", "Directive ANC"];
const statusTone = (s: ValidationStatus): Tone => (s === "Validée" ? "good" : s === "Rejetée" ? "bad" : "wait");

/** Les reponses sont celles de l'auditeur : rien n'est pre-coche, et rien n'est envoye sans dossier. */
function ControlAssessment({ authFetch, engagement }: { authFetch: AuthFetch; engagement: Engagement }) {
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState<"save" | "pdf" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ maturity_score: number; maturity_level: string } | null>(null);
  const complete = CONTROLS.every(([id]) => answers[id] !== undefined);

  const send = async (mode: "save" | "pdf") => {
    setBusy(mode);
    setError(null);
    try {
      const path = mode === "save" ? `/api/v1/grc/evaluate?org_id=${encodeURIComponent(engagement.org_id)}` : "/api/v1/grc/report/pdf";
      const res = await authFetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization_name: engagement.company_name, sector: engagement.sector || "Non renseigné", ...answers }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "L'évaluation n'a pas pu être traitée."));
      if (mode === "save") setSaved(await res.json());
      else saveBlob(await res.blob(), `Evaluation_${engagement.company_name.replace(/\s+/g, "_")}.pdf`);
    } catch (err: any) {
      setError(err.message || "L'évaluation n'a pas pu être traitée.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="panel">
      <PanelHeader title="Évaluation des contrôles" description="Vos constats alimentent le score de maturité du rapport remis au client." />
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {CONTROLS.map(([id, label]) => (
          <li key={id}>
            <fieldset className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <legend className="sr-only">{label}</legend>
              <span aria-hidden className="text-sm font-medium">{label}</span>
              <span className="flex gap-4 text-sm">
                {([[true, "En place"], [false, "Absent"]] as const).map(([value, text]) => (
                  <label key={text} className="flex cursor-pointer items-center gap-2">
                    <input type="radio" name={id} className="accent-emerald-700" checked={answers[id] === value}
                      onChange={() => { setAnswers({ ...answers, [id]: value }); setSaved(null); }} />
                    {text}
                  </label>
                ))}
              </span>
            </fieldset>
          </li>
        ))}
      </ul>
      <div className="space-y-3 border-t border-slate-200 p-5 dark:border-slate-800">
        {error && <Notice tone="bad">{error}</Notice>}
        {saved && <Notice tone="good">Évaluation enregistrée : {saved.maturity_score} sur 100, niveau « {saved.maturity_level} ».</Notice>}
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn btn-primary" disabled={!complete || !!busy} onClick={() => send("save")}>
            {busy === "save" && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Enregistrer l&apos;évaluation
          </button>
          <button className="btn btn-secondary" disabled={!complete || !!busy} onClick={() => send("pdf")}>
            {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Download className="h-4 w-4" aria-hidden />}Exporter en PDF
          </button>
          {!complete && <p className="muted text-[13px]">Répondez aux six contrôles pour continuer.</p>}
        </div>
      </div>
    </section>
  );
}

export function EvidenceTab({ isRssi, authFetch, engagement, docs, onReview }: {
  authFetch: AuthFetch;
  engagement: Engagement | null;
  docs: VaultDocument[];
  onReview: (id: string, status: "Validée" | "Rejetée") => Promise<void>;
  isRssi: boolean;
}) {
  const [reviewing, setReviewing] = useState<string | null>(null);
  const metrics = computeMeshMetrics(docs);
  const pct: Record<FrameworkId, number> = { "ISO 27001": metrics.isoPct, "NIST CSF 2.0": metrics.nistPct, "Directive ANC": metrics.ancPct };

  const coverage = (code: string): [string, Tone] => {
    const linked = docs.filter((d) => d.requirement_codes.includes(code));
    if (linked.some((d) => d.validation_status === "Validée")) return ["Couverte", "good"];
    if (linked.some((d) => d.validation_status === "Proposée")) return ["À examiner", "wait"];
    return ["Sans preuve", "neutral"];
  };

  const review = async (id: string, status: "Validée" | "Rejetée") => {
    setReviewing(id);
    await onReview(id, status);
    setReviewing(null);
  };

  return (
    <>
      <PageHeader title="Preuves et conformité" description="Une preuve validée couvre toutes les exigences qui lui sont liées, dans chaque référentiel. Le client ne répond qu'une fois." />

      <section className="panel overflow-hidden">
        <PanelHeader title="Preuves déposées" description={engagement ? engagement.company_name : "Tous les dossiers"} />
        {docs.length === 0 ? (
          <EmptyState title="Aucune preuve déposée">Les documents déposés par le client sur son portail apparaîtront ici pour décision.</EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="data-table">
              <thead><tr><th>Document</th><th>Exigences liées</th><th>Statut</th>{!isRssi && <th className="text-right">Décision</th>}</tr></thead>
              <tbody>
                {docs.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <p className="font-semibold">{d.name}</p>
                      <code className="muted" title={d.sha256_hash}>{d.sha256_hash.slice(0, 16)}…</code>
                    </td>
                    <td><div className="flex flex-wrap gap-1.5">{d.requirement_codes.length ? d.requirement_codes.map((c) => <Tag key={c}>{c}</Tag>) : <span className="muted">{d.is_nda ? "Accord de confidentialité" : "Aucune"}</span>}</div></td>
                    <td><Tag tone={statusTone(d.validation_status)}>{d.validation_status}</Tag></td>
                    {!isRssi && <td>
                      <div className="flex justify-end gap-2">
                        <button className="btn btn-primary btn-sm" disabled={reviewing === d.id || d.validation_status === "Validée"} onClick={() => review(d.id, "Validée")}>Valider</button>
                        <button className="btn btn-danger btn-sm" disabled={reviewing === d.id || d.validation_status === "Rejetée"} onClick={() => review(d.id, "Rejetée")}>Rejeter</button>
                      </div>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeader title="Exigences suivies" description="Les codes ANC sont provisoires, dans l'attente de la source officielle." />
        <div className="grid md:grid-cols-3">
          {FRAMEWORKS.map((fw, i) => (
            <div key={fw} className={`p-5 ${i ? "border-t border-slate-200 dark:border-slate-800 md:border-l md:border-t-0" : ""}`}>
              <h3 className="flex justify-between text-sm font-bold"><span>{fw}</span><span className="tabular-nums">{pct[fw]} %</span></h3>
              <ul className="mt-3 space-y-3">
                {GRC_REQUIREMENTS.filter((r) => r.framework === fw).map((r) => {
                  const [label, tone] = coverage(r.code);
                  return (
                    <li key={r.code} className="text-sm" title={r.description}>
                      <div className="flex items-center justify-between gap-2"><span className="font-semibold">{r.code}</span><Tag tone={tone}>{label}</Tag></div>
                      <p className="muted mt-0.5 text-[13px]">{r.title}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {isRssi ? (
        <Notice>Lecture seule : l&apos;auditeur décide des preuves et évalue les contrôles. Vous rendez l&apos;avis final dans le dossier.</Notice>
      ) : engagement ? (
        <ControlAssessment key={engagement.id} authFetch={authFetch} engagement={engagement} />
      ) : (
        <Notice>Choisissez un dossier actif en haut de la page pour évaluer ses contrôles.</Notice>
      )}
    </>
  );
}
