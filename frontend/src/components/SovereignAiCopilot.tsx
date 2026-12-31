"use client";

import React, { useState } from "react";
import { Bot, Send, FileText, Download, ShieldCheck, BookOpen } from "lucide-react";
import { AuthFetch, readApiError } from "@/lib/apiClient";

export function SovereignAiCopilot({
  organizationName,
  tenantId,
  authFetch,
}: {
  organizationName: string;
  tenantId: string;
  authFetch: AuthFetch;
}) {
  const [question, setQuestion] = useState(
    "Quelles preuves exiger pour valider simultanément ISO A.8.13, NIST PR.DS et ANC-04 ?"
  );
  const [frameworkFilter, setFrameworkFilter] = useState("ALL");
  const [loadingAsk, setLoadingAsk] = useState(false);
  const [ragResponse, setRagResponse] = useState<{
    answer: string;
    engine: string;
    tenant_scope?: string;
    citations: { control_code: string; framework: string; title: string }[];
  } | null>(null);

  const [policyType, setPolicyType] = useState<"PSSI" | "PCA" | "REMEDIATION_PLAN">("PSSI");
  const [loadingPolicy, setLoadingPolicy] = useState(false);
  const [generatedPolicy, setGeneratedPolicy] = useState<{
    document_text: string;
    engine: string;
    tenant_scope?: string;
  } | null>(null);
  const [ragError, setRagError] = useState<string | null>(null);

  const handleAskRag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setLoadingAsk(true);
    setRagError(null);
    try {
      const res = await authFetch("/api/v1/ai/rag/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question,
          tenant_id: tenantId,
          organization_name: organizationName,
          framework_filter: frameworkFilter,
        }),
      });
      if (res.ok) {
        setRagResponse(await res.json());
      } else {
        setRagError(await readApiError(res, "Échec de l'interrogation du copilote."));
      }
    } finally {
      setLoadingAsk(false);
    }
  };

  const handleGeneratePolicy = async () => {
    setLoadingPolicy(true);
    setRagError(null);
    try {
      const res = await authFetch("/api/v1/ai/rag/generate-policy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          policy_type: policyType,
          organization_name: organizationName,
          tenant_id: tenantId,
        }),
      });
      if (res.ok) {
        setGeneratedPolicy(await res.json());
      } else {
        setRagError(await readApiError(res, "Échec de la génération du modèle."));
      }
    } finally {
      setLoadingPolicy(false);
    }
  };

  const downloadDraftTxt = () => {
    if (!generatedPolicy) return;
    const blob = new Blob([generatedPolicy.document_text], { type: "text/plain;charset=utf-8" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${policyType}_${organizationName.replace(/\s+/g, "_")}_Brouillon_RSSI.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div>
          <h2 className="text-base font-extrabold flex items-center gap-2">
            <Bot className="w-5 h-5 text-emerald-600" />
            Copilote IA Souverain &amp; RAG Normatif (Qwen + PostgreSQL pgvector)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            100 % auto-hébergé (zéro fuite cloud, zéro accès aux fichiers chiffrés .enc) • Validation finale par le RSSI
          </p>
        </div>
        <span className="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
          Périmètre isolé : {tenantId}
        </span>
      </div>

      {ragError && (
        <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">{ragError}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Colonne 1 : Assistant RAG Normatif */}
        <div className="space-y-3">
          <form onSubmit={handleAskRag} className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                Interroger la base vectorielle (ISO 27001, NIST CSF 2.0, Directive ANC) :
              </label>
              <select
                value={frameworkFilter}
                onChange={(e) => setFrameworkFilter(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1 text-xs font-bold"
              >
                <option value="ALL">Tous référentiels</option>
                <option value="ISO">ISO 27001</option>
                <option value="NIST">NIST CSF 2.0</option>
                <option value="ANC">Directive ANC</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent p-3 text-sm"
            />
            <button
              type="submit"
              disabled={loadingAsk}
              className="inline-flex items-center gap-2 bg-[#0A192F] hover:bg-slate-800 text-white px-4 py-2 rounded-xl text-xs font-bold"
            >
              <Send className="w-3.5 h-3.5 text-emerald-400" />
              {loadingAsk ? "Recherche pgvector & synthèse Qwen..." : "Interroger le RAG Souverain"}
            </button>
          </form>

          {ragResponse && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-bold text-emerald-700">{ragResponse.engine}</span>
                <span>Isolation : {ragResponse.tenant_scope}</span>
              </div>
              <p className="whitespace-pre-line text-slate-800 dark:text-slate-200 leading-relaxed text-sm">
                {ragResponse.answer}
              </p>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                {ragResponse.citations.map((c) => (
                  <span key={c.control_code} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold text-[11px]">
                    <BookOpen className="w-3 h-3" /> {c.control_code}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Colonne 2 : Générateur de Politiques (PSSI, PCA, Plan de Remédiation) */}
        <div className="space-y-3 bg-slate-50/70 dark:bg-slate-900/40 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <p className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-blue-600" />
            Générer un Modèle de Politique prêt pour Validation RSSI
          </p>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={policyType}
              onChange={(e) => setPolicyType(e.target.value as any)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-bold"
            >
              <option value="PSSI">Politique de Sécurité (PSSI)</option>
              <option value="PCA">Plan de Continuité d&apos;Activité (PCA)</option>
              <option value="REMEDIATION_PLAN">Plan de Remédiation Priorisé</option>
            </select>
            <button
              type="button"
              onClick={handleGeneratePolicy}
              disabled={loadingPolicy}
              className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-lg text-xs font-bold"
            >
              <ShieldCheck className="w-4 h-4" />
              {loadingPolicy ? "Génération..." : "Générer le Brouillon"}
            </button>
          </div>

          {generatedPolicy && (
            <div className="space-y-2.5">
              <pre className="p-3.5 rounded-xl bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono whitespace-pre-wrap max-h-64 overflow-y-auto text-slate-800 dark:text-slate-200">
                {generatedPolicy.document_text}
              </pre>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500">{generatedPolicy.engine}</span>
                <button
                  type="button"
                  onClick={downloadDraftTxt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1D4ED8] text-white text-xs font-bold"
                >
                  <Download className="w-3.5 h-3.5" /> Exporter le Modèle
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
