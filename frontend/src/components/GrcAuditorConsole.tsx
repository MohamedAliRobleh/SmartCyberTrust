"use client";

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Bot, FileCheck2, FolderKanban, Home, KeyRound, LogOut, Menu, Moon, Radar, Share2, ShieldCheck, Sun, Vault, X } from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { AuthPortalScreen } from "./AuthPortals";
import { OidcErrorBanner } from "./OidcErrorBanner";
import { AsmScannerModule, ConvertedGrcRisk } from "./AsmScannerModule";
import { SovereignAiCopilot } from "./SovereignAiCopilot";
import { PassphraseModal } from "./PassphraseModal";
import { ArrivalToast } from "./ArrivalToast";
import { NotificationBell } from "./NotificationBell";
import { Avatar } from "./grc/Avatar";
import { DashboardTab } from "./grc/DashboardTab";
import { EngagementsTab } from "./grc/EngagementsTab";
import { EvidenceTab } from "./grc/EvidenceTab";
import { VaultTab } from "./grc/VaultTab";
import { DataMapTab } from "./grc/DataMapTab";
import { GovernanceTab } from "./grc/GovernanceTab";
import { NavId, Notice } from "./grc/ui";
import { createAuthFetch } from "@/lib/apiClient";
import { encryptAndUploadZeroKnowledge, downloadAndDecryptVaultFile, WrongPassphraseError } from "@/lib/zeroKnowledgeCrypto";
import { keycloakLinks, logoutKeycloakSSO, exchangeOidcCode, refreshAccessToken, switchPortal } from "@/lib/oidcAuth";
import { Engagement, listEngagements } from "@/lib/engagementsApi";
import { StaffNotification, buildStaffNotifications } from "@/lib/staffNotifications";
import { useNotifications } from "@/lib/useNotifications";
import { VaultDocument, listVaultDocuments, reviewEvidence } from "@/lib/vaultApi";

type NavItem = { id: NavId; label: string; icon: React.ElementType; count?: number };
type PassphraseTask = { mode: "encrypt"; file: File } | { mode: "decrypt"; doc: VaultDocument };

