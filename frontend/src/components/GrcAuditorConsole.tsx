"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Home, FileCheck2, Radar, Share2, Briefcase, FileSpreadsheet, Settings,
  Sun, Moon, FileDown, Globe, Database, Users, Server, Smartphone,
  FolderOpen, LogOut, AlertTriangle,
} from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { FileTypeIcon } from "./FileTypeIcon";
import { AuthPortalScreen } from "./AuthPortals";
import { OidcErrorBanner } from "./OidcErrorBanner";
import { AsmScannerModule, ConvertedGrcRisk } from "./AsmScannerModule";
import { EngagementWorkflowModule } from "./EngagementWorkflowModule";
import { SovereignAiCopilot } from "./SovereignAiCopilot";
import { PassphraseModal } from "./PassphraseModal";
import { createAuthFetch, readApiError } from "@/lib/apiClient";
import { encryptAndUploadZeroKnowledge, downloadAndDecryptVaultFile, WrongPassphraseError } from "@/lib/zeroKnowledgeCrypto";
import { logoutKeycloakSSO, exchangeOidcCode, refreshAccessToken } from "@/lib/oidcAuth";
import { computeMeshMetrics } from "@/lib/grcMeshStore";
import { Organization, Engagement, listOrganizations, listEngagements } from "@/lib/engagementsApi";
import { VaultDocument, listVaultDocuments, reviewEvidence } from "@/lib/vaultApi";

type NavId = "dashboard" | "audits" | "asm" | "datamap" | "vault" | "reports" | "settings";

