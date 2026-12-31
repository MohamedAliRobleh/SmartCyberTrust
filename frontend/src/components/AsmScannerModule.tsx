"use client";

import React, { useState } from "react";
import {
  Radar, ShieldCheck, AlertTriangle, CheckCircle2, Eye,
  PlusCircle, X, Lock, Globe, Mail, ArrowRight,
} from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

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
  selectedTenant,
  onTenantChange,
  onRiskConverted,
}: {
  selectedTenant: string;
  onTenantChange: (tenant: string) => void;
  onRiskConverted: (risk: ConvertedGrcRisk) => void;
}) {
  const [domainInput, setDomainInput] = useState("anc.dj");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [activeStep, setActiveStep] = useState<number>(0);

  const [scanMode, setScanMode] = useState<"LIVE" | "SIMULATION LOCALE">("SIMULATION LOCALE");
  const [asmScore, setAsmScore] = useState<number>(88);
  const [summary, setSummary] = useState({
    tls: "TLSv1.3 (142j)",
    http: "HSTS OK • CSP Manquante",
    dns: "SPF OK • DMARC p=reject",
  });
  const [findings, setFindings] = useState<AsmFinding[]>([
    {
      id: "ASM-TLS-01",
      control: "Chiffrement TLSv1.3 (142j restants)",
      severity: "OK",
      raw_proof: "Protocol=TLSv1.3 | Cipher=TLS_AES_256_GCM_SHA384 | CN=anc.dj | DaysRemaining=142",
      recommendation: "Maintenir TLS 1.3 et la rotation automatique des certificats.",
      mapped_control: "ISO A.8.24 / NIST PR.DS",
    },
    {
      id: "ASM-DNS-01",
      control: "Sécurité Email SPF & DMARC (p=reject)",
      severity: "OK",
      raw_proof: "SPF: v=spf1 include:_spf.anc.dj -all\nDMARC: v=DMARC1; p=reject; rua=mailto:dmarc@anc.dj",
      recommendation: "Configuration anti-spoofing conforme aux bonnes pratiques.",
      mapped_control: "ISO A.5.15 / ANC-01",
    },
    {
      id: "ASM-HTTP-02",
      control: "En-tête Content-Security-Policy (CSP)",
      severity: "Moyen",
      raw_proof: "HTTP/2 200\nstrict-transport-security: max-age=31536000; includeSubDomains\n# content-security-policy: ABSENT",
      recommendation: "Définir une politique CSP restrictive (default-src 'self') pour bloquer les injections XSS.",
      mapped_control: "ISO A.8.24 / NIST PR.DS / ANC-07",
    },
  ]);

  const [rawProofModal, setRawProofModal] = useState<AsmFinding | null>(null);
  const [convertedIds, setConvertedIds] = useState<string[]>([]);

  const validateDomain = (raw: string): string | null => {
    const clean = raw.trim().toLowerCase();
    if (!clean) return "Veuillez saisir un nom de domaine cible.";
    if (clean.includes("://") || clean.includes("/") || clean.includes(":")) {
      return "Format interdit : entrez uniquement le domaine nu sans http:// ni port (ex: anc.dj).";
    }
    if (PRIVATE_IP_PATTERN.test(clean) || clean.endsWith(".local") || clean.endsWith(".internal")) {
      return "Blocage sécurité Anti-SSRF : les adresses IP privées ou locales sont interdites.";
    }
    if (!DOMAIN_PATTERN.test(clean)) {
      return "Nom de domaine invalide (ex: banque-nationale.dj).";
    }
    return null;
  };

  const handleRunAudit = async () => {
    const err = validateDomain(domainInput);
    setValidationError(err);
    if (err) return;

    const cleanDomain = domainInput.trim().toLowerCase();
    setScanning(true);
    setActiveStep(1);

    try {
      await new Promise((r) => setTimeout(r, 350));
      setActiveStep(2);
      await new Promise((r) => setTimeout(r, 350));
      setActiveStep(3);

      const res = await fetch(`${API_URL}/api/asm/scan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: cleanDomain, tenant_id: selectedTenant }),
      });

      setActiveStep(4);
      await new Promise((r) => setTimeout(r, 300));

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || "Erreur lors de l'audit ASM.");
      }

      const data = await res.json();
      setAsmScore(data.asm_score);
      setScanMode(data.scan_mode || "SIMULATION LOCALE");
      if (data.summary) setSummary(data.summary);
      if (Array.isArray(data.findings)) setFindings(data.findings);
    } catch (e: any) {
      setValidationError(e.message || "Impossible de joindre l'API ASM.");
    } finally {
      setScanning(false);
      setActiveStep(0);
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

  const severityBadge = (sev: AsmFinding["severity"]) => {
    if (sev === "Critique") return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-red-50 text-red-700 border border-red-200">Critique</span>;
    if (sev === "Élevé") return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">Élevé</span>;
    if (sev === "Moyen") return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200">Moyen</span>;
    return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">OK</span>;
  };

  const steps = [
    "1. Résolution DNS (SPF / DMARC)",
    "2. Analyse TLS / SSL",
    "3. En-têtes HTTP",
    "4. Génération du score & preuves",
  ];

  return (
    <div className="space-y-5">
      {/* En-tête & Contrôles de Scan */}
      <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl sm:text-[22px] font-extrabold tracking-tight">
                Scanner ASM (Attack Surface Management)
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                  scanMode === "LIVE"
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {scanMode}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Collecte non-intrusive externe (Map → Prove) et conversion directe des écarts en risques GRC.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={selectedTenant}
              onChange={(e) => onTenantChange(e.target.value)}
              className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold"
            >
              <option>Banque Nationale — Tenant #01</option>
              <option>Opérateur Télécom — Tenant #02</option>
              <option>Institution Publique / ANC — Tenant #03</option>
            </select>

            <input
              type="text"
              value={domainInput}
              onChange={(e) => {
                setDomainInput(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="ex: anc.dj"
              className="bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg px-3.5 py-2 text-xs font-bold w-44 focus:outline-none focus:border-emerald-500"
            />

            <button
              onClick={handleRunAudit}
              disabled={scanning}
              className="inline-flex items-center gap-2 bg-[#10B981] hover:bg-emerald-600 text-white px-4 py-2 rounded-lg text-xs font-bold shadow-sm transition"
            >
              <Radar className={`w-4 h-4 ${scanning ? "animate-spin" : ""}`} />
              {scanning ? "Audit en cours..." : "Lancer l'Audit ASM"}
            </button>
          </div>
        </div>

        {validationError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Barre de progression par étape */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2 text-[11px] font-semibold">
          {steps.map((label, idx) => {
            const stepNum = idx + 1;
            const isCurrent = activeStep === stepNum;
            const isDone = activeStep > stepNum;
            return (
              <React.Fragment key={label}>
                <span
                  className={`px-2.5 py-1 rounded-md border transition ${
                    isCurrent
                      ? "bg-emerald-600 text-white border-emerald-600 animate-pulse"
                      : isDone
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700"
                  }`}
                >
                  {label}
                </span>
                {idx < steps.length - 1 && <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Score ASM (0-100) + 3 Cartes Synthétiques */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500">Score Surface Externe (ASM)</p>
            <p className="text-3xl font-extrabold mt-1.5">
              {asmScore} <span className="text-sm font-normal text-slate-400">/ 100</span>
            </p>
            <span className="inline-block mt-2 px-2.5 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700">
              {asmScore >= 80 ? "Exposition Maîtrisée" : "Actions Requises"}
            </span>
          </div>
          <ShieldCheck className="w-9 h-9 text-emerald-500 shrink-0" />
        </div>

        <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>TLS / SSL</span>
            <Lock className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-base font-extrabold mt-2">{summary.tls}</p>
          <p className="text-[11px] text-slate-400 mt-1">Chiffrement de transport</p>
        </div>

        <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>En-têtes HTTP</span>
            <Globe className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-base font-extrabold mt-2">{summary.http}</p>
          <p className="text-[11px] text-slate-400 mt-1">Durcissement applicatif</p>
        </div>

        <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Sécurité Email (DNS)</span>
            <Mail className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-base font-extrabold mt-2">{summary.dns}</p>
          <p className="text-[11px] text-slate-400 mt-1">Protection anti-phishing / spoofing</p>
        </div>
      </section>

      {/* Tableau détaillé des constats (Map -> Prove -> Convert to GRC Risk) */}
      <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm overflow-x-auto">
        <h2 className="text-sm font-extrabold mb-3">
          Constats Techniques &amp; Liaison GRC (« Map → Prove »)
        </h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-slate-700 text-slate-500 bg-slate-50/80 dark:bg-slate-900/40 uppercase text-[11px]">
            <tr>
              <th className="py-3 px-3">Contrôle</th>
              <th className="py-3 px-3">Sévérité</th>
              <th className="py-3 px-3">Preuve technique brute</th>
              <th className="py-3 px-3">Recommandation</th>
              <th className="py-3 px-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {findings.map((f) => {
              const isGap = f.severity !== "OK";
              const isConverted = convertedIds.includes(f.id);
              return (
                <tr key={f.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 px-3">
                    <p className="font-bold text-slate-900 dark:text-white">{f.control}</p>
                    <span className="text-[10px] font-semibold text-blue-700">{f.mapped_control}</span>
                  </td>
                  <td className="py-3.5 px-3">{severityBadge(f.severity)}</td>
                  <td className="py-3.5 px-3">
                    <button
                      onClick={() => setRawProofModal(f)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 font-semibold text-[11px] hover:border-blue-400"
                    >
                      <Eye className="w-3.5 h-3.5 text-blue-600" /> Voir la preuve brute
                    </button>
                  </td>
                  <td className="py-3.5 px-3 text-slate-600 dark:text-slate-300 max-w-xs">{f.recommendation}</td>
                  <td className="py-3.5 px-3 text-right">
                    {isGap ? (
                      <button
                        onClick={() => handleConvertFindingToRisk(f)}
                        disabled={isConverted}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                          isConverted
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                            : "bg-[#0A192F] hover:bg-slate-800 text-white"
                        }`}
                      >
                        {isConverted ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Risque GRC créé
                          </>
                        ) : (
                          <>
                            <PlusCircle className="w-3.5 h-3.5 text-emerald-400" /> Convertir en Risque GRC
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-600">Conforme</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Modale Preuve Technique Brute */}
      {rawProofModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#0F1E38] rounded-2xl border border-slate-200 dark:border-slate-700 max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700">
                  Preuve Technique Brute ({scanMode})
                </span>
                <h3 className="text-base font-extrabold mt-1.5">{rawProofModal.control}</h3>
              </div>
              <button onClick={() => setRawProofModal(null)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500">
                <X className="w-4 h-4" />
              </button>
            </div>
            <pre className="p-3.5 rounded-xl bg-slate-950 text-emerald-400 font-mono text-xs overflow-x-auto whitespace-pre-wrap">
              {rawProofModal.raw_proof}
            </pre>
            <div className="flex justify-end">
              <button onClick={() => setRawProofModal(null)} className="px-4 py-2 rounded-lg bg-[#0A192F] text-white text-xs font-bold">
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
