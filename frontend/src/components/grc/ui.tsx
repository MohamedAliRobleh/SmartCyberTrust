import React from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import { EngagementStage } from "@/lib/engagementsApi";

export type NavId =
  | "dashboard" | "engagements" | "evidence" | "asm" | "copilot" | "vault" | "datamap" | "governance";

export type Tone = "neutral" | "good" | "wait" | "bad" | "info";

const TONES: Record<Tone, string> = {
  neutral: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  good: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  wait: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  bad: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
  info: "bg-sky-50 text-sky-900 dark:bg-sky-950 dark:text-sky-200",
};

export function Tag({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-[13px] font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="text-[26px] font-bold leading-tight tracking-tight">{title}</h1>
        <p className="muted mt-1.5 text-sm">{description}</p>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function PanelHeader({ title, description, aside }: { title: string; description?: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
      <div>
        <h2 className="text-base font-bold">{title}</h2>
        {description && <p className="muted mt-0.5 text-[13px]">{description}</p>}
      </div>
      {aside}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="px-5 py-10 text-center">
      <p className="font-semibold">{title}</p>
      <p className="muted mx-auto mt-1 max-w-md text-sm">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children, onClose }: { tone?: "info" | "good" | "wait" | "bad"; children: React.ReactNode; onClose?: () => void }) {
  const Icon = tone === "bad" || tone === "wait" ? AlertTriangle : Info;
  return (
    <div role={tone === "bad" ? "alert" : "status"} className={`flex items-start gap-2.5 rounded-md px-4 py-3 text-sm ${TONES[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">{children}</div>
      {onClose && (
        <button onClick={onClose} aria-label="Fermer le message" className="shrink-0 rounded p-0.5 hover:bg-black/5">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-sm">
        <span className="font-semibold">{label}</span>
        <span className="font-semibold tabular-nums">{value} %</span>
      </div>
      <div
        role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}
        className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"
      >
        <div className="h-full bg-emerald-600" style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

export const STAGES: { id: EngagementStage; short: string; next: string }[] = [
  { id: "OFFRE_ENVOYEE", short: "Offre envoyée", next: "Le client doit signer le NDA" },
  { id: "NDA_SIGNE_EN_COURS_AUDIT", short: "Audit en cours", next: "L'auditeur doit rédiger la synthèse" },
  { id: "EN_ATTENTE_VALIDATION_RSSI", short: "Avis RSSI attendu", next: "Le RSSI doit rendre son avis" },
  { id: "LIVRE_AU_CLIENT", short: "Rapport livré", next: "Aucune action requise" },
];

export const stageInfo = (id: EngagementStage) => STAGES.find((s) => s.id === id)!;

export const stageTone = (id: EngagementStage): Tone =>
  id === "LIVRE_AU_CLIENT" ? "good" : id === "EN_ATTENTE_VALIDATION_RSSI" ? "wait" : id === "OFFRE_ENVOYEE" ? "neutral" : "info";

export function formatDate(iso: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

export function saveBlob(blob: Blob, filename: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}