export function GrcAuditorConsole() {
  const [authenticated, setAuthenticated] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | undefined>(undefined);
  const accessTokenRef = useRef<string | null>(null);
  useEffect(() => { accessTokenRef.current = accessToken; }, [accessToken]);
  const refreshSession = useCallback(async () => {
    const result = await refreshAccessToken("grc");
    if (!result) {
      setAuthenticated(false);
      setAccessToken(null);
      return null;
    }
    accessTokenRef.current = result.accessToken;
    setAccessToken(result.accessToken);
    if (result.idToken) setIdToken(result.idToken);
    return result.accessToken;
  }, []);
  const authFetch = useMemo(
    () => createAuthFetch({ getAccessToken: () => accessTokenRef.current, refresh: refreshSession }),
    [refreshSession]
  );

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

  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);

  const [asmRisks, setAsmRisks] = useState<ConvertedGrcRisk[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);

  const refreshOrganizations = useCallback(async () => {
    try {
      const orgs = await listOrganizations(authFetch);
      setOrganizations(orgs);
    } catch (err: any) {
      setDataError(err.message || "Impossible de charger les organisations.");
    }
  }, [authFetch]);

  const refreshEngagements = useCallback(async () => {
    try {
      setEngagements(await listEngagements(authFetch));
    } catch (err: any) {
      setDataError(err.message || "Impossible de charger les dossiers clients.");
    }
  }, [authFetch]);

  const refreshVault = useCallback(async () => {
    try {
      setVaultDocs(await listVaultDocuments(authFetch));
    } catch (err: any) {
      setDataError(err.message || "Impossible de charger le coffre-fort.");
    }
  }, [authFetch]);

  useEffect(() => {
    if (!authenticated || !accessToken) return;
    refreshOrganizations();
    refreshEngagements();
    refreshVault();
  }, [authenticated, accessToken, refreshOrganizations, refreshEngagements, refreshVault]);

  const metrics = useMemo(() => computeMeshMetrics(vaultDocs), [vaultDocs]);
  const hasRealData = vaultDocs.length > 0;

  const handleReviewEvidence = async (docId: string, newStatus: "Validée" | "Rejetée") => {
    try {
      await reviewEvidence(
        authFetch,
        docId,
        newStatus,
        newStatus === "Validée"
          ? "Preuve validée par l'auditeur GRC (SHA-256 vérifié)."
          : "Preuve rejetée : document non conforme."
      );
      await refreshVault();
    } catch (err: any) {
      setDataError(err.message || "Échec de la revue de la preuve.");
    }
  };

  const [controls] = useState({
    mfa_enabled: true,
    encryption_at_rest: true,
    incident_response_plan: false,
    regular_backups: true,
    staff_phishing_training: true,
    access_review_quarterly: false,
  });

  const selectedOrg = organizations.find((o) => o.id === selectedOrgId) || null;

  const downloadPdfReport = async () => {
    setPdfLoading(true);
    try {
      const res = await authFetch("/api/v1/grc/report/pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organization_name: selectedOrg?.name || "Organisation non sélectionnée",
          sector: selectedOrg?.sector || "Non renseigné",
          ...controls,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res, "Échec de la génération du rapport PDF."));
      const blob = await res.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "Rapport_Audit_CyberTrust_inc.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      setDataError(err.message || "Échec du téléchargement du rapport PDF.");
    } finally {
      setPdfLoading(false);
    }
  };

  // --- Coffre-fort : chiffrement/dechiffrement reels, passphrase jamais stockee ---
  type PassphraseTask =
    | { mode: "encrypt"; file: File }
    | { mode: "decrypt"; doc: VaultDocument };
  const [passphraseTask, setPassphraseTask] = useState<PassphraseTask | null>(null);
  const [passphraseBusy, setPassphraseBusy] = useState(false);
  const [passphraseError, setPassphraseError] = useState<string | null>(null);

  const handleVaultFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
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
          "Strictement Confidentiel",
          authFetch,
          { orgId: selectedOrgId }
        );
        await refreshVault();
      } else {
        await downloadAndDecryptVaultFile(passphraseTask.doc, passphrase, authFetch);
      }
      setPassphraseTask(null);
    } catch (err: any) {
      setPassphraseError(
        err instanceof WrongPassphraseError
          ? err.message
          : err.message || "Échec de l'opération cryptographique."
      );
    } finally {
      setPassphraseBusy(false);
    }
  };

  // Écran d'authentification privé de l'Outil GRC (aucun lien vers le portail client).
  // Le formulaire mot de passe factice a ete retire (constat #6) : seul le vrai SSO
  // Keycloak (PKCE) accorde desormais une session.
  if (!authenticated) {
    return (
      <div className="min-h-screen flex flex-col bg-[#060D1A]">
        <OidcErrorBanner externalError={authError} onClear={() => setAuthError(null)} />
        <AuthPortalScreen portalType="grc" hideBackLink />
      </div>
    );
  }

  const sidebarMenu: { id: NavId; label: string; icon: React.ReactNode }[] = [
    { id: "dashboard", label: "Tableau de bord", icon: <Home className="w-4 h-4" /> },
    { id: "audits", label: "Audits & Maillage GRC", icon: <FileCheck2 className="w-4 h-4" /> },
    { id: "asm", label: "Scanner ASM", icon: <Radar className="w-4 h-4" /> },
    { id: "datamap", label: "Cartographie Données (Démo)", icon: <Share2 className="w-4 h-4" /> },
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

  const OrgSelector = () => (
    <select
      value={selectedOrgId || ""}
      onChange={(e) => setSelectedOrgId(e.target.value || null)}
      className="bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs font-bold"
    >
      <option value="">Aucun dossier — interne CyberTrust</option>
      {organizations.map((o) => (
        <option key={o.id} value={o.id}>{o.tenant_code} — {o.name}</option>
      ))}
    </select>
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
            <p className="text-[11px] text-emerald-400 mt-0.5">Jeton OIDC PKCE Vérifié</p>
          </div>
          <button
            onClick={() => logoutKeycloakSSO("grc", idToken)}
            className="w-full py-2 rounded-lg text-xs font-bold bg-slate-800 hover:bg-red-900/60 text-slate-200 flex items-center justify-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" /> Déconnexion Sécurisée
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        {dataError && (
          <div className="m-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold flex items-center justify-between gap-3">
            <span>{dataError}</span>
            <button onClick={() => setDataError(null)} className="font-bold">Fermer</button>
          </div>
        )}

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

            {!hasRealData && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
                Aucune preuve validée pour l&apos;instant : les scores ci-dessous sont à 0 tant qu&apos;aucun document du coffre-fort n&apos;a été déposé et validé.
              </div>
            )}

            <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Score de Maturité Cyber</p>
                <p className="text-3xl font-extrabold mt-2">{metrics.maturityScore} <span className="text-base text-slate-400">/ 100</span></p>
                <span className="inline-block mt-2.5 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700">
                  {metrics.maturityScore >= 66 ? "Satisfaisante" : metrics.maturityScore >= 33 ? "Partielle" : "Insuffisante"}
                </span>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Conformité ISO 27001</p>
                <p className="text-3xl font-extrabold mt-2">{metrics.isoPct}%</p>
                <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3"><div className="bg-[#0F294A] h-full rounded-full" style={{ width: `${metrics.isoPct}%` }} /></div>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Conformité NIST CSF 2.0</p>
                <p className="text-3xl font-extrabold mt-2">{metrics.nistPct}%</p>
                <div className="w-full bg-slate-100 h-2.5 rounded-full mt-3"><div className="bg-teal-600 h-full rounded-full" style={{ width: `${metrics.nistPct}%` }} /></div>
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-sm">
                <p className="text-sm font-semibold text-slate-500">Risques ASM Ouverts (convertis)</p>
                <p className="text-3xl font-extrabold mt-2">{asmRisks.length}</p>
                <span className="inline-block mt-2.5 px-2.5 py-1 rounded-md text-xs font-bold bg-amber-50 text-amber-700">
                  {asmRisks.length === 0 ? "Aucun scan converti" : `${asmRisks.length} constat(s) ASM converti(s) en risque GRC`}
                </span>
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
                <h3 className="text-base font-bold">Progression par Référentiel (sur preuves validées)</h3>
                {[
                  { label: "ISO/IEC 27001:2022", pct: metrics.isoPct, color: "bg-emerald-500" },
                  { label: "NIST CSF 2.0", pct: metrics.nistPct, color: "bg-[#0F294A]" },
                  { label: "Directive ANC", pct: metrics.ancPct, color: "bg-teal-600" },
                ].map((b) => (
                  <div key={b.label}>
                    <div className="flex justify-between text-sm font-bold mb-1.5"><span>{b.label}</span><span>{b.pct}%</span></div>
                    <div className="w-full h-3 bg-slate-100 rounded-full"><div className={`${b.color} h-full rounded-full`} style={{ width: `${b.pct}%` }} /></div>
                  </div>
                ))}
              </div>
              <div className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-2 text-sm">
                <h3 className="text-base font-bold">Couverture des Exigences (« Répondre une fois »)</h3>
                <p className="text-slate-500">
                  {metrics.validatedRequirementsCount} exigence(s) couverte(s) par une preuve validée sur {metrics.totalDocumentsCount} document(s) déposé(s) au total.
                </p>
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

            <section className="bg-white dark:bg-[#0F1E38] rounded-xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <h2 className="text-base font-extrabold">Revue des Preuves (Silo S3)</h2>
                <span className="px-3.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-800">
                  {metrics.totalRequirementsCovered} exigences couvertes par {metrics.totalDocumentsCount} documents
                </span>
              </div>
              {vaultDocs.length === 0 ? (
                <p className="text-xs text-slate-500">Aucune preuve déposée pour l&apos;instant.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-slate-500 bg-slate-50/70 text-xs uppercase">
                      <tr><th className="py-3 px-3">Preuve (.enc)</th><th className="py-3 px-3">Exigences Liées</th><th className="py-3 px-3">Statut</th><th className="py-3 px-3 text-right">Décision Auditeur</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {vaultDocs.map((doc) => (
                        <tr key={doc.id}>
                          <td className="py-3.5 px-3"><p className="font-bold">{doc.name}</p><p className="text-xs font-mono text-slate-400">sha256: {doc.sha256_hash.slice(0, 12)}...{doc.sha256_hash.slice(-6)}</p></td>
                          <td className="py-3.5 px-3"><div className="flex flex-wrap gap-1.5">{doc.requirement_codes.map((c) => <span key={c} className="px-2.5 py-0.5 rounded bg-blue-50 text-blue-800 font-bold text-xs">{c}</span>)}</div></td>
                          <td className="py-3.5 px-3"><span className={`px-2.5 py-1 rounded-full text-xs font-bold ${doc.validation_status === "Validée" ? "bg-emerald-50 text-emerald-700" : doc.validation_status === "Rejetée" ? "bg-red-50 text-red-600" : "bg-amber-50 text-amber-800"}`}>{doc.validation_status}</span></td>
                          <td className="py-3.5 px-3 text-right space-x-2">
                            <button onClick={() => handleReviewEvidence(doc.id, "Validée")} className="px-3.5 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs">Valider</button>
                            <button onClick={() => handleReviewEvidence(doc.id, "Rejetée")} className="px-3.5 py-1.5 rounded-lg border border-red-200 text-red-600 font-bold text-xs">Rejeter</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <SovereignAiCopilot organizationName={selectedOrg?.name || "CyberTrust inc"} tenantId={selectedOrg?.tenant_code || "Interne"} authFetch={authFetch} />
          </main>
        )}

        {activeNav === "asm" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <div className="flex justify-between items-center flex-wrap gap-3">
              <OrgSelector />
              <LangThemeControls />
            </div>
            <AsmScannerModule
              selectedTenant={selectedOrg?.name || ""}
              selectedOrgId={selectedOrgId}
              authFetch={authFetch}
              onRiskConverted={(r) => setAsmRisks((prev) => [r, ...prev])}
            />
          </main>
        )}

        {activeNav === "datamap" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex justify-between items-center">
              <div><h1 className="text-2xl font-extrabold">Cartographie des Flux de Données Sensibles</h1><p className="text-sm text-slate-500 mt-1">Isolation des silos et flux Zero Trust</p></div>
              <LangThemeControls />
            </header>
            <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-700 p-4 text-sm text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <p><strong>Démonstration :</strong> cette vue illustre le principe (silos, flux Zero Trust) avec un schéma fixe, pas encore un inventaire réel des flux de données de l&apos;organisation sélectionnée. Feuille de route : registre des traitements connecté aux organisations/engagements réels.</p>
            </div>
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
            <input ref={fileInputRef} type="file" onChange={handleVaultFileChosen} className="hidden" />
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div><h1 className="text-2xl font-extrabold">Coffre-Fort Silo S3 (Console Auditeur)</h1><p className="text-sm text-slate-500 mt-1">Archives chiffrées AES-256-GCM, phrase secrète saisie à chaque opération</p></div>
              <div className="flex items-center gap-3">
                <OrgSelector />
                <button onClick={() => fileInputRef.current?.click()} className="flex items-center gap-2 bg-[#10B981] text-white px-4 py-2.5 rounded-xl text-sm font-bold">
                  <FileCheck2 className="w-4 h-4" />Chiffrer & Déposer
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
              {vaultDocs.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-6">Coffre-fort vide pour l&apos;instant.</p>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-slate-500 bg-slate-50/70 text-xs uppercase">
                    <tr><th className="py-3 px-3">Document</th><th className="py-3 px-3">Empreinte SHA-256</th><th className="py-3 px-3">Classification</th><th className="py-3 px-3">Action</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {vaultDocs.map((r) => (
                      <tr key={r.id}>
                        <td className="py-3.5 px-3 flex items-center gap-3"><FileTypeIcon filename={r.name} /><div><p className="font-bold">{r.name}</p><p className="text-xs text-slate-400">{(r.size_bytes / 1024).toFixed(0)} Ko</p></div></td>
                        <td className="py-3.5 px-3 font-mono text-xs">sha256: {r.sha256_hash.slice(0, 10)}...{r.sha256_hash.slice(-6)}</td>
                        <td className="py-3.5 px-3"><span className="px-2.5 py-1 rounded-full font-semibold text-xs bg-red-50 text-red-600">{r.classification}</span></td>
                        <td className="py-3.5 px-3 font-bold text-emerald-700 text-xs">
                          <button onClick={() => { setPassphraseError(null); setPassphraseTask({ mode: "decrypt", doc: r }); }}>
                            Déchiffrer & Télécharger
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </main>
        )}

        {activeNav === "reports" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-extrabold">Dossiers Clients, NDA &amp; Validation RSSI</h1>
                <p className="text-sm text-slate-500 mt-1">Onboarding → Offre → NDA S3 → Audit → Approbation Humaine RSSI/COMSI (PostgreSQL, partagé entre portails)</p>
              </div>
              <LangThemeControls />
            </header>
            <EngagementWorkflowModule authFetch={authFetch} engagements={engagements} onEngagementsChanged={refreshEngagements} />
          </main>
        )}

        {activeNav === "settings" && (
          <main className="p-7 space-y-6 max-w-[1440px] w-full mx-auto">
            <header className="flex justify-between items-center">
              <div><h1 className="text-2xl font-extrabold">Gouvernance IAM, Moindre Privilège &amp; Défense en Profondeur</h1><p className="text-sm text-slate-500 mt-1">Isolation des portails • Least Privilege • Need-to-Know • JML</p></div>
              <LangThemeControls />
            </header>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-sm">
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-emerald-600 text-base">Séparation Stricte des Portails</p><p className="text-slate-500 mt-2">Portail Client public sur <code>/</code> et Console Auditeur GRC isolée sur <code>/grc</code> sans aucun lien croisé.</p></div>
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-blue-600 text-base">Besoin d&apos;en Connaître (Need-to-Know)</p><p className="text-slate-500 mt-2">Tenant résolu côté serveur à partir du jeton vérifié (jamais d&apos;un champ envoyé par le client) — voir <code>resolve_tenant_org_id</code>.</p></div>
              <div className="bg-white dark:bg-[#0F1E38] p-6 rounded-xl border border-slate-200"><p className="font-extrabold text-purple-600 text-base">Validation Human-in-the-Loop</p><p className="text-slate-500 mt-2">Double contrôle obligatoire Auditeur → RSSI/COMSI avant remise de tout livrable.</p></div>
            </div>
          </main>
        )}
      </div>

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
    </div>
  );
}
