"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Home, FileCheck2, Radar, Share2, Briefcase, FileSpreadsheet, Settings,
  Sun, Moon, FileDown, Globe, Database, Users, Server, Smartphone,
  KeyRound, FolderOpen, LogOut,
} from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { FileTypeIcon } from "./FileTypeIcon";
import { AuthPortalScreen } from "./AuthPortals";
import { OidcErrorBanner } from "./OidcErrorBanner";
import { AsmScannerModule, ConvertedGrcRisk } from "./AsmScannerModule";
import { EngagementWorkflowModule } from "./EngagementWorkflowModule";
import { SovereignAiCopilot } from "./SovereignAiCopilot";
import { encryptAndUploadZeroKnowledge } from "@/lib/zeroKnowledgeCrypto";
import { loginWithKeycloakSSO, logoutKeycloakSSO, exchangeOidcCode } from "@/lib/oidcAuth";
import {
  EvidenceDocument,
  ValidationStatus,
  loadEvidenceMesh,
  saveEvidenceMesh,
  computeMeshMetrics,
} from "@/lib/grcMeshStore";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
type NavId = "dashboard" | "audits" | "asm" | "datamap" | "vault" | "reports" | "settings";

export function GrcAuditorConsole() {
  const [authenticated, setAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState("auditeur@cybertrust.inc");
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | undefined>(undefined);

  const [activeNav, setActiveNav] = useState<NavId>("dashboard");
  const [lang, setLang] = useState<"fr" | "en">("fr");
  const [darkMode, setDarkMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
  }, [darkMode]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const err = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");

    if (err) {
      setAuthenticated(false);
      setAccessToken(null);
      return;
    }

    if (code) {
      exchangeOidcCode(code, state)
        .then((session) => {
          setAccessToken(session.accessToken);
          setIdToken(session.idToken);
          setUserEmail(session.email);
          setAuthenticated(true);
          url.searchParams.delete("code");
          url.searchParams.delete("state");
          url.searchParams.delete("session_state");
          url.searchParams.delete("iss");
          url.searchParams.delete("portal");
          window.history.replaceState({}, document.title, url.pathname);
        })
        .catch((e: any) => {
          setAuthenticated(false);
          setAuthError(e.message || "Échec de validation OIDC PKCE.");
        });
    }
  }, []);

  const [orgName, setOrgName] = useState("Banque Nationale — Tenant #01");
  const [controls, setControls] = useState({
    mfa_enabled: true,
    encryption_at_rest: true,
    incident_response_plan: false,
    regular_backups: true,
    staff_phishing_training: true,
    access_review_quarterly: false,
  });
  const [evidenceMesh, setEvidenceMesh] = useState<EvidenceDocument[]>([]);
  const [ancScore, setAncScore] = useState(88);
  const [grcScore, setGrcScore] = useState(78);
  const [isoScore, setIsoScore] = useState(82);
  const [nistScore, setNistScore] = useState(74);
  const [asmRisks, setAsmRisks] = useState<ConvertedGrcRisk[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);

  const [passphrase] = useState("CyberTrust2026!");
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultRows, setVaultRows] = useState<any[]>([
    { id: "1", name: "Rapport_Audit_ISO27001_2026.pdf.enc", size: "14,2 Mo", hash: "sha256: 8f4e9a...c12b", level: "Strictement Confidentiel", levelStyle: "bg-red-50 text-red-600", expiry: "7 jours restants", isBackend: false },
    { id: "2", name: "Registre_Traitements_RH_ANC.xlsx.enc", size: "4,1 Mo", hash: "sha256: 3b1c7d...f901", level: "Interne / RH", levelStyle: "bg-amber-50 text-amber-700", expiry: "Archivé S3", isBackend: false },
    { id: "3", name: "Politique_Securite_PSSI_2026.docx.enc", size: "2,8 Mo", hash: "sha256: a7d2e4...31b8", level: "Diffusion Restreinte", levelStyle: "bg-blue-50 text-blue-700", expiry: "Sans expiration", isBackend: false },
    { id: "4", name: "Certificats_Clefs_Chiffrement.json.enc", size: "420 Ko", hash: "sha256: 4f9e1a...782c", level: "Administrateur Seul", levelStyle: "bg-slate-100 text-slate-700", expiry: "Accès local", isBackend: false },
  ]);

  useEffect(() => {
    const docs = loadEvidenceMesh();
    setEvidenceMesh(docs);
    const m = computeMeshMetrics(docs);
    if (m.validatedDocumentsCount > 0) {
      setIsoScore(Math.max(33, m.isoPct));
      setNistScore(Math.max(33, m.nistPct));
      setAncScore(Math.max(33, m.ancPct));
      setGrcScore(Math.max(33, m.maturityScore));
    }
  }, [authenticated, activeNav]);

  const handleReviewEvidence = (docId: string, newStatus: ValidationStatus) => {
    const updated = evidenceMesh.map((d) =>
      d.id === docId
        ? {
            ...d,
            validationStatus: newStatus,
            reviewerNote:
              newStatus === "Validée"
                ? "Preuve validée par l'auditeur GRC (SHA-256 vérifié)."
                : "Preuve rejetée : document non conforme.",
          }
        : d
    );
    setEvidenceMesh(updated);
    saveEvidenceMesh(updated);
    const m = computeMeshMetrics(updated);
    setIsoScore(m.isoPct);
    setNistScore(m.nistPct);
    setAncScore(m.ancPct);
    setGrcScore(m.maturityScore);
  };

  const downloadPdfReport = async () => {
    setPdfLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/v1/grc/report/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organization_name: orgName, sector: "Finance", ...controls }),
      });
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Rapport_Audit_CyberTrust_inc.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } finally {
      setPdfLoading(false);
    }
  };

  const handleVaultUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setVaultBusy(true);
    try {
      const saved = await encryptAndUploadZeroKnowledge(file, passphrase, "Strictement Confidentiel", API_URL);
      setVaultRows((prev) => [
        {
          id: saved.id,
          name: saved.encrypted_filename,
          size: `${Math.max(1, Math.round(file.size / 1024))} Ko`,
          hash: `sha256: ${saved.sha256_hash.slice(0, 6)}...${saved.sha256_hash.slice(-4)}`,
          level: saved.classification,
          levelStyle: "bg-red-50 text-red-600",
          expiry: "Archivé Silo S3",
          isBackend: true,
        },
        ...prev,
      ]);
    } finally {
      setVaultBusy(false);
      e.target.value = "";
    }
  };

  // Écran d'authentification privé de l'Outil GRC (aucun lien vers le portail client)
  if (!authenticated) {
    return (
      <div className="min-h-screen flex flex-col bg-[#060D1A]">
        <OidcErrorBanner externalError={authError} onClear={() => setAuthError(null)} />
        <AuthPortalScreen
          portalType="grc"
          hideBackLink
          onAuthenticated={(email) => {
            setUserEmail(email);
            setAuthenticated(true);
          }}
        />
      </div>
    );
  }

  const sidebarMenu: { id: NavId; label: string; icon: React.ReactNode }[] = [
    { id: "dashboard", label: "Tableau de bord", icon: <Home className="w-4 h-4" /> },
    { id: "audits", label: "Audits & Maillage GRC", icon: <FileCheck2 className="w-4 h-4" /> },
    { id: "asm", label: "Scanner ASM", icon: <Radar className="w-4 h-4" /> },
    { id: "datamap", label: "Cartographie Données", icon: <Share2 className="w-4 h-4" /> },
    { id: "vault", label: "Coffre-Fort Silo", icon: <Briefcase className="w-4 h-4" /> },
    { id: "reports", label: "Dossiers & Validation RSSI", icon: <FileSpreadsheet className="w-4 h-4" /> },
    { id: "settings", label: "Gouvernance IAM", icon: <Settings className="w-4 h-4" /> },
  ];

  const LangThemeControls = () => (
    <div className="flex items-center gap-2">
      <div className="flex items-center bg-white dark:bg-slate-800 rounded-lg p-0.5 border border-slate-200 dark:border-slate-700 text-xs font-bold">
        <button onClick={() => setLang("fr")} className={`px-2.5 py-1 rounded ${lang === "fr" ? "bg-[#0A192F] text-white" : "text-slate-500"}`}>FR</button>
        <button onClick={() => setLang("en")} className={`px-2.5 py-1 rounded ${lang === "en" ? "bg-[#0A192F] text-white" : "text-slate-500"}`}>EN</button>
      </div>
      <button onClick={() => setDarkMode(!darkMode)} className="p-2 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-amber-300">
        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F3F5F8] dark:bg-[#060D1A] text-slate-900 dark:text-slate-100">
      <aside className="w-64 bg-[#0A192F] text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="px-5 py-5 flex items-center gap-3 border-b border-slate-800/80">
            <CyberTrustLogo size={40} />
            <div>
              <div className="font-extrabold text-base tracking-tight text-white">
                CyberTrust <span className="text-emerald-400">inc</span>
              </div>
              <div className="text-xs text-slate-400">Console Interne GRC</div>
            </div>
          </div>

          <nav className="px-3 py-5 space-y-1.5">
            {sidebarMenu.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveNav(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                    active
                      ? "bg-[#112A46] text-emerald-400 border border-emerald-500/40 shadow-sm"
                      : "text-slate-300 hover:bg-[#112240] hover:text-white"
                  }`}
                >
                  <span className={active ? "text-emerald-400" : "text-slate-400"}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-800/80 space-y-2.5">
          <div className="bg-[#112240] rounded-xl px-3.5 py-2.5 border border-slate-700/60">
            <p className="text-xs font-bold text-white truncate">{userEmail}</p>
            <p className="text-[11px] text-emerald-400 mt-0.5">
              {accessToken ? "Jeton OIDC PKCE Vérifié" : "Session Auditeur Isolée"}
            </p>
          </div>
          <button
            onClick={() => {
              if (accessToken) logoutKeycloakSSO("grc", idToken);
              else setAuthenticated(false);
            }}
            className="w-full py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-red-900/60 text-slate-200 flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Déconnexion Sécurisée
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {activeNav === "dashboard" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight">Tableau de Bord Exécutif — Conformité &amp; Maturité</h1>
                <p className="text-sm text-slate-500 mt-1">Pilotage global des audits et risques — CyberTrust inc</p>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={downloadPdfReport} disabled={pdfLoading} className="flex items-center gap-2 bg-[#1D4ED8] hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-sm">
                  <FileDown className="w-4 h-4" />{pdfLoading ? "Génération..." : "Exporter Rapport PDF"}
                </button>
                <LangThemeControls />
              </div>
            </header>

            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Score de Maturité Cyber</p>
                <p className="text-3xl font-extrabold mt-2">{grcScore} <span className="text-base text-slate-400">/ 100</span></p>
                <span className="inline-block mt-2.5 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700">Maturité : Satisfaisante</span>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Conformité ISO 27001</p>
                <p className="text-3xl font-extrabold mt-2">{isoScore}%</p>
                <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3"><div className="bg-[#0F294A] h-full rounded-full" style={{ width: `${isoScore}%` }} /></div>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Conformité NIST CSF 2.0</p>
                <p className="text-3xl font-extrabold mt-2">{nistScore}%</p>
                <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3"><div className="bg-teal-600 h-full rounded-full" style={{ width: `${nistScore}%` }} /></div>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Risques Critiques Ouverts</p>
                <p className="text-3xl font-extrabold mt-2">{3 + asmRisks.length}</p>
                <span className="inline-block mt-2.5 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-700">3 Critiques • 5 Élevés • 10 Moyens</span>
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm flex flex-col items-center">
                <h3 className="text-base font-bold self-start">Évaluation par Domaine (Radar de Maturité)</h3>
                <svg viewBox="0 0 340 220" className="w-full max-w-[350px] h-auto my-3">
                  {[80, 60, 40, 20].map((r, idx) => (
                    <polygon key={idx} points={`170,${110 - r} ${170 + r * 0.866},${110 - r * 0.5} ${170 + r * 0.866},${110 + r * 0.5} 170,${110 + r} ${170 - r * 0.866},${110 + r * 0.5} ${170 - r * 0.866},${110 - r * 0.5}`} fill="none" stroke="#CBD5E1" strokeWidth="1" />
                  ))}
                  <polygon points="170,42 229,76 229,144 170,178 111,144 111,76" fill="rgba(59, 130, 246, 0.14)" stroke="#3B82F6" strokeWidth="1.5" />
                  <polygon points="170,50 220,83 215,137 170,165 118,140 122,81" fill="rgba(16, 185, 129, 0.28)" stroke="#10B981" strokeWidth="2" />
                </svg>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
                <h3 className="text-base font-bold">Progression par Référentiel</h3>
                {[
                  { label: "Directive ANC — Souveraineté & Cyber", pct: ancScore, color: "bg-teal-600" },
                  { label: "ISO/IEC 27001:2022", pct: isoScore, color: "bg-emerald-500" },
                  { label: "NIST CSF 2.0", pct: nistScore, color: "bg-[#0F294A]" },
                  { label: "Protection des Données (Loi Nationale)", pct: 79, color: "bg-blue-600" },
                ].map((b) => (
                  <div key={b.label}>
                    <div className="flex justify-between text-sm font-bold mb-1.5"><span>{b.label}</span><span>{b.pct}%</span></div>
                    <div className="w-full h-3 bg-slate-100 rounded-full"><div className={`${b.color} h-full rounded-full`} style={{ width: `${b.pct}%` }} /></div>
                  </div>
                ))}
              </div>
            </section>
          </main>
        )}

        {activeNav === "audits" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold">Audits GRC &amp; Maillage « Répondre une fois »</h1>
                <p className="text-sm text-slate-500 mt-1">Validation des preuves client SHA-256 et recalcul automatique des scores</p>
              </div>
              <LangThemeControls />
            </header>

            {(() => {
              const metrics = computeMeshMetrics(evidenceMesh);
              return (
                <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                    <h2 className="text-base font-extrabold">Revue des Preuves Client (Silo S3)</h2>
                    <span className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-800">
                      Réutilisation des preuves : {metrics.totalRequirementsCovered} exigences couvertes par {metrics.totalDocumentsCount} documents
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-slate-200 text-slate-500 bg-slate-50/70 text-xs uppercase">
                        <tr><th className="py-3 px-3">Preuve (.enc)</th><th className="py-3 px-3">Exigences Liées</th><th className="py-3 px-3">Statut</th><th className="py-3 px-3 text-right">Décision Auditeur</th></tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {evidenceMesh.map((doc) => (
                          <tr key={doc.id}>
                            <td className="py-3.5 px-3"><p className="font-bold">{doc.name}</p><p className="text-xs font-mono text-slate-400">sha256: {doc.hash}</p></td>
                            <td className="py-3.5 px-3"><div className="flex flex-wrap gap-1.5">{doc.requirementCodes.map((c) => <span key={c} className="px-2.5 py-0.5 rounded bg-blue-50 text-blue-800 font-bold text-xs">{c}</span>)}</div></td>
                            <td className="py-3.5 px-3"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${doc.validationStatus === "Validée" ? "bg-emerald-50 text-emerald-700" : doc.validationStatus === "Rejetée" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-800"}`}>{doc.validationStatus}</span></td>
                            <td className="py-3.5 px-3 text-right space-x-2">
                              <button onClick={() => handleReviewEvidence(doc.id, "Validée")} className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs">Valider</button>
                              <button onClick={() => handleReviewEvidence(doc.id, "Rejetée")} className="px-3.5 py-1.5 rounded-lg border border-red-200 text-red-600 font-bold text-xs">Rejeter</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })()}
            <SovereignAiCopilot organizationName={orgName} tenantId="Tenant #01" />
          </main>
        )}

        {activeNav === "asm" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <div className="flex justify-end"><LangThemeControls /></div>
            <AsmScannerModule selectedTenant={orgName} onTenantChange={setOrgName} onRiskConverted={(r) => setAsmRisks((prev) => [r, ...prev])} />
          </main>
        )}

        {activeNav === "datamap" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex justify-between items-center">
              <div><h1 className="text-2xl font-extrabold">Cartographie des Flux de Données Sensibles</h1><p className="text-sm text-slate-500 mt-1">Isolation des silos et flux Zero Trust</p></div>
              <LangThemeControls />
            </header>
            <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 p-6 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
              <div className="space-y-3">
                <div className="p-4 rounded-xl border border-slate-200 flex items-center gap-3 font-bold"><Globe className="w-5 h-5 text-blue-600" /> Portail Web Public</div>
                <div className="p-4 rounded-xl border border-slate-200 flex items-center gap-3 font-bold"><Database className="w-5 h-5 text-red-600" /> Base RH — Critique</div>
                <div className="p-4 rounded-xl border border-slate-200 flex items-center gap-3 font-bold"><Users className="w-5 h-5 text-amber-600" /> Données Clients / CRM</div>
              </div>
              <div className="space-y-4">
                <div className="p-4 rounded-xl border-2 border-emerald-400 flex items-center gap-3 font-bold"><Server className="w-5 h-5 text-emerald-600" /> Silo S3 Chiffré (AES-256-GCM)</div>
                <div className="p-4 rounded-xl border border-slate-200 flex items-center gap-3 font-bold"><Smartphone className="w-5 h-5 text-red-600" /> Passerelle Mobile Money</div>
              </div>
            </div>
          </main>
        )}

        {activeNav === "vault" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <input ref={fileInputRef} type="file" onChange={handleVaultUpload} className="hidden" />
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div><h1 className="text-2xl font-extrabold">Coffre-Fort Silo S3 (Console Auditeur)</h1><p className="text-sm text-slate-500 mt-1">Archives chiffrées AES-256-GCM &amp; NDA signés</p></div>
              <div className="flex items-center gap-3">
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 bg-[#10B981] text-white px-4 py-2.5 rounded-xl text-sm font-bold">
                  <FileCheck2 className="w-4 h-4" />{vaultBusy ? "Chiffrement..." : "Chiffrer & Déposer"}
                </button>
                <LangThemeControls />
              </div>
            </header>
            <div onClick={() => fileInputRef.current?.click()} className="bg-white dark:bg-[#0F1E38] border-2 border-dashed border-emerald-400 rounded-xl p-7 flex items-center justify-center gap-6 cursor-pointer">
              <CyberTrustLogo size={60} />
              <div>
                <p className="text-base font-bold">Déposer un livrable ou une pièce d&apos;audit chiffrée</p>
                <p className="text-sm text-slate-500 mt-1">Chiffrement local AES-256-GCM avant transfert vers MinIO/S3.</p>
                <span className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-lg border text-xs font-bold"><FolderOpen className="w-3.5 h-3.5" /> Parcourir</span>
              </div>
            </div>
            <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 p-5 shadow-sm overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-slate-500 bg-slate-50/70 text-xs uppercase">
                  <tr><th className="py-3 px-3">Document</th><th className="py-3 px-3">Empreinte SHA-256</th><th className="py-3 px-3">Classification</th><th className="py-3 px-3">Action</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vaultRows.map((r) => (
                    <tr key={r.id}>
                      <td className="py-3.5 px-3 flex items-center gap-3"><FileTypeIcon filename={r.name} /><div><p className="font-bold">{r.name}</p><p className="text-xs text-slate-400">{r.size}</p></div></td>
                      <td className="py-3.5 px-3 font-mono text-xs">{r.hash}</td>
                      <td className="py-3.5 px-3"><span className={`px-2.5 py-1 rounded-full font-semibold text-xs ${r.levelStyle}`}>{r.level}</span></td>
                      <td className="py-3.5 px-3 font-bold text-emerald-700 text-xs">{r.isBackend ? <a href={`${API_URL}/api/v1/vault/download/${r.id}`}>Télécharger (.enc)</a> : "Vérifié"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </main>
        )}

        {activeNav === "reports" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold">Dossiers Clients, Notifications NDA &amp; Validation RSSI</h1>
                <p className="text-sm text-slate-500 mt-1">Onboarding → Offre → NDA S3 → Audit → Approbation Humaine RSSI/COMSI</p>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={downloadPdfReport} className="flex items-center gap-2 bg-[#1D4ED8] text-white px-4 py-2.5 rounded-xl text-sm font-bold"><FileDown className="w-4 h-4" />Exporter PDF</button>
                <LangThemeControls />
              </div>
            </header>
            <EngagementWorkflowModule onDownloadPdf={downloadPdfReport} />
          </main>
        )}

        {activeNav === "settings" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex justify-between items-center">
              <div><h1 className="text-2xl font-extrabold">Gouvernance IAM, Moindre Privilège &amp; Défense en Profondeur</h1><p className="text-sm text-slate-500 mt-1">Isolation des portails • Least Privilege • Need-to-Know • JML</p></div>
              <div className="flex items-center gap-3">
                <button onClick={() => loginWithKeycloakSSO("grc")} className="flex items-center gap-1.5 bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-sm font-bold"><KeyRound className="w-4 h-4" />SSO + MFA Keycloak</button>
                <LangThemeControls />
              </div>
            </header>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-emerald-600 text-base">Séparation Stricte des Portails</p><p className="text-slate-500 mt-2">Portail Client public sur <code>/</code> et Console Auditeur GRC isolée sur <code>/grc</code> sans aucun lien croisé.</p></div>
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-blue-600 text-base">Besoin d&apos;en Connaître (Need-to-Know)</p><p className="text-slate-500 mt-2">Cloisonnement multi-tenant PostgreSQL RLS et silos S3 chiffrés par client.</p></div>
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-purple-600 text-base">Validation Human-in-the-Loop</p><p className="text-slate-500 mt-2">Double contrôle obligatoire Auditeur → RSSI/COMSI avant remise de tout livrable.</p></div>
            </div>
          </main>
        )}
      </div>
    </div>
  );
}
