"use client";

import React, { useState } from "react";
import { Loader2, X } from "lucide-react";
import { EmptyState, Notice, PageHeader, PanelHeader, Tag, Tone } from "./grc/ui";

export interface AsmFinding {
  id: string;
  control: string;
  severity: "Critique" | "Élevé" | "Moyen" | "OK";
  raw_proof: string;
  recommendation: string;
  mapped_control: string;
}

export interface ConvertedGrcRisk {
  id: string;
  tenant: string;
  title: string;
  severity: string;
  mappedControl: string;
  sourceDomain: string;
  createdAt: string;
}

const DOMAIN_PATTERN = /^(?=.{3,253}$)(?!-)[a-zA-Z0-9-]{1,63}(?<!-)(\.[a-zA-Z0-9-]{1,63})*\.[a-zA-Z]{2,24}$/;
const PRIVATE_IP_PATTERN = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|169\.254\.)/i;

export function AsmScannerModule({
  defaultDomain,
  selectedTenant,
  selectedOrgId,
  authFetch,
  onRiskConverted,
}: {
  defaultDomain: string;
  selectedTenant: string;
  selectedOrgId: string | null;
  authFetch: (path: string, init?: RequestInit) => Promise<Response>;
  onRiskConverted: (risk: ConvertedGrcRisk) => void;
}) {
  const [domainInput, setDomainInput] = useState(defaultDomain);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

  // Aucune valeur par defaut affichee avant un vrai scan : tant qu'aucun scan n'a
  // reussi, scanMode reste null et l'ecran de resultats ne s'affiche pas (voir plus bas),
  // pour ne jamais montrer de donnees d'exemple comme si elles etaient reelles.
  const [scanMode, setScanMode] = useState<"LIVE" | null>(null);
  const [asmScore, setAsmScore] = useState<number>(0);
  const [summary, setSummary] = useState({ tls: "", http: "", dns: "" });
  const [findings, setFindings] = useState<AsmFinding[]>([]);

  const [rawProofModal, setRawProofModal] = useState<AsmFinding | null>(null);
  const [convertedIds, setConvertedIds] = useState<string[]>([]);

  const validateDomain = (raw: string): string | null => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return "Veuillez saisir un nom de domaine cible.";
    if (clean.includes("://") || clean.includes("/") || clean.includes(":")) {
      return "Format interdit : entrez uniquement le domaine nu sans http:// ni port (ex: example.com).";
    }
    if (PRIVATE_IP_PATTERN.test(clean) || clean.endsWith(".local") || clean.endsWith(".internal")) {
      return "Blocage sécurité Anti-SSRF (navigateur) : les adresses IP privées ou locales sont interdites. Le serveur revérifie aussi la résolution DNS réelle.";
    }
    if (!DOMAIN_PATTERN.test(clean)) {
      return "Nom de domaine invalide (ex: example.com).";
    }
    return null;
  };

  const handleRunAudit = async () => {
    const err = validateDomain(domainInput);
    setValidationError(err);
    if (err) return;

    const cleanDomain = domainInput.trim().toLowerCase();
    setScanning(true);
    setFindings([]);
    setConvertedIds([]);

    try {
      const res = await authFetch("/api/v1/asm/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: cleanDomain, org_id: selectedOrgId }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || "Erreur lors de l'audit ASM.");
      }

      const data = await res.json();
      setAsmScore(data.asm_score);
      setScanMode(data.scan_mode === "LIVE" ? "LIVE" : null);
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.findings)) setFindings(data.findings);
    } catch (e: any) {
      setScanMode(null);
      setValidationError(e.message || "Impossible de joindre l'API ASM.");
    } finally {
      setScanning(false);
    }
  };

  const handleConvertFindingToRisk = (finding: AsmFinding) => {
    if (convertedIds.includes(finding.id)) return;
    const risk: ConvertedGrcRisk = {
      id: `RSK-ASM-${Date.now().toString().slice(-4)}`,
      tenant: selectedTenant,
      title: `[ASM ${domainInput}] ${finding.control}`,
      severity: finding.severity.toUpperCase(),
      mappedControl: finding.mapped_control,
      sourceDomain: domainInput,
      createdAt: "À l'instant",
    };
    setConvertedIds((prev) => [...prev, finding.id]);
    onRiskConverted(risk);
  };

  const severityTone: Record<AsmFinding["severity"], Tone> = { Critique: "bad", "Élevé": "wait", Moyen: "info", OK: "good" };
  const hasResult = scanMode === "LIVE" && findings.length > 0;

  return (
    <>
      <PageHeader
        title="Scanner ASM"
        description="Contrôle non intrusif de ce qu'un domaine expose sur Internet : DNS, certificat TLS et en-têtes HTTP."
      />

      <section className="panel p-5">
        <form onSubmit={(e) => { e.preventDefault(); handleRunAudit(); }} className="flex flex-wrap items-end gap-3">
          <div className="min-w-[220px] flex-1">
            <label className="field-label" htmlFor="asm-domain">Domaine à analyser</label>
            <input
              id="asm-domain" className="field" value={domainInput} placeholder="exemple.com" aria-describedby="asm-help"
              onChange={(e) => { setDomainInput(e.target.value); setValidationError(null); }}
            />
          </div>
          <button type="submit" disabled={scanning} className="btn btn-primary">
            {scanning && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {scanning ? "Analyse en cours" : "Lancer le scan"}
          </button>
        </form>
        <p id="asm-help" className="muted mt-2 text-[13px]">
          N&apos;analysez que les domaines dont vous avez l&apos;autorisation. {selectedTenant ? `Résultat rattaché à ${selectedTenant}.` : "Sans dossier actif, le scan reste interne."}
        </p>
        {validationError && <div className="mt-4"><Notice tone="bad">{validationError}</Notice></div>}
      </section>

      {!hasResult ? (
        <section className="panel">
          <EmptyState title={scanning ? "Analyse en cours" : "Aucun résultat à afficher"}>
            {scanning ? "Interrogation du DNS, du certificat TLS et des en-têtes HTTP." : "Le score, les constats et leurs preuves brutes apparaîtront ici après un scan."}
          </EmptyState>
        </section>
      ) : (
        <>
          <section className="panel grid sm:grid-cols-[200px_minmax(0,1fr)]">
            <div className="border-b border-slate-200 p-5 dark:border-slate-800 sm:border-b-0 sm:border-r">
              <p className="muted text-sm">Score d&apos;exposition</p>
              <p className="mt-1 text-4xl font-bold tabular-nums">{asmScore}<span className="muted text-base font-normal"> sur 100</span></p>
              <p className="mt-3"><Tag tone={asmScore >= 80 ? "good" : "wait"}>{asmScore >= 80 ? "Exposition maîtrisée" : "Actions requises"}</Tag></p>
            </div>
            <dl className="divide-y divide-slate-100 dark:divide-slate-800">
              {[["Certificat TLS", summary.tls], ["En-têtes HTTP", summary.http], ["Protection des emails", summary.dns]].map(([k, v]) => (
                <div key={k} className="flex flex-wrap justify-between gap-x-6 gap-y-1 px-5 py-4 text-sm"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
          </section>

          <section className="panel overflow-hidden">
            <PanelHeader title="Constats" description="Les risques créés sont comptés au tableau de bord jusqu'à la fin de la session." aside={<Tag tone="good">Scan LIVE</Tag>} />
            <div className="overflow-x-auto">
              <table className="data-table">
                <thead><tr><th>Contrôle</th><th>Sévérité</th><th>Recommandation</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {findings.map((f) => {
                    const isConverted = convertedIds.includes(f.id);
                    return (
                      <tr key={f.id}>
                        <td><p className="font-semibold">{f.control}</p><p className="muted text-[13px]">{f.mapped_control}</p></td>
                        <td><Tag tone={severityTone[f.severity]}>{f.severity === "OK" ? "Conforme" : f.severity}</Tag></td>
                        <td className="muted min-w-[200px]">{f.recommendation}</td>
                        <td>
                          <div className="flex justify-end gap-2">
                            <button onClick={() => setRawProofModal(f)} className="btn btn-secondary btn-sm whitespace-nowrap">Voir la preuve</button>
                            {f.severity !== "OK" && (
                              <button onClick={() => handleConvertFindingToRisk(f)} disabled={isConverted} className="btn btn-primary btn-sm whitespace-nowrap">
                                {isConverted ? "Risque créé" : "Créer un risque"}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}

      {rawProofModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true" aria-labelledby="proof-title"
          onKeyDown={(e) => e.key === "Escape" && setRawProofModal(null)}>
          <div className="panel w-full max-w-lg space-y-4 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div><h3 id="proof-title" className="text-lg font-bold">{rawProofModal.control}</h3><p className="muted text-sm">Réponse brute relevée pendant le scan</p></div>
              <button autoFocus onClick={() => setRawProofModal(null)} aria-label="Fermer" className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
            </div>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-md bg-slate-100 p-4 dark:bg-slate-950">{rawProofModal.raw_proof}</pre>
          </div>
        </div>
      )}
    </>
  );
}
