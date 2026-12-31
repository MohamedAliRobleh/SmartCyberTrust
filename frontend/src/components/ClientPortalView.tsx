"use client";

import React, { useState, useEffect, useCallback, useMemo } from "react";
import { Check, Download, FileSignature, KeyRound, Loader2, LogOut, Plus, Upload } from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { FileTypeIcon } from "./FileTypeIcon";
import { PassphraseModal } from "./PassphraseModal";
import { Avatar } from "./grc/Avatar";
import { EmptyState, Notice, PanelHeader, Tag, Tone, formatDate, saveBlob } from "./grc/ui";
import { ArrivalToast } from "./ArrivalToast";
import { NotificationBell } from "./NotificationBell";
import { Inbox } from "./client/Inbox";
import { SignNdaDrawer } from "./client/SignNdaDrawer";
import { FRAMEWORKS, UploadDrawer } from "./client/UploadDrawer";
import { InboxMessage, buildMessages } from "@/lib/clientInbox";
import { useNotifications } from "@/lib/useNotifications";
import { AuthFetch } from "@/lib/apiClient";
import { downloadAndDecryptVaultFile } from "@/lib/zeroKnowledgeCrypto";
import { GRC_REQUIREMENTS } from "@/lib/grcMeshStore";
import { Engagement, EngagementStage, listEngagements, downloadEngagementPdf } from "@/lib/engagementsApi";
import { keycloakLinks } from "@/lib/oidcAuth";
import { ValidationStatus, VaultDocument, listVaultDocuments } from "@/lib/vaultApi";

type TabId = "inbox" | "dossier" | "documents" | "reports";

const STEPS = ["Offre", "Confidentialité", "Audit", "Avis du RSSI", "Rapport"];
/** Etape en cours vue du client ; 5 = tout est termine. */
const CURRENT_STEP: Record<EngagementStage, number> = {
  OFFRE_ENVOYEE: 1, NDA_SIGNE_EN_COURS_AUDIT: 2, EN_ATTENTE_VALIDATION_RSSI: 3, LIVRE_AU_CLIENT: 5,
};
const HEADLINE: Record<EngagementStage, [string, string]> = {
  OFFRE_ENVOYEE: ["Votre offre est prête à signer", "Lisez l'offre, puis signez l'accord de confidentialité pour lancer l'audit."],
  NDA_SIGNE_EN_COURS_AUDIT: ["Votre audit est en cours", "Déposez les documents qui prouvent vos pratiques. L'auditeur valide ou refuse chacun d'eux."],
  EN_ATTENTE_VALIDATION_RSSI: ["Votre audit attend l'avis du RSSI", "L'auditeur a remis sa synthèse. Vous n'avez rien à faire pour le moment."],
  LIVRE_AU_CLIENT: ["Votre rapport d'audit est disponible", "Le RSSI a rendu son avis. Vous pouvez télécharger le rapport."],
};
const statusTone = (s: ValidationStatus): Tone => (s === "Validée" ? "good" : s === "Rejetée" ? "bad" : "wait");
const statusLabel: Record<ValidationStatus, string> = { "Validée": "Validé", "Rejetée": "Refusé", "Proposée": "En attente" };

/** Le stockage ajoute .enc au nom d'origine ; inutile pour le client. */
const displayName = (d: VaultDocument) => d.name.replace(/\.enc$/, "");

