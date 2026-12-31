"use client";

import React, { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { AuthFetch, readApiError } from "@/lib/apiClient";
import { Notice, PageHeader, PanelHeader, Tag } from "./grc/ui";

function EngineNote({ engine }: { engine: string }) {
  const isModel = engine.startsWith("Ollama");
  return (
    <p className="muted mt-3 flex flex-wrap items-center gap-2 text-[13px]">
      {!isModel && <Tag tone="wait">Texte type, non rédigé par l&apos;IA</Tag>}
      {isModel ? engine : "Le modèle n'a pas répondu à temps."}
    </p>
  );
}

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
    } catch {
      setRagError("Le copilote ne répond pas. Vérifiez que la plateforme est démarrée, puis réessayez.");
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
    } catch {
      setRagError("Le copilote ne répond pas. Vérifiez que la plateforme est démarrée, puis réessayez.");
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
    <>
      <PageHeader title="Copilote IA" description="Posez vos questions normatives à un modèle hébergé sur place. Il n'a pas accès au coffre-fort, et le RSSI garde la validation finale." />
      {ragError && <Notice tone="bad" onClose={() => setRagError(null)}>{ragError}</Notice>}

      <section className="panel">
        <PanelHeader title="Poser une question" description={`Contexte : ${organizationName}`} />
        <form onSubmit={handleAskRag} className="space-y-4 p-5">
          <div>
            <label className="field-label" htmlFor="rag-question">Question</label>
            <textarea id="rag-question" rows={3} value={question} onChange={(e) => setQuestion(e.target.value)} className="field" />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="field-label" htmlFor="rag-framework">Référentiel</label>
              <select id="rag-framework" value={frameworkFilter} onChange={(e) => setFrameworkFilter(e.target.value)} className="field">
                <option value="ALL">Tous les référentiels</option>
                <option value="ISO">ISO 27001</option>
                <option value="NIST">NIST CSF 2.0</option>
                <option value="ANC">Directive ANC</option>
              </select>
            </div>
            <button type="submit" disabled={loadingAsk || !question.trim()} className="btn btn-primary">
              {loadingAsk && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{loadingAsk ? "Rédaction de la réponse" : "Poser la question"}
            </button>
            {loadingAsk && <p className="muted text-[13px]" role="status">Le modèle tourne sur cette machine : comptez jusqu&apos;à une minute.</p>}
          </div>
        </form>
        {ragResponse && (
          <div className="border-t border-slate-200 p-5 dark:border-slate-800">
            <p className="max-w-prose whitespace-pre-line text-[15px] leading-relaxed">{ragResponse.answer}</p>
            <div className="mt-5 flex flex-wrap items-center gap-2 text-sm"><span className="muted">Sources</span>{ragResponse.citations.map((c) => <Tag key={c.control_code}>{c.control_code}</Tag>)}</div>
            <EngineNote engine={ragResponse.engine} />
          </div>
        )}
      </section>

      <section className="panel">
        <PanelHeader title="Rédiger un brouillon de politique" description="Un point de départ à relire, puis à faire valider par le RSSI." />
        <div className="flex flex-wrap items-end gap-3 p-5">
          <div>
            <label className="field-label" htmlFor="policy-type">Document</label>
            <select id="policy-type" value={policyType} onChange={(e) => { setPolicyType(e.target.value as any); setGeneratedPolicy(null); }} className="field">
              <option value="PSSI">Politique de sécurité (PSSI)</option>
              <option value="PCA">Plan de continuité d&apos;activité (PCA)</option>
              <option value="REMEDIATION_PLAN">Plan de remédiation</option>
            </select>
          </div>
          <button type="button" onClick={handleGeneratePolicy} disabled={loadingPolicy} className="btn btn-primary">
            {loadingPolicy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{loadingPolicy ? "Rédaction en cours" : "Rédiger le brouillon"}
          </button>
        </div>
        {generatedPolicy && (
          <div className="space-y-4 border-t border-slate-200 p-5 dark:border-slate-800">
            <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-md bg-slate-50 p-5 text-sm dark:bg-slate-900">{generatedPolicy.document_text}</div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <EngineNote engine={generatedPolicy.engine} />
              <button type="button" onClick={downloadDraftTxt} className="btn btn-secondary"><Download className="h-4 w-4" aria-hidden />Télécharger le brouillon</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