/** Lecture d'affichage uniquement : le serveur reverifie le role a chaque requete. */
function readRoles(token: string | null): string[] {
  if (!token) return [];
  const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  return payload.realm_access?.roles ?? [];
}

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
          if (!session.isStaff) return switchPortal("portal");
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

  const [menuOpen, setMenuOpen] = useState(false);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>([]);
  const [asmRisks, setAsmRisks] = useState<ConvertedGrcRisk[]>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState({ engagements: false, vault: false });

  const refreshEngagements = useCallback(async () => {
    try {
      setEngagements(await listEngagements(authFetch));
      setLoaded((l) => (l.engagements ? l : { ...l, engagements: true }));
    } catch (err: any) {
      setDataError(err.message || "Impossible de charger les dossiers clients.");
    }
  }, [authFetch]);

  const refreshVault = useCallback(async () => {
    try {
      setVaultDocs(await listVaultDocuments(authFetch));
      setLoaded((l) => (l.vault ? l : { ...l, vault: true }));
    } catch (err: any) {
      setDataError(err.message || "Impossible de charger le coffre-fort.");
    }
  }, [authFetch]);

  // Recharge a chaque changement d'onglet : le client et le RSSI agissent depuis d'autres navigateurs.
  useEffect(() => {
    if (!authenticated) return;
    refreshEngagements();
    refreshVault();
  }, [authenticated, activeNav, refreshEngagements, refreshVault]);

  const isRssi = useMemo(() => readRoles(accessToken).includes("SUPER_ADMIN"), [accessToken]);
  const refreshAll = useCallback(() => { refreshEngagements(); refreshVault(); }, [refreshEngagements, refreshVault]);
  const notifications = useMemo(() => buildStaffNotifications(engagements, vaultDocs, isRssi, userEmail), [engagements, vaultDocs, isRssi, userEmail]);
  const { isUnread, unread, markRead, arrival, dismissArrival } = useNotifications({
    email: userEmail, messages: notifications, ready: authenticated && loaded.engagements && loaded.vault,
    refresh: refreshAll, pageTitle: "Console GRC CyberTrust",
  });
  const active = engagements.find((e) => e.id === activeId) ?? null;
  const docs = active ? vaultDocs.filter((d) => d.org_id === active.org_id) : vaultDocs;

  const goTo = (id: NavId) => {
    setActiveNav(id);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  };

  const openNotification = (n: StaffNotification) => {
    dismissArrival();
    markRead([n.id]);
    setActiveId(n.engagementId);
    goTo(n.target);
  };

  const handleReviewEvidence = async (docId: string, status: "Validée" | "Rejetée") => {
    try {
      await reviewEvidence(
        authFetch, docId, status,
        status === "Validée" ? "Preuve validée par l'auditeur GRC." : "Preuve rejetée : document non conforme."
      );
      await refreshVault();
    } catch (err: any) {
      setDataError(err.message || "La décision n'a pas pu être enregistrée.");
    }
  };

  // --- Coffre-fort : chiffrement/dechiffrement reels, passphrase jamais stockee ---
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
          passphraseTask.file, passphraseTask.file.name, passphrase, "Strictement Confidentiel", authFetch,
          { orgId: active?.org_id ?? null, engagementId: active?.id ?? null }
        );
        await refreshVault();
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

  // Seul le vrai SSO Keycloak (PKCE) accorde une session ; aucun lien vers le portail client.
  if (!authenticated) {
    return (
      <div className="flex min-h-screen flex-col">
        <OidcErrorBanner externalError={authError} onClear={() => setAuthError(null)} />
        <AuthPortalScreen portalType="grc" hideBackLink />
      </div>
    );
  }

  const myStage = isRssi ? "EN_ATTENTE_VALIDATION_RSSI" : "NDA_SIGNE_EN_COURS_AUDIT";
  const navGroups: { title: string; items: NavItem[] }[] = [
    { title: "Missions", items: [
      { id: "dashboard", label: isRssi ? "Dossiers à valider" : "Tableau de bord", icon: Home },
      { id: "engagements", label: "Dossiers, offres & RSSI", icon: FolderKanban, count: engagements.filter((e) => e.stage === myStage).length },
    ] },
    { title: "Audit", items: [
      { id: "evidence", label: "Preuves & conformité", icon: FileCheck2, count: isRssi ? 0 : vaultDocs.filter((d) => d.validation_status === "Proposée").length },
      ...(isRssi ? [] : [{ id: "asm" as const, label: "Scanner ASM", icon: Radar }]),
      { id: "copilot", label: "Copilote IA", icon: Bot },
    ] },
    { title: "Protection", items: [
      { id: "vault", label: "Coffre-fort", icon: Vault },
      { id: "datamap", label: "Cartographie (démo)", icon: Share2 },
      { id: "governance", label: "Gouvernance & accès", icon: ShieldCheck },
    ] },
  ];
  const usesContext = ["evidence", "asm", "copilot", "vault"].includes(activeNav);

  return (
    <div className="min-h-screen bg-[#F3F5F8] text-slate-900 dark:bg-[#060D1A] dark:text-slate-100 lg:pl-64">
      {menuOpen && <div className="fixed inset-0 z-30 bg-slate-950/60 lg:hidden" onClick={() => setMenuOpen(false)} />}

      <aside className={`fixed inset-y-0 left-0 z-40 w-64 flex-col overflow-y-auto bg-[#0A192F] text-white lg:flex ${menuOpen ? "flex" : "hidden"}`}>
        <div className="flex items-center gap-3 px-5 py-5">
          <CyberTrustLogo size={36} />
          <div>
            <p className="font-bold leading-tight">CyberTrust inc</p>
            <p className="text-[13px] text-slate-300">Console GRC</p>
          </div>
        </div>
        <nav aria-label="Navigation principale" className="flex-1 space-y-6 px-3 py-4">
          {navGroups.map((group) => (
            <div key={group.title}>
              <p className="px-3 pb-1.5 text-[13px] text-slate-400">{group.title}</p>
              <ul className="space-y-0.5">
                {group.items.map(({ id, label, icon: Icon, count }) => {
                  const current = activeNav === id;
                  return (
                    <li key={id}>
                      <button
                        onClick={() => goTo(id)}
                        aria-current={current ? "page" : undefined}
                        className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                          current ? "bg-white/10 text-white" : "text-slate-300 hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        <Icon className={`h-[18px] w-[18px] shrink-0 ${current ? "text-emerald-400" : "text-slate-400"}`} aria-hidden />
                        <span className="flex-1">{label}</span>
                        {!!count && <span className="rounded-full bg-amber-400 px-2 text-[13px] font-bold tabular-nums text-slate-950" aria-label={`${count} à traiter`}>{count}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="border-t border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            <Avatar name={userEmail.split("@")[0]} size={36} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold" title={userEmail}>{userEmail}</p>
              <p className="text-[13px] text-slate-300">{isRssi ? "RSSI" : "Auditeur"}</p>
            </div>
          </div>
          <a href={keycloakLinks().account} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center gap-2 text-sm text-slate-300 hover:text-white">
            <KeyRound className="h-4 w-4" aria-hidden /> Mon compte Keycloak
          </a>
          <button onClick={() => setDarkMode(!darkMode)} className="mt-2.5 flex items-center gap-2 text-sm text-slate-300 hover:text-white">
            {darkMode ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />} {darkMode ? "Thème clair" : "Thème sombre"}
          </button>
          <button onClick={() => logoutKeycloakSSO("grc", idToken)} className="mt-2.5 inline-flex items-center gap-2 text-sm text-slate-300 hover:text-white">
            <LogOut className="h-4 w-4" aria-hidden /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="sticky top-0 z-20 flex min-h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#0A1526] sm:px-8">
        <button onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen} className="rounded-md p-2 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden">
          {menuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        {usesContext && (
          <div className="flex min-w-0 items-center gap-3">
            <label htmlFor="active-engagement" className="muted hidden whitespace-nowrap text-sm sm:block">Dossier actif</label>
            <select id="active-engagement" value={activeId ?? ""} onChange={(e) => setActiveId(e.target.value || null)} className="field min-w-0 max-w-xs py-1.5 font-semibold">
              <option value="">Tous les dossiers</option>
              {engagements.map((e) => <option key={e.id} value={e.id}>{e.company_name}</option>)}
            </select>
          </div>
        )}
        <div className="ml-auto">
          <NotificationBell
            messages={notifications} isUnread={isUnread} onOpen={openNotification}
            onReadAll={() => markRead(unread.map((n) => n.id))}
            footerLabel={isRssi ? "Voir les dossiers à valider" : "Voir le tableau de bord"} onFooter={() => goTo("dashboard")}
          />
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1240px] space-y-6 px-4 py-7 sm:px-8">
        {dataError && <Notice tone="bad" onClose={() => setDataError(null)}>{dataError}</Notice>}

        {activeNav === "dashboard" && (
          <DashboardTab
            authFetch={authFetch} engagements={engagements} docs={vaultDocs} isRssi={isRssi} riskCount={asmRisks.length}
            onCreated={refreshEngagements}
            onOpenEngagement={(id) => { setActiveId(id); goTo("engagements"); }}
            onOpenEvidence={() => { setActiveId(null); goTo("evidence"); }}
          />
        )}
        {activeNav === "engagements" && (
          <EngagementsTab
            authFetch={authFetch} engagements={engagements} selectedId={activeId} isRssi={isRssi}
            onSelect={setActiveId} onChanged={refreshEngagements}
            onNavigate={goTo}
          />
        )}
        {activeNav === "evidence" && <EvidenceTab isRssi={isRssi} authFetch={authFetch} engagement={active} docs={docs} onReview={handleReviewEvidence} />}
        {/* Restent montes : changer d'onglet ne doit pas effacer un scan ou une reponse du copilote. */}
        {!isRssi && <div className={activeNav === "asm" ? "space-y-6" : "hidden"}>
          <AsmScannerModule
            key={active?.id ?? "all"} defaultDomain={active?.domain ?? ""} selectedTenant={active?.company_name ?? ""}
            selectedOrgId={active?.org_id ?? null} authFetch={authFetch}
            onRiskConverted={(r) => setAsmRisks((prev) => [r, ...prev])}
          />
        </div>}
        <div className={activeNav === "copilot" ? "space-y-6" : "hidden"}>
          <SovereignAiCopilot key={active?.id ?? "all"} organizationName={active?.company_name ?? "CyberTrust inc"} tenantId={active?.tenant_code ?? "Interne"} authFetch={authFetch} />
        </div>
        {activeNav === "vault" && (
          <VaultTab
            engagement={active} docs={docs} onUpload={() => fileInputRef.current?.click()}
            onDownload={(doc) => { setPassphraseError(null); setPassphraseTask({ mode: "decrypt", doc }); }}
          />
        )}
        {activeNav === "datamap" && <DataMapTab />}
        {activeNav === "governance" && <GovernanceTab authFetch={authFetch} />}
      </main>

      <input ref={fileInputRef} type="file" onChange={handleVaultFileChosen} className="hidden" />
      {arrival && <ArrivalToast message={arrival} onOpen={() => openNotification(arrival)} onClose={dismissArrival} />}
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