/** Fil du dossier : meme motif que la chaine de validation de la console GRC. */
function Progress({ current }: { current: number }) {
  return (
    <div>
      <ol aria-label="Avancement du dossier" className="grid grid-cols-5">
        {STEPS.map((label, i) => {
          const done = i < current;
          const active = i === current;
          return (
            <li key={label} className="relative" aria-current={active ? "step" : undefined}>
              {i < STEPS.length - 1 && <span aria-hidden className={`absolute left-5 right-0 top-[18px] h-0.5 ${done ? "bg-emerald-500" : "bg-slate-600"}`} />}
              <span className={`relative flex h-[38px] w-[38px] items-center justify-center rounded-full ${
                done ? "bg-emerald-500 text-slate-950" : active ? "border-2 border-amber-400 bg-[#0A192F] ring-4 ring-amber-400/20" : "border-2 border-slate-600 bg-[#0A192F]"
              }`}>
                {done ? <Check className="h-5 w-5" strokeWidth={3} aria-hidden /> : active ? <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> : null}
              </span>
              <span className={`mt-2.5 hidden text-sm sm:block ${done || active ? "font-semibold text-white" : "text-slate-400"}`}>
                {label}<span className="sr-only">{done ? " (terminé)" : active ? " (en cours)" : " (à venir)"}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm text-slate-300 sm:hidden">{current >= STEPS.length ? "Toutes les étapes sont terminées" : `Étape ${current + 1} sur ${STEPS.length} : ${STEPS[current]}`}</p>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 px-5 py-3.5 text-sm sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-6">
      <dt className="muted">{label}</dt>
      <dd className="min-w-0 break-words font-semibold">{children}</dd>
    </div>
  );
}

export function ClientPortalView({ clientEmail, authFetch, onLogout }: {
  clientEmail: string;
  authFetch: AuthFetch;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<TabId>("inbox");
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [docs, setDocs] = useState<VaultDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [uploadCodes, setUploadCodes] = useState<string[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [pdfBusyId, setPdfBusyId] = useState<string | null>(null);
  const [decryptDoc, setDecryptDoc] = useState<VaultDocument | null>(null);
  const [decryptBusy, setDecryptBusy] = useState(false);
  const [decryptError, setDecryptError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [eng, files] = await Promise.all([listEngagements(authFetch), listVaultDocuments(authFetch)]);
      setEngagements(eng);
      setDocs(files);
      setReady(true);
    } catch (err: any) {
      setError(err.message || "Votre dossier n'a pas pu être chargé. Rechargez la page.");
    } finally {
      setLoading(false);
    }
  }, [authFetch]);

  // Recharge a chaque changement d'onglet : l'auditeur et le RSSI agissent depuis d'autres navigateurs.
  useEffect(() => { refresh(); }, [refresh, tab]);

  const messages = useMemo(() => buildMessages(engagements, docs), [engagements, docs]);
  const { isUnread, unread, markRead, arrival, dismissArrival } = useNotifications({
    email: clientEmail, messages, ready, refresh, pageTitle: "Espace client CyberTrust",
  });
  const unreadOffer = unread.some((m) => m.kind === "offer");

  const openMessage = (m: InboxMessage | null) => {
    setOpenId(m?.id ?? null);
    if (!m) return;
    dismissArrival();
    setTab("inbox");
    if (m.engagement) setSelectedId(m.engagement.id);
    markRead([m.id]);
  };

  const eng = engagements.find((e) => e.id === selectedId) ?? engagements[0] ?? null;
  const files = docs.filter((d) => !d.is_nda);
  const ndaDoc = eng ? docs.find((d) => d.is_nda && d.engagement_id === eng.id) : undefined;
  const delivered = engagements.filter((e) => e.stage === "LIVRE_AU_CLIENT");

  const downloadReport = async (e: Engagement) => {
    setPdfBusyId(e.id);
    setError(null);
    try {
      saveBlob(await downloadEngagementPdf(authFetch, e.id), `Rapport_Audit_CyberTrust_${e.company_name.replace(/\s+/g, "_")}.pdf`);
    } catch (err: any) {
      setError(err.message || "Le rapport n'a pas pu être téléchargé. Réessayez.");
    } finally {
      setPdfBusyId(null);
    }
  };

  const decrypt = async (passphrase: string) => {
    if (!decryptDoc) return;
    setDecryptBusy(true);
    setDecryptError(null);
    try {
      await downloadAndDecryptVaultFile(decryptDoc, passphrase, authFetch);
      setDecryptDoc(null);
    } catch (err: any) {
      setDecryptError(err.message || "Le fichier n'a pas pu être déchiffré.");
    } finally {
      setDecryptBusy(false);
    }
  };
  const openDecrypt = (doc: VaultDocument) => { setDecryptError(null); setDecryptDoc(doc); };

  const reportButton = (e: Engagement, className: string) => (
    <button onClick={() => downloadReport(e)} disabled={pdfBusyId === e.id} className={className}>
      {pdfBusyId === e.id ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> : <Download className="h-5 w-5" aria-hidden />}Télécharger le rapport
    </button>
  );
  const heroButton = "inline-flex items-center gap-2.5 rounded-full bg-white px-6 py-3 text-[15px] font-bold text-[#0A192F] transition-colors hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white disabled:opacity-60";
  const coverage = (code: string): [string, Tone] => {
    const linked = files.filter((d) => d.requirement_codes.includes(code));
    if (linked.some((d) => d.validation_status === "Validée")) return ["Couverte", "good"];
    if (linked.some((d) => d.validation_status === "Proposée")) return ["En attente", "wait"];
    return ["À fournir", "neutral"];
  };

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: "inbox", label: "Boîte de réception" },
    { id: "dossier", label: "Mon dossier" },
    { id: "documents", label: "Mes documents", count: files.length },
    { id: "reports", label: "Mes rapports", count: delivered.length },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F5F8] text-slate-900">
      <div className="bg-[#0A192F] text-white">
        <header className="relative mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-5 sm:px-8">
          <div className="flex items-center gap-3">
            <CyberTrustLogo size={36} />
            <div>
              <p className="font-bold leading-tight">CyberTrust inc</p>
              <p className="text-[13px] text-slate-300">Espace client</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-300">
            <span className="hidden max-w-[240px] truncate md:block" title={clientEmail}>{clientEmail}</span>
            <NotificationBell
              messages={messages} isUnread={isUnread} onOpen={openMessage}
              onReadAll={() => markRead(unread.map((m) => m.id))} onDark
              footerLabel="Ouvrir la boîte de réception" onFooter={() => { setOpenId(null); setTab("inbox"); }}
            />
            <a href={keycloakLinks().account} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:text-white"><KeyRound className="h-4 w-4" aria-hidden />Mon compte</a>
            <button onClick={onLogout} className="inline-flex items-center gap-2 hover:text-white"><LogOut className="h-4 w-4" aria-hidden />Se déconnecter</button>
          </div>
        </header>

        <div className="mx-auto max-w-[1120px] px-4 pt-6 sm:px-8 sm:pt-10">
          {tab === "inbox" ? (
            <div className="flex items-center gap-5">
              <Avatar name={eng?.company_name ?? clientEmail.split("@")[0]} size={60} />
              <div className="min-w-0">
                <h1 className="text-balance text-3xl font-bold leading-[1.15] tracking-tight sm:text-[38px]" aria-live="polite">
                  {loading ? "Boîte de réception" : unread.length === 0 ? "Vous êtes à jour"
                    : unread.length === 1 ? (unreadOffer ? "Vous avez une nouvelle offre" : "Vous avez un nouveau message")
                    : `Vous avez ${unread.length} nouveaux messages`}
                </h1>
                <p className="mt-1.5 truncate text-base text-slate-300">{eng?.company_name ?? clientEmail}</p>
              </div>
            </div>
          ) : eng ? (
            <>
              <div className="flex items-center gap-3">
                <Avatar name={eng.company_name} size={44} />
                {engagements.length > 1 ? (
                  <select aria-label="Choisir un dossier" value={eng.id} onChange={(e) => setSelectedId(e.target.value)} className="min-w-0 max-w-full rounded-md border border-slate-600 bg-[#0A192F] px-3 py-2 text-[15px] font-semibold text-white">
                    {engagements.map((e) => <option key={e.id} value={e.id}>{e.company_name}, {e.offer_title}</option>)}
                  </select>
                ) : <p className="text-lg font-semibold">{eng.company_name}</p>}
              </div>
              <div className="mt-5 flex flex-wrap items-end justify-between gap-6">
                <div className="max-w-2xl">
                  <h1 className="text-balance text-3xl font-bold leading-[1.15] tracking-tight sm:text-[42px]">{HEADLINE[eng.stage][0]}</h1>
                  <p className="mt-3 max-w-xl text-base text-slate-300">{HEADLINE[eng.stage][1]}</p>
                </div>
                {eng.stage === "OFFRE_ENVOYEE" && <button onClick={() => setSigning(true)} className={heroButton}><FileSignature className="h-5 w-5" aria-hidden />Lire et signer</button>}
                {eng.stage === "NDA_SIGNE_EN_COURS_AUDIT" && <button onClick={() => setUploadCodes([])} className={heroButton}><Upload className="h-5 w-5" aria-hidden />Déposer un document</button>}
                {eng.stage === "LIVRE_AU_CLIENT" && reportButton(eng, heroButton)}
              </div>
              <div className="mt-10"><Progress current={CURRENT_STEP[eng.stage]} /></div>
            </>
          ) : (
            <>
              <h1 className="text-3xl font-bold tracking-tight sm:text-[42px]">{loading ? "Chargement de votre dossier" : "Bienvenue dans votre espace"}</h1>
              {!loading && <p className="mt-3 max-w-xl text-base text-slate-300">Aucune offre n&apos;est encore liée à {clientEmail}. Elle apparaîtra ici dès que votre auditeur l&apos;aura créée avec cette adresse.</p>}
            </>
          )}
          <nav aria-label="Navigation principale" className="mt-10 flex gap-5 overflow-x-auto [scrollbar-width:none] sm:gap-9">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
                className={`whitespace-nowrap border-b-[3px] pb-3.5 pt-1 text-[15px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-400 ${
                  tab === t.id ? "border-emerald-400 text-white" : "border-transparent text-slate-300 hover:text-white"
                }`}>
                {t.label}
                {t.id === "inbox" && unread.length > 0 && <span className="ml-2 rounded-full bg-amber-400 px-2 py-0.5 text-[13px] font-bold tabular-nums text-slate-950">{unread.length}</span>}
                {!!t.count && <span className="ml-2 tabular-nums text-slate-400">{t.count}</span>}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <main className="mx-auto w-full max-w-[1120px] flex-1 space-y-6 px-4 py-8 sm:px-8">
        {error && <Notice tone="bad" onClose={() => setError(null)}>{error}</Notice>}
        {success && <Notice tone="good" onClose={() => setSuccess(null)}>{success}</Notice>}

        {tab === "inbox" && (
          <Inbox
            messages={messages} isUnread={isUnread} selected={messages.find((m) => m.id === openId) ?? null} loading={loading}
            clientEmail={clientEmail} pdfBusy={!!pdfBusyId} onSelect={openMessage}
            onSign={() => setSigning(true)} onUpload={setUploadCodes}
            onDownloadReport={(m) => m.engagement && downloadReport(m.engagement)}
            onOpenDossier={() => setTab("dossier")}
          />
        )}

        {tab === "dossier" && (eng ? (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="space-y-6">
              <section className="panel">
                <PanelHeader title="Votre offre" />
                <dl className="divide-y divide-slate-100">
                  <Fact label="Mission">{eng.offer_title}</Fact>
                  <Fact label="Prix ou modalités">{eng.offer_price}</Fact>
                  <Fact label="Domaine audité">{eng.domain}</Fact>
                  <Fact label="Référentiels">{eng.frameworks.join(", ")}</Fact>
                  <Fact label="Référence">{eng.tenant_code}</Fact>
                </dl>
              </section>
              <section className="panel">
                <PanelHeader title="Accord de confidentialité"
                  aside={eng.nda_signed_at ? <Tag tone="good">Signé</Tag> : <Tag tone="wait">À signer</Tag>} />
                {eng.nda_signed_at ? (
                  <>
                    <dl className="divide-y divide-slate-100">
                      <Fact label="Signataire">{eng.nda_signed_by}, {eng.nda_signed_role}</Fact>
                      <Fact label="Date">{formatDate(eng.nda_signed_at)}</Fact>
                      <Fact label="Empreinte SHA-256"><code className="break-all font-normal">{eng.nda_sha256}</code></Fact>
                    </dl>
                    {ndaDoc && <div className="border-t border-slate-100 px-5 py-4"><button onClick={() => openDecrypt(ndaDoc)} className="btn btn-secondary"><Download className="h-4 w-4" aria-hidden />Télécharger ma copie</button></div>}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-4 p-5">
                    <p className="muted max-w-md text-sm">La signature prend quelques minutes. Il vous faut le nom du signataire et une phrase secrète de votre choix.</p>
                    <button onClick={() => setSigning(true)} className="btn btn-primary">Lire et signer</button>
                  </div>
                )}
              </section>
            </div>
            <aside className="space-y-6">
              <section className="panel p-5">
                <h2 className="text-base font-bold">Vos documents</h2>
                {files.length === 0 ? <p className="muted mt-2 text-sm">Aucun document déposé pour le moment.</p> : (
                  <dl className="mt-3 space-y-2.5 text-sm">
                    {(["Validée", "Proposée", "Rejetée"] as ValidationStatus[]).map((s) => (
                      <div key={s} className="flex items-center justify-between"><dt><Tag tone={statusTone(s)}>{statusLabel[s]}</Tag></dt><dd className="font-bold tabular-nums">{files.filter((f) => f.validation_status === s).length}</dd></div>
                    ))}
                  </dl>
                )}
                <button onClick={() => setTab("documents")} className="btn btn-secondary mt-4 w-full">Voir mes documents</button>
              </section>
              <section className="px-1 text-sm">
                <h2 className="font-bold">Vous gardez la clé</h2>
                <p className="muted mt-1">Vos fichiers sont chiffrés dans ce navigateur avant l&apos;envoi. CyberTrust inc ne reçoit jamais votre phrase secrète et ne peut pas la retrouver.</p>
              </section>
            </aside>
          </div>
        ) : !loading && (
          <section className="panel"><EmptyState title="Aucun dossier ouvert">Si vous attendez une offre, vérifiez avec votre auditeur qu&apos;il a bien utilisé l&apos;adresse {clientEmail}.</EmptyState></section>
        ))}

        {tab === "documents" && (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
            <section className="panel overflow-hidden">
              <PanelHeader title="Mes documents" description="Chiffrés avant l'envoi, puis validés ou refusés par votre auditeur."
                aside={files.length > 0 && <button className="btn btn-primary" onClick={() => setUploadCodes([])}><Upload className="h-4 w-4" aria-hidden />Déposer un document</button>} />
              {files.length === 0 ? (
                <EmptyState title="Votre coffre-fort est vide" action={<button className="btn btn-primary" onClick={() => setUploadCodes([])}><Upload className="h-4 w-4" aria-hidden />Déposer un document</button>}>
                  Commencez par une politique de sécurité, une preuve de sauvegarde ou une procédure d&apos;accès.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {files.map((f) => (
                    <li key={f.id} className="px-5 py-4">
                      <div className="flex flex-wrap items-start gap-x-4 gap-y-3">
                        <FileTypeIcon filename={f.name} />
                        <div className="min-w-0 flex-1 basis-48">
                          <p className="break-words font-bold">{displayName(f)}</p>
                          <p className="muted text-[13px]">Déposé le {formatDate(f.created_at)}, {Math.max(1, Math.round(f.size_bytes / 1024))} Ko</p>
                          <div className="mt-2 flex flex-wrap gap-1.5">{f.requirement_codes.map((c) => <Tag key={c}>{c}</Tag>)}</div>
                        </div>
                        <Tag tone={statusTone(f.validation_status)}>{statusLabel[f.validation_status]}</Tag>
                        <button onClick={() => openDecrypt(f)} className="btn btn-secondary btn-sm"><Download className="h-4 w-4" aria-hidden />Déchiffrer</button>
                      </div>
                      {f.validation_status === "Rejetée" && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-md bg-red-50 px-4 py-3 text-sm text-red-900">
                          <span className="min-w-0 flex-1 basis-52">{f.reviewer_note || "L'auditeur a refusé ce document."}</span>
                          <button onClick={() => setUploadCodes(f.requirement_codes)} className="font-semibold underline underline-offset-2">Déposer une autre version</button>
                        </div>
                      )}
                      <details className="mt-3 text-[13px]">
                        <summary className="muted w-fit cursor-pointer hover:text-slate-900">Empreinte et origine</summary>
                        <p className="muted mt-2">SHA-256 <code className="break-all">{f.sha256_hash}</code></p>
                        <p className="muted mt-1">Déposé par {f.uploaded_by_email}</p>
                      </details>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="panel">
              <PanelHeader title="Ce qu'il reste à prouver" description="Les codes ANC sont provisoires, dans l'attente de la source officielle." />
              <div className="space-y-6 p-5">
                {FRAMEWORKS.map((fw) => (
                  <div key={fw}>
                    <h3 className="text-sm font-bold">{fw}</h3>
                    <ul className="mt-2.5 space-y-3">
                      {GRC_REQUIREMENTS.filter((r) => r.framework === fw).map((r) => {
                        const [label, tone] = coverage(r.code);
                        return (
                          <li key={r.code} className="flex items-start justify-between gap-3 text-sm" title={r.description}>
                            <span className="min-w-0"><span className="block leading-snug">{r.title}</span><span className="muted text-[13px]">{r.code}</span></span>
                            {tone === "neutral" ? (
                              <button onClick={() => setUploadCodes([r.code])} aria-label={`Déposer une preuve pour ${r.code}`} className="btn btn-secondary btn-sm shrink-0 !px-2.5"><Plus className="h-4 w-4" aria-hidden />Déposer</button>
                            ) : <Tag tone={tone}>{label}</Tag>}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "reports" && (delivered.length === 0 ? (
          <section className="panel"><EmptyState title="Pas encore de rapport">Votre rapport d&apos;audit apparaîtra ici dès que le RSSI aura rendu son avis.</EmptyState></section>
        ) : delivered.map((e) => (
          <article key={e.id} className="panel">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 p-5 sm:p-7">
              <div className="min-w-0">
                <h2 className="text-xl font-bold tracking-tight">{e.offer_title}</h2>
                <p className="muted mt-1 text-sm">Avis rendu le {formatDate(e.rssi_validated_at)} par {e.rssi_signed_by}</p>
                <p className="mt-3"><Tag tone={e.rssi_decision === "RESERVES" ? "wait" : "good"}>{e.rssi_decision === "RESERVES" ? "Approuvé avec réserves" : "Approuvé"}</Tag></p>
              </div>
              {reportButton(e, "btn btn-primary py-2.5")}
            </div>
            <div className="grid gap-8 p-5 text-[15px] sm:p-7 md:grid-cols-2">
              <section><h3 className="font-bold">Avis du RSSI</h3><p className="mt-2 max-w-prose whitespace-pre-line">{e.rssi_opinion}</p></section>
              <section><h3 className="font-bold">Synthèse de l&apos;auditeur</h3><p className="mt-2 max-w-prose whitespace-pre-line">{e.auditor_summary}</p></section>
            </div>
            <p className="muted border-t border-slate-100 px-5 py-4 text-[13px] sm:px-7">Empreinte de la décision, SHA-256 <code className="break-all">{e.report_signature_sha256}</code></p>
          </article>
        )))}
      </main>

      {arrival && <ArrivalToast message={arrival} onOpen={() => openMessage(arrival)} onClose={dismissArrival} />}
      {signing && eng && (
        <SignNdaDrawer engagement={eng} clientEmail={clientEmail} authFetch={authFetch} onClose={() => setSigning(false)}
          onSigned={async () => { await refresh(); setSigning(false); setOpenId(null); setTab("dossier"); setSuccess("Accord signé. L'audit peut commencer : déposez vos premiers documents."); }} />
      )}
      {uploadCodes && (
        <UploadDrawer initialCodes={uploadCodes} companyName={eng?.company_name ?? clientEmail} authFetch={authFetch} onClose={() => setUploadCodes(null)}
          onUploaded={async (name) => { await refresh(); setUploadCodes(null); setTab("documents"); setSuccess(`${name} est chiffré et déposé. Votre auditeur le voit dans votre dossier.`); }} />
      )}
      {decryptDoc && (
        <PassphraseModal mode="decrypt" fileLabel={displayName(decryptDoc)} busy={decryptBusy} error={decryptError} onCancel={() => setDecryptDoc(null)} onSubmit={decrypt} />
      )}
    </div>
  );
}
