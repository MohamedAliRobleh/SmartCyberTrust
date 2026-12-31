"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  FileDown, Lock, Upload, History, Sparkles,
  LogOut, Copy, Check, Download, Info, X,
  ArrowRight, Tag, FileSignature, Award, AlertTriangle, Loader2,
} from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { FileTypeIcon } from "./FileTypeIcon";
import { PassphraseModal } from "./PassphraseModal";
import { AuthFetch } from "@/lib/apiClient";
import {
  encryptAndUploadZeroKnowledge, downloadAndDecryptVaultFile, WrongPassphraseError,
} from "@/lib/zeroKnowledgeCrypto";
import { GRC_REQUIREMENTS, GrcRequirement } from "@/lib/grcMeshStore";
import { Engagement, listEngagements, signNda, downloadEngagementPdf } from "@/lib/engagementsApi";
import { VaultDocument, listVaultDocuments } from "@/lib/vaultApi";

export function ClientPortalView({
  clientEmail,
  authFetch,
  onLogout,
}: {
  clientEmail: string;
  authFetch: AuthFetch;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<"offers" | "vault" | "history">("offers");
  const fileRef = useRef<HTMLInputElement>(null);

  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [clientFiles, setClientFiles] = useState<VaultDocument[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [signingEngagement, setSigningEngagement] = useState<Engagement | null>(null);
  const [signerName, setSignerName] = useState("Directeur Général / Représentant Légal");
  const [signerRole, setSignerRole] = useState("Direction Générale");
  const [ndaAgreed, setNdaAgreed] = useState(false);
  const [ndaPassphrase, setNdaPassphrase] = useState("");
  const [signingBusy, setSigningBusy] = useState(false);
  const [signingError, setSigningError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [metadataDoc, setMetadataDoc] = useState<VaultDocument | null>(null);
  const [selectedReqDetail, setSelectedReqDetail] = useState<GrcRequirement | null>(null);
  const [selectedReqCodes, setSelectedReqCodes] = useState<string[]>(["ISO A.5.15", "NIST PR.AA", "ANC-07"]);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);

  type PassphraseTask = { mode: "encrypt"; file: File } | { mode: "decrypt"; doc: VaultDocument };
  const [passphraseTask, setPassphraseTask] = useState<PassphraseTask | null>(null);
  const [passphraseBusy, setPassphraseBusy] = useState(false);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [eng, docs] = await Promise.all([listEngagements(authFetch), listVaultDocuments(authFetch)]);
      setEngagements(eng);
      setClientFiles(docs.filter((d) => !d.is_nda));
    } catch (err: any) {
      setLoadError(err.message || "Impossible de charger votre dossier.");
    }
  }, [authFetch]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleConfirmNdaAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signingEngagement || !ndaAgreed || ndaPassphrase.length < 8) return;
    setSigningBusy(true);
    setSigningError(null);
    try {
      const signedAt = new Date().toLocaleString("fr-CA");
      const ndaText = [
        "ACCORD DE NON-DIVULGATION & CONFIDENTIALITÉ (NDA) — CYBERTRUST INC",
        `Dossier : ${signingEngagement.id} (${signingEngagement.company_name} - ${signingEngagement.tenant_code})`,
        `Offre acceptée : ${signingEngagement.offer_title}`,
        `Signataire : ${signerName} (${signerRole}) — ${clientEmail}`,
        `Date et heure : ${signedAt}`,
        "Engagement : Protection stricte des données d'audit, chiffrement AES-256-GCM et isolement silo S3.",
      ].join("\n");

      const ndaFile = new File([ndaText], `NDA_Signe_${signingEngagement.company_name.replace(/\s+/g, "_")}.txt`, { type: "text/plain" });
      const uploaded = await encryptAndUploadZeroKnowledge(
        ndaFile,
        ndaFile.name,
        ndaPassphrase,
        "NDA Signé — Silo S3",
        authFetch,
        { engagementId: signingEngagement.id, isNda: true }
      );

      await signNda(authFetch, signingEngagement.id, {
        signer_name: signerName,
        signer_role: signerRole,
        nda_object_key: uploaded.id,
        nda_sha256: uploaded.sha256_hash,
      });

      setSigningEngagement(null);
      setNdaPassphrase("");
      setNdaAgreed(false);
      await refresh();
      setTab("vault");
    } catch (err: any) {
      setSigningError(err.message || "Échec de la signature du NDA.");
    } finally {
      setSigningBusy(false);
    }
  };

  const toggleReqCode = (code: string) => {
    setSelectedReqCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handleCopyHash = async (doc: VaultDocument) => {
    try {
      await navigator.clipboard.writeText(doc.sha256_hash);
    } catch {}
    setCopiedId(doc.id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPassphraseError(null);
    setPassphraseTask({ mode: "encrypt", file });
  };

  const handlePassphraseSubmit = async (passphrase: string) => {
    if (!passphraseTask) return;
    setPassphraseBusy(true);
    setPassphraseError(null);
    try {
      if (passphraseTask.mode === "encrypt") {
        await encryptAndUploadZeroKnowledge(
          passphraseTask.file,
          passphraseTask.file.name,
          passphrase,
          "Preuve Client Silo S3",
          authFetch,
          { requirementCodes: selectedReqCodes.length > 0 ? selectedReqCodes : ["ISO A.5.1"] }
        );
        await refresh();
      } else {
        await downloadAndDecryptVaultFile(passphraseTask.doc, passphrase, authFetch);
      }
      setPassphraseTask(null);
    } catch (err: any) {
      setPassphraseError(err instanceof WrongPassphraseError ? err.message : err.message || "Échec de l'opération cryptographique.");
    } finally {
      setPassphraseBusy(false);
    }
  };

  const handleDownloadDeliveredPdf = async (eng: Engagement) => {
    setPdfBusyId(eng.id);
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
      setLoadError(err.message || "Échec du téléchargement du rapport.");
    } finally {
      setPdfBusyId(null);
    }
  };

  const deliveredEngagements = engagements.filter((e) => e.stage === "LIVRE_AU_CLIENT");

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 sticky top-0 z-20 shadow-xs">
        <div className="max-w-6xl mx-auto flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-3 min-w-0">
              <CyberTrustLogo size={40} />
              <div className="min-w-0">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                  <span className="font-extrabold text-base text-slate-900 tracking-tight leading-none">
                    CyberTrust <span className="text-emerald-600">inc</span>
                  </span>
                  <span className="w-fit px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-blue-50 text-blue-700 border border-blue-200">
                    PORTAIL CLIENT ENTREPRISE
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate mt-1">
                  Connecté : <strong className="text-slate-700">{clientEmail}</strong>
                </p>
              </div>
            </div>
            <button onClick={onLogout} className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600">
              <LogOut className="w-3.5 h-3.5" /> Quitter
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <nav className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200/70">
              <button onClick={() => setTab("offers")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${tab === "offers" ? "bg-[#0A192F] text-white" : "text-slate-600"}`}>
                <Sparkles className="w-3.5 h-3.5 text-emerald-500" /> 1. Offres &amp; NDA ({engagements.length})
              </button>
              <button onClick={() => setTab("vault")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${tab === "vault" ? "bg-[#0A192F] text-white" : "text-slate-600"}`}>
                <Lock className="w-3.5 h-3.5 text-emerald-500" /> 2. Preuves &amp; Coffre-Fort
              </button>
              <button onClick={() => setTab("history")} className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${tab === "history" ? "bg-[#0A192F] text-white" : "text-slate-600"}`}>
                <History className="w-3.5 h-3.5" /> 3. Rapports Validés RSSI ({deliveredEngagements.length})
              </button>
            </nav>
            <button onClick={onLogout} className="hidden lg:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:bg-red-50 hover:text-red-600">
              <LogOut className="w-3.5 h-3.5" /> Quitter
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6">
        {loadError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center justify-between gap-3">
            <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4 shrink-0" />{loadError}</span>
            <button onClick={() => setLoadError(null)} className="font-bold">Fermer</button>
          </div>
        )}

        {/* ÉTAPE 1 : OFFRES & SIGNATURE NDA */}
        {tab === "offers" && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Offres de Mission &amp; Signature Électronique du NDA</h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Acceptez l&apos;offre et signez l&apos;Accord de Confidentialité (NDA) pour ouvrir votre silo sécurisé S3.
              </p>
            </div>

            {engagements.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                Aucune offre pour l&apos;instant. Votre auditeur CyberTrust inc vous enverra une offre de mission dès l&apos;ouverture de votre dossier.
              </div>
            ) : (
              <div className="space-y-4">
                {engagements.map((eng) => (
                  <div key={eng.id} className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-4">
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold text-slate-400">{eng.tenant_code}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700">{eng.company_name}</span>
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            eng.stage === "OFFRE_ENVOYEE" ? "bg-amber-50 text-amber-800 border border-amber-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          }`}>
                            {eng.stage === "OFFRE_ENVOYEE" ? "En attente acceptation & NDA" : eng.stage === "LIVRE_AU_CLIENT" ? "Audit terminé — Rapport disponible" : "Offre acceptée • NDA signé (Silo S3 actif)"}
                          </span>
                        </div>
                        <h2 className="text-lg font-extrabold text-slate-900 mt-2">{eng.offer_title}</h2>
                        <p className="text-xs text-slate-500 mt-1">
                          Périmètre : <strong>{eng.domain}</strong> • Référentiels : {eng.frameworks.join(", ")}
                        </p>
                      </div>
                      <p className="text-sm font-extrabold text-slate-900">{eng.offer_price}</p>
                    </div>

                    {eng.nda_signed_at && (
                      <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs text-emerald-950 space-y-1">
                        <p className="font-bold flex items-center gap-1.5">
                          <FileSignature className="w-4 h-4 text-emerald-600" />
                          NDA Signé électroniquement par {eng.nda_signed_by} ({eng.nda_signed_role}) le {eng.nda_signed_at}
                        </p>
                        <p className="font-mono text-[11px] text-emerald-800 break-all">SHA-256 : {eng.nda_sha256}</p>
                      </div>
                    )}

                    {eng.stage === "OFFRE_ENVOYEE" ? (
                      <div className="pt-3 border-t border-slate-100">
                        <button onClick={() => { setSigningEngagement(eng); setSigningError(null); }} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-bold shadow-xs">
                          <FileSignature className="w-4 h-4" /> Accepter l&apos;offre &amp; Signer le NDA
                        </button>
                      </div>
                    ) : (
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2.5">
                        <button onClick={() => setTab("vault")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0A192F] text-white text-xs font-bold">
                          <Lock className="w-3.5 h-3.5 text-emerald-400" /> Déposer nos preuves dans le Coffre-Fort
                        </button>
                        {eng.stage === "LIVRE_AU_CLIENT" && (
                          <button onClick={() => setTab("history")} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold">
                            <Award className="w-3.5 h-3.5" /> Consulter le Rapport Validé par le RSSI
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ÉTAPE 2 : COFFRE-FORT & PREUVES */}
        {tab === "vault" && (
          <div className="space-y-5">
            <input ref={fileRef} type="file" onChange={handleFileChosen} className="hidden" />
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Coffre-Fort Client Zero-Knowledge (Silo S3 Isolé)</h1>
                  <p className="text-xs sm:text-sm text-slate-500 mt-1">Chiffrement AES-256-GCM dans votre navigateur avec une phrase secrète saisie par vous.</p>
                </div>
                <button onClick={() => fileRef.current?.click()} className="inline-flex items-center justify-center gap-2 bg-[#10B981] hover:bg-emerald-600 text-white px-4 py-2.5 rounded-lg text-xs font-bold shrink-0">
                  <Upload className="w-4 h-4" /> Chiffrer & Déposer un Document
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <label className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-blue-600" /> Exigences couvertes par cette preuve (« Répondre une fois ») :
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GRC_REQUIREMENTS.map((req) => {
                    const active = selectedReqCodes.includes(req.code);
                    return (
                      <button key={req.code} type="button" onClick={() => toggleReqCode(req.code)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${active ? "bg-[#0A192F] text-white border-[#0A192F]" : "bg-white text-slate-600 border-slate-200"}`}>
                        {active ? "✓ " : "+ "}{req.code}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-600">
                <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200">1. Lecture locale</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">2. Chiffrement AES-256-GCM</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="px-2.5 py-1 rounded-md bg-slate-50 border border-slate-200">3. Stockage Silo S3 (.enc)</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200 text-blue-800">4. Empreinte SHA-256</span>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-x-auto">
              {clientFiles.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">Aucun document déposé pour l&apos;instant.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500 bg-slate-50 uppercase text-[11px]">
                    <tr>
                      <th className="py-3.5 px-4">Fichier Chiffré</th>
                      <th className="py-3.5 px-4">Empreinte SHA-256</th>
                      <th className="py-3.5 px-4">Revue Auditeur</th>
                      <th className="py-3.5 px-4">Couverture GRC</th>
                      <th className="py-3.5 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {clientFiles.map((f) => (
                      <tr key={f.id}>
                        <td className="py-3.5 px-4 flex items-center gap-3">
                          <FileTypeIcon filename={f.name} />
                          <div>
                            <p className="font-bold text-slate-900">{f.name}</p>
                            <p className="text-[11px] text-slate-400">{(f.size_bytes / 1024).toFixed(0)} Ko • {new Date(f.created_at).toLocaleDateString("fr-CA")}</p>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-600">
                          sha256: {f.sha256_hash.slice(0, 10)}...{f.sha256_hash.slice(-6)}
                          {copiedId === f.id && <span className="ml-2 font-sans text-[10px] font-bold text-emerald-600">Copié !</span>}
                        </td>
                        <td className="py-3.5 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${f.validation_status === "Validée" ? "bg-emerald-50 text-emerald-700" : f.validation_status === "Rejetée" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-800"}`}>
                            {f.validation_status}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex flex-wrap gap-1">
                            {f.requirement_codes.map((code) => (
                              <button key={code} onClick={() => { const r = GRC_REQUIREMENTS.find((x) => x.code === code); if (r) setSelectedReqDetail(r); }} className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold text-[10px]">
                                {code}
                              </button>
                            ))}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700">AES-256-GCM</span>
                            <button onClick={() => handleCopyHash(f)} title="Copier SHA-256" className="p-1.5 rounded border border-slate-200">
                              {copiedId === f.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                            <button onClick={() => { setPassphraseError(null); setPassphraseTask({ mode: "decrypt", doc: f }); }} title="Déchiffrer" className="p-1.5 rounded bg-[#0A192F] text-white">
                              <Download className="w-3.5 h-3.5" />
                            </button>
                            <button onClick={() => setMetadataDoc(f)} title="Métadonnées" className="p-1.5 rounded border border-slate-200">
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        )}

        {/* ÉTAPE 3 : RAPPORTS VALIDÉS PAR LE RSSI / COMSI */}
        {tab === "history" && (
          <div className="space-y-5">
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Rapports d&apos;Audit Validés par le RSSI / COMSI</h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">Livrables finaux approuvés par validation humaine (Human-in-the-Loop) et signés numériquement.</p>
            </div>

            {deliveredEngagements.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                Aucun rapport final n&apos;a encore été publié par le RSSI pour votre dossier.
              </div>
            ) : (
              <div className="space-y-4">
                {deliveredEngagements.map((eng) => (
                  <div key={eng.id} className="bg-white rounded-xl border-2 border-emerald-300 p-6 shadow-sm space-y-4">
                    <div className="flex flex-wrap justify-between items-start gap-3">
                      <div>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          ✔ VALIDÉ PAR RSSI / COMSI • {eng.rssi_validated_at}
                        </span>
                        <h2 className="text-lg font-extrabold text-slate-900 mt-2">{eng.offer_title}</h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Signé par : <strong>{eng.rssi_signed_by}</strong> • Décision : <strong>{eng.rssi_decision}</strong>
                        </p>
                      </div>
                      <button onClick={() => handleDownloadDeliveredPdf(eng)} disabled={pdfBusyId === eng.id} className="inline-flex items-center gap-2 bg-[#1D4ED8] hover:bg-blue-700 text-white px-4 py-2.5 rounded-lg text-xs font-bold shadow-xs disabled:opacity-60">
                        {pdfBusyId === eng.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />} Télécharger le Rapport PDF Signé
                      </button>
                    </div>
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2 text-xs">
                      <p className="font-bold text-slate-900">Synthèse Technique de l&apos;Auditeur :</p>
                      <p className="text-slate-600">{eng.auditor_summary}</p>
                      <p className="font-bold text-emerald-800 pt-2">Avis Officiel du RSSI / COMSI :</p>
                      <p className="text-slate-700">{eng.rssi_opinion}</p>
                      <p className="font-mono text-[11px] text-slate-500 pt-2 border-t border-slate-200 break-all">
                        Signature SHA-256 du livrable : {eng.report_signature_sha256}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modale de Signature Électronique du NDA (passphrase du coffre incluse) */}
      {signingEngagement && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmNdaAndAccept} className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700">Accord de Confidentialité (NDA)</span>
                <h3 className="text-base font-extrabold text-slate-900 mt-1">Signature électronique — {signingEngagement.company_name}</h3>
              </div>
              <button type="button" onClick={() => setSigningEngagement(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5 leading-relaxed">
              <p>
                En signant ce NDA, <strong>{signingEngagement.company_name}</strong> accepte l&apos;offre <strong>« {signingEngagement.offer_title} »</strong> et autorise l&apos;ouverture d&apos;un silo chiffré dédié dans l&apos;infrastructure souveraine <strong>CyberTrust inc</strong>.
              </p>
              <p className="text-[11px] text-slate-500">La lettre signée sera horodatée, hachée en SHA-256 et chiffrée AES-256-GCM avec la phrase secrète ci-dessous avant archivage dans le silo S3/MinIO.</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-bold mb-1">Nom &amp; Prénom du Signataire</label>
                <input required value={signerName} onChange={(e) => setSignerName(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
              <div>
                <label className="block font-bold mb-1">Fonction / Titre</label>
                <input required value={signerRole} onChange={(e) => setSignerRole(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
              </div>
            </div>

            <div>
              <label className="block font-bold mb-1 text-xs">Phrase secrète du coffre (jamais envoyée, min. 8 caractères)</label>
              <input required type="password" minLength={8} value={ndaPassphrase} onChange={(e) => setNdaPassphrase(e.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs" />
              <p className="text-[11px] text-amber-700 mt-1">Notez-la : elle sera nécessaire pour déchiffrer vos futures preuves de ce dossier.</p>
            </div>

            <label className="flex items-start gap-2 text-xs cursor-pointer">
              <input type="checkbox" checked={ndaAgreed} onChange={(e) => setNdaAgreed(e.target.checked)} className="mt-0.5 accent-emerald-600" />
              <span>
                Je confirme avoir l&apos;autorité pour engager <strong>{signingEngagement.company_name}</strong> et j&apos;accepte les clauses de confidentialité et d&apos;audit de <strong>CyberTrust inc</strong>.
              </span>
            </label>

            {signingError && <p className="text-xs text-red-600 font-semibold">{signingError}</p>}

            <div className="pt-2 flex justify-end gap-2">
              <button type="button" onClick={() => setSigningEngagement(null)} className="px-4 py-2 text-xs font-semibold text-slate-500">Annuler</button>
              <button type="submit" disabled={signingBusy || !ndaAgreed || ndaPassphrase.length < 8} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-bold disabled:opacity-60">
                <FileSignature className="w-4 h-4" />
                {signingBusy ? "Archivage S3 & Signature..." : "Signer le NDA & Démarrer l'Audit"}
              </button>
            </div>
          </form>
        </div>
      )}

      {selectedReqDetail && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 shadow-2xl space-y-3">
            <h3 className="text-base font-extrabold">{selectedReqDetail.code} — {selectedReqDetail.title}</h3>
            <p className="text-xs text-slate-600">{selectedReqDetail.description}</p>
            <div className="flex justify-end">
              <button onClick={() => setSelectedReqDetail(null)} className="px-4 py-2 rounded-lg bg-[#0A192F] text-white text-xs font-bold">Fermer</button>
            </div>
          </div>
        </div>
      )}

      {metadataDoc && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-6 shadow-2xl space-y-3 text-xs">
            <h3 className="text-base font-extrabold">{metadataDoc.name}</h3>
            <p><strong>Déposé par :</strong> {metadataDoc.uploaded_by_email} ({new Date(metadataDoc.created_at).toLocaleString("fr-CA")})</p>
            <p className="font-mono break-all bg-slate-50 p-2 rounded border">{metadataDoc.sha256_hash}</p>
            <div className="flex justify-end">
              <button onClick={() => setMetadataDoc(null)} className="px-4 py-2 rounded-lg bg-[#0A192F] text-white font-bold">Fermer</button>
            </div>
          </div>
        </div>
      )}

      {passphraseTask && (
        <PassphraseModal
          mode={passphraseTask.mode}
          fileLabel={passphraseTask.mode === "encrypt" ? passphraseTask.file.name : passphraseTask.doc.name}
          busy={passphraseBusy}
          error={passphraseError}
          onCancel={() => { setPassphraseTask(null); setPassphraseError(null); }}
          onSubmit={handlePassphraseSubmit}
        />
      )}

      <footer className="bg-white border-t border-slate-200 px-4 sm:px-8 py-4 mt-10">
        <div className="max-w-6xl mx-auto text-xs text-slate-500 text-center sm:text-left">
          <strong className="text-slate-700">CyberTrust inc</strong> • Espace Souverain Isolé • Confidentialité &amp; Support
        </div>
      </footer>
    </div>
  );
}
