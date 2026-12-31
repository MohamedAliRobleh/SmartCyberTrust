"use client";

import React, { useEffect, useRef, useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { Notice } from "./grc/ui";

/** Modale unique pour saisir la phrase secrète Zero-Knowledge : jamais de valeur
 * pré-remplie, jamais envoyée ni stockée au-delà de cette session mémoire (constat #7). */
export function PassphraseModal({ mode, fileLabel, busy, error, onCancel, onSubmit }: {
  mode: "encrypt" | "decrypt";
  fileLabel: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onSubmit: (passphrase: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");
  const encrypt = mode === "encrypt";
  const canSubmit = encrypt ? passphrase.length >= 8 && passphrase === confirm : passphrase.length > 0;

  useEffect(() => {
    if (!ref.current || ref.current.open) return;
    ref.current.showModal();
    ref.current.querySelector("input")?.focus();
  }, []);

  return (
    <dialog
      ref={ref} aria-labelledby="passphrase-title" onClose={onCancel} onCancel={(e) => { if (busy) e.preventDefault(); }}
      className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-xl bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-[#060D1A]/60 dark:bg-[#0F1E38] dark:text-slate-100"
    >
      <form onSubmit={(e) => { e.preventDefault(); if (canSubmit && !busy) onSubmit(passphrase); }}>
        <div className="flex items-center gap-4 bg-[#0A192F] px-6 py-5 text-white">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-700"><KeyRound className="h-5 w-5" aria-hidden /></span>
          <div className="min-w-0">
            <h2 id="passphrase-title" className="text-lg font-bold">{encrypt ? "Chiffrer le document" : "Déchiffrer le document"}</h2>
            <p className="truncate text-sm text-slate-300" title={fileLabel}>{fileLabel}</p>
          </div>
        </div>
        <div className="space-y-4 p-6">
          <p className="muted text-sm">
            {encrypt
              ? "Cette phrase n'est jamais envoyée ni conservée. Notez-la : sans elle, personne ne pourra rouvrir ce document, pas même nous."
              : "Saisissez la phrase choisie lors du dépôt. Le déchiffrement se fait dans ce navigateur."}
          </p>
          <div>
            <label className="field-label" htmlFor="passphrase">{encrypt ? "Phrase secrète, 8 caractères minimum" : "Phrase secrète"}</label>
            <input id="passphrase" type="password" required autoComplete="off" minLength={encrypt ? 8 : 1} value={passphrase} onChange={(e) => setPassphrase(e.target.value)} className="field py-2.5" />
          </div>
          {encrypt && (
            <div>
              <label className="field-label" htmlFor="passphrase-confirm">Confirmer la phrase secrète</label>
              <input id="passphrase-confirm" type="password" required autoComplete="off" value={confirm} onChange={(e) => setConfirm(e.target.value)} className="field py-2.5" />
              {confirm.length > 0 && confirm !== passphrase && <p role="status" className="mt-1.5 text-[13px] font-semibold text-red-700 dark:text-red-300">Les deux phrases sont différentes.</p>}
            </div>
          )}
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={onCancel} disabled={busy} className="btn btn-secondary">Annuler</button>
            <button type="submit" disabled={!canSubmit || busy} className="btn btn-primary flex-1 py-2.5">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? "Traitement en cours" : encrypt ? "Chiffrer & Déposer" : "Déchiffrer"}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
