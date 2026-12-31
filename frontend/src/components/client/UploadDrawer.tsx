"use client";

import React, { useState } from "react";
import { FileUp, Loader2, Lock } from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import { FrameworkId, GRC_REQUIREMENTS } from "@/lib/grcMeshStore";
import { encryptAndUploadZeroKnowledge } from "@/lib/zeroKnowledgeCrypto";
import { Notice } from "@/components/grc/ui";
import { Drawer, PassphraseFields, passphraseReady } from "./Drawer";

export const FRAMEWORKS: FrameworkId[] = ["ISO 27001", "NIST CSF 2.0", "Directive ANC"];

export function UploadDrawer({ initialCodes, companyName, authFetch, onClose, onUploaded }: {
  initialCodes: string[];
  companyName: string;
  authFetch: AuthFetch;
  onClose: () => void;
  onUploaded: (name: string) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [codes, setCodes] = useState<string[]>(initialCodes);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const missing = !file ? "Choisissez un fichier." : !codes.length ? "Choisissez au moins une exigence." : !passphraseReady(pass, confirm) ? "Saisissez deux fois la phrase secrète." : null;

  const upload = async () => {
    if (!file || missing || busy) return;
    setBusy(true);
    setError(null);
    try {
      await encryptAndUploadZeroKnowledge(file, file.name, pass, "Preuve Client Silo S3", authFetch, { requirementCodes: codes });
      await onUploaded(file.name);
    } catch (err: any) {
      setError(err.message || "Le document n'a pas pu être déposé. Réessayez.");
      setBusy(false);
    }
  };

  return (
    <Drawer
      title="Déposer un document" subtitle={companyName} busy={busy} onClose={onClose} onSubmit={upload}
      icon={<span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-700"><FileUp className="h-6 w-6" aria-hidden /></span>}
      footer={<>
        {error && <Notice tone="bad">{error}</Notice>}
        {missing && <p className="muted text-[13px]">{missing}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="btn btn-secondary">Annuler</button>
          <button type="submit" disabled={!!missing || busy} className="btn btn-primary flex-1 py-2.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Lock className="h-4 w-4" aria-hidden />}
            {busy ? "Chiffrement et dépôt en cours" : "Chiffrer et déposer"}
          </button>
        </div>
      </>}
    >
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); if (e.dataTransfer.files[0]) setFile(e.dataTransfer.files[0]); }}
        className={`flex cursor-pointer flex-col items-center rounded-lg border-2 border-dashed px-5 py-8 text-center transition-colors focus-within:border-emerald-600 ${
          dragging || file ? "border-emerald-600 bg-emerald-50" : "border-slate-300 hover:border-slate-500"
        }`}
      >
        <input type="file" data-first-field className="sr-only" onChange={(e) => { if (e.target.files?.[0]) setFile(e.target.files[0]); }} />
        <span className="max-w-full break-all font-bold">{file ? file.name : "Choisir un fichier"}</span>
        <span className="muted mt-1 text-sm">{file ? `${Math.max(1, Math.round(file.size / 1024))} Ko. Cliquez pour en choisir un autre.` : "ou le glisser ici"}</span>
      </label>

      <section>
        <h3 className="text-base font-bold">Ce que ce document prouve</h3>
        <p className="muted mt-1 text-sm">Cochez toutes les exigences concernées : un même document peut répondre à plusieurs référentiels.</p>
        <div className="mt-4 space-y-5">
          {FRAMEWORKS.map((fw) => (
            <fieldset key={fw}>
              <legend className="field-label">{fw}</legend>
              <div className="space-y-1.5">
                {GRC_REQUIREMENTS.filter((r) => r.framework === fw).map((r) => (
                  <label key={r.code} title={r.description} className="flex cursor-pointer items-start gap-3 rounded-md border border-slate-200 px-3 py-2.5 text-sm hover:border-slate-400 has-[:checked]:border-emerald-700 has-[:checked]:bg-emerald-50">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-700" checked={codes.includes(r.code)}
                      onChange={(e) => setCodes(e.target.checked ? [...codes, r.code] : codes.filter((c) => c !== r.code))} />
                    <span><span className="block font-semibold">{r.title}</span><span className="muted text-[13px]">{r.code}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
      </section>

      <PassphraseFields value={pass} confirm={confirm} onValue={setPass} onConfirm={setConfirm} />
    </Drawer>
  );
}
