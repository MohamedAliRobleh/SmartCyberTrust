"use client";

import React from "react";
import { ArrowLeft, Download, FileSignature, Mail, Upload } from "lucide-react";
import { KindIcon } from "@/components/NotificationKindIcon";
import { InboxMessage } from "@/lib/clientInbox";
import { EmptyState, Tag, formatDate } from "@/components/grc/ui";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid gap-0.5 py-3 sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-5"><dt className="muted">{label}</dt><dd className="min-w-0 break-words font-semibold">{children}</dd></div>;
}

export function Inbox({ messages, isUnread, selected, loading, clientEmail, pdfBusy, onSelect, onSign, onUpload, onDownloadReport, onOpenDossier }: {
  messages: InboxMessage[];
  isUnread: (m: InboxMessage) => boolean;
  selected: InboxMessage | null;
  loading: boolean;
  clientEmail: string;
  pdfBusy: boolean;
  onSelect: (m: InboxMessage | null) => void;
  onSign: (m: InboxMessage) => void;
  onUpload: (codes: string[]) => void;
  onDownloadReport: (m: InboxMessage) => void;
  onOpenDossier: (m: InboxMessage) => void;
}) {
  if (!messages.length) {
    return (
      <section className="panel">
        <EmptyState title={loading ? "Chargement de vos messages" : "Aucun message"}>
          {loading ? "Un instant." : `Vous recevrez ici les offres envoyées à ${clientEmail}, puis les nouvelles de votre audit.`}
        </EmptyState>
      </section>
    );
  }

  const e = selected?.engagement;
  return (
    <div className="panel grid overflow-hidden lg:min-h-[460px] lg:grid-cols-[380px_minmax(0,1fr)]">
      <ul aria-label="Messages" className={`divide-y divide-slate-100 border-slate-200 lg:block lg:border-r ${selected ? "hidden" : ""}`}>
        {messages.map((m) => {
          const unread = isUnread(m);
          const active = m.id === selected?.id;
          return (
            <li key={m.id}>
              <button onClick={() => onSelect(m)} aria-current={active ? "true" : undefined}
                className={`flex w-full items-start gap-3.5 px-5 py-4 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${active ? "bg-emerald-50" : "hover:bg-slate-50"}`}>
                <KindIcon kind={m.kind} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-[15px] leading-snug ${unread ? "font-bold" : "font-medium text-slate-700"}`}>{m.title}</span>
                  <span className="muted block truncate text-sm">{m.preview}</span>
                  <span className="muted mt-1 block text-[13px]">{m.dateLabel}{formatDate(m.date)}</span>
                </span>
                {unread && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-500"><span className="sr-only">Non lu</span></span>}
              </button>
            </li>
          );
        })}
      </ul>

      {!selected ? (
        <div className="hidden flex-col items-center justify-center p-10 text-center lg:flex">
          <Mail className="h-9 w-9 text-slate-400" aria-hidden />
          <p className="mt-3 font-semibold">Choisissez un message</p>
        </div>
      ) : (
        <article className="p-5 sm:p-8">
          <button onClick={() => onSelect(null)} className="btn btn-secondary btn-sm mb-6 lg:hidden"><ArrowLeft className="h-4 w-4" aria-hidden />Tous les messages</button>
          <header className="flex items-start gap-4">
            <KindIcon kind={selected.kind} large />
            <div className="min-w-0">
              <h2 className="text-2xl font-bold leading-tight tracking-tight">{selected.title}</h2>
              <p className="muted mt-1 text-sm">{selected.dateLabel}{formatDate(selected.date)}</p>
            </div>
          </header>

          <div className="mt-7 max-w-prose space-y-6 text-[15px]">
            {selected.kind === "offer" && e && (
              <>
                <p>CyberTrust inc propose une mission d&apos;audit à <strong>{e.company_name}</strong>.</p>
                <dl className="divide-y divide-slate-100 border-y border-slate-200 text-sm">
                  <Row label="Mission">{e.offer_title}</Row>
                  <Row label="Prix ou modalités">{e.offer_price}</Row>
                  <Row label="Domaine audité">{e.domain}</Row>
                  <Row label="Référentiels">{e.frameworks.join(", ")}</Row>
                </dl>
                {e.stage === "OFFRE_ENVOYEE" ? (
                  <>
                    <p className="muted">Pour l&apos;accepter, signez l&apos;accord de confidentialité. L&apos;audit commence ensuite.</p>
                    <button onClick={() => onSign(selected)} className="btn btn-primary px-5 py-2.5"><FileSignature className="h-4 w-4" aria-hidden />Lire et signer</button>
                  </>
                ) : <p><Tag tone="good">Offre acceptée</Tag></p>}
              </>
            )}
            {selected.kind === "signed" && e && (
              <>
                <p>L&apos;accord a été signé par <strong>{e.nda_signed_by}</strong> ({e.nda_signed_role}). Déposez maintenant les documents qui prouvent vos pratiques.</p>
                <button onClick={() => onUpload([])} className="btn btn-primary px-5 py-2.5"><Upload className="h-4 w-4" aria-hidden />Déposer un document</button>
              </>
            )}
            {selected.kind === "submitted" && e && <p>L&apos;auditeur a remis sa synthèse. {e.rssi_validated_at ? "Le RSSI a depuis rendu son avis." : "Le RSSI l'examine avant de rendre son avis. Vous n'avez rien à faire."}</p>}
            {selected.kind === "report" && e && (
              <>
                <p><Tag tone={e.rssi_decision === "RESERVES" ? "wait" : "good"}>{e.rssi_decision === "RESERVES" ? "Approuvé avec réserves" : "Approuvé"}</Tag></p>
                <p className="whitespace-pre-line">{e.rssi_opinion}</p>
                <button onClick={() => onDownloadReport(selected)} disabled={pdfBusy} className="btn btn-primary px-5 py-2.5"><Download className="h-4 w-4" aria-hidden />{pdfBusy ? "Téléchargement en cours" : "Télécharger le rapport"}</button>
              </>
            )}
            {selected.kind === "accepted" && selected.doc && (
              <>
                <p>L&apos;auditeur a validé <strong className="break-all">{selected.preview}</strong>.</p>
                {selected.doc.requirement_codes.length > 0 && <p className="flex flex-wrap items-center gap-1.5"><span className="muted mr-1">Exigences couvertes</span>{selected.doc.requirement_codes.map((c) => <Tag key={c}>{c}</Tag>)}</p>}
              </>
            )}
            {selected.kind === "refused" && selected.doc && (
              <>
                <p>L&apos;auditeur a refusé <strong className="break-all">{selected.preview}</strong>.</p>
                {selected.doc.reviewer_note && <p className="rounded-md bg-red-50 px-4 py-3 text-red-900">{selected.doc.reviewer_note}</p>}
                <button onClick={() => onUpload(selected.doc!.requirement_codes)} className="btn btn-primary px-5 py-2.5"><Upload className="h-4 w-4" aria-hidden />Déposer une autre version</button>
              </>
            )}
            {e && <p><button onClick={() => onOpenDossier(selected)} className="text-sm font-semibold text-emerald-800 underline underline-offset-2">Voir le dossier</button></p>}
          </div>
        </article>
      )}
    </div>
  );
}
