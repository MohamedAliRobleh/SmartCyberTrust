"use client";

import React, { useState } from "react";
import { FileSignature, Loader2 } from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import { Engagement, signNda } from "@/lib/engagementsApi";
import { encryptAndUploadZeroKnowledge } from "@/lib/zeroKnowledgeCrypto";
import { Avatar } from "@/components/grc/Avatar";
import { Notice } from "@/components/grc/ui";
import { Drawer, PassphraseFields, passphraseReady } from "./Drawer";

export function SignNdaDrawer({ engagement, clientEmail, authFetch, onClose, onSigned }: {
  engagement: Engagement;
  clientEmail: string;
  authFetch: AuthFetch;
  onClose: () => void;
  onSigned: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = !!name.trim() && !!role.trim() && agreed && passphraseReady(pass, confirm);

  const sign = async () => {
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const ndaText = [
        "ACCORD DE NON-DIVULGATION & CONFIDENTIALITÉ (NDA) — CYBERTRUST INC",
        `Dossier : ${engagement.id} (${engagement.company_name} - ${engagement.tenant_code})`,
        `Offre acceptée : ${engagement.offer_title}`,
        `Signataire : ${name.trim()} (${role.trim()}) — ${clientEmail}`,
        `Date et heure : ${new Date().toLocaleString("fr-CA")}`,
        "Engagement : Protection stricte des données d'audit, chiffrement AES-256-GCM et isolement silo S3.",
      ].join("\n");
      const file = new File([ndaText], `NDA_Signe_${engagement.company_name.replace(/\s+/g, "_")}.txt`, { type: "text/plain" });
      const uploaded = await encryptAndUploadZeroKnowledge(file, file.name, pass, "NDA Signé — Silo S3", authFetch, { engagementId: engagement.id, isNda: true });
      await signNda(authFetch, engagement.id, {
        signer_name: name.trim(),
        signer_role: role.trim(),
        nda_object_key: uploaded.id,
        nda_sha256: uploaded.sha256_hash,
      });
      await onSigned();
    } catch (err: any) {
      setError(err.message || "L'accord n'a pas pu être signé. Réessayez.");
      setBusy(false);
    }
  };

  return (
    <Drawer
      title="Accepter l'offre et signer" subtitle={engagement.company_name} busy={busy} onClose={onClose} onSubmit={sign}
      icon={<Avatar name={name || engagement.company_name} size={56} />}
      footer={<>
        {error && <Notice tone="bad">{error}</Notice>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">Annuler</button>
          <button type="submit" disabled={!ready || busy} className="btn btn-primary flex-1 py-2.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <FileSignature className="h-4 w-4" aria-hidden />}
            {busy ? "Signature en cours" : "Signer l'accord"}
          </button>
        </div>
      </>}
    >
      <section>
        <h3 className="text-base font-bold">Ce que vous acceptez</h3>
        <dl className="mt-3 space-y-3 text-sm">
          <div><dt className="muted text-[13px]">Offre</dt><dd className="font-semibold">{engagement.offer_title}</dd></div>
          <div><dt className="muted text-[13px]">Prix ou modalités</dt><dd className="font-semibold">{engagement.offer_price}</dd></div>
          <div><dt className="muted text-[13px]">Domaine audité</dt><dd className="font-semibold">{engagement.domain}</dd></div>
        </dl>
        <p className="muted mt-4 text-sm">L&apos;accord de confidentialité protège les données échangées pendant l&apos;audit. Il est daté, chiffré, puis archivé dans votre coffre-fort avec son empreinte.</p>
      </section>

      <section className="space-y-4">
        <h3 className="text-base font-bold">Signataire</h3>
        <div>
          <label className="field-label" htmlFor="signer-name">Nom et prénom</label>
          <input id="signer-name" data-first-field required autoComplete="name" className="field py-2.5" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="field-label" htmlFor="signer-role">Fonction</label>
          <input id="signer-role" required autoComplete="organization-title" className="field py-2.5" value={role} onChange={(e) => setRole(e.target.value)} />
        </div>
      </section>

      <PassphraseFields value={pass} confirm={confirm} onValue={setPass} onConfirm={setConfirm} />

      <label className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-300 p-4 text-sm has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
        <input type="checkbox" required checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 h-4 w-4 accent-emerald-700" />
        <span>J&apos;ai l&apos;autorité pour engager <strong>{engagement.company_name}</strong>, et j&apos;accepte l&apos;offre ainsi que les clauses de confidentialité et d&apos;audit de CyberTrust inc.</span>
      </label>
    </Drawer>
  );
}
