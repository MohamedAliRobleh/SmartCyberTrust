"use client";

import React, { useState } from "react";
import { KeyRound, X, AlertTriangle } from "lucide-react";

/** Modale unique pour saisir la phrase secrète Zero-Knowledge : jamais de valeur
 * pré-remplie, jamais envoyée ni stockée au-delà de cette session mémoire (constat #7). */
export function PassphraseModal({
  mode,
  fileLabel,
  busy,
  error,
  onCancel,
  onSubmit,
}: {
  mode: "encrypt" | "decrypt";
  fileLabel: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onSubmit: (passphrase: string) => void;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [confirm, setConfirm] = useState("");

  const canSubmit = mode === "decrypt" ? passphrase.length > 0 : passphrase.length >= 8 && passphrase === confirm;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit(passphrase);
        }}
        className="bg-white dark:bg-[#0F1E38] rounded-2xl border border-slate-200 dark:border-slate-700 max-w-md w-full p-6 shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-blue-50 text-blue-700">
              Zero-Knowledge — AES-256-GCM
            </span>
            <h3 className="text-base font-extrabold mt-1">
              {mode === "encrypt" ? "Phrase secrète de chiffrement" : "Déchiffrement local"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate max-w-[320px]">{fileLabel}</p>
          </div>
          <button type="button" onClick={onCancel} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {mode === "encrypt"
              ? "Cette phrase n'est jamais envoyée ni stockée par CyberTrust inc. Notez-la : sans elle, personne (pas même nous) ne peut déchiffrer ce document."
              : "La phrase est utilisée uniquement dans votre navigateur pour déchiffrer localement. Une phrase incorrecte sera détectée (échec AES-GCM ou empreinte SHA-256 différente)."}
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Phrase secrète</label>
          <input
            autoFocus
            type="password"
            required
            minLength={mode === "encrypt" ? 8 : 1}
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
          />
        </div>

        {mode === "encrypt" && (
          <div>
            <label className="block text-xs font-bold mb-1">Confirmer la phrase secrète</label>
            <input
              type="password"
              required
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm"
            />
            {confirm.length > 0 && confirm !== passphrase && (
              <p className="text-[11px] text-red-600 mt-1 font-semibold">Les deux phrases ne correspondent pas.</p>
            )}
          </div>
        )}

        {error && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">{error}</div>
        )}

        <div className="pt-1 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className="px-4 py-2 text-xs font-semibold text-slate-500">
            Annuler
          </button>
          <button
            type="submit"
            disabled={!canSubmit || busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white text-xs font-bold disabled:opacity-50"
          >
            <KeyRound className="w-4 h-4" />
            {busy ? "Traitement AES-256..." : mode === "encrypt" ? "Chiffrer & Déposer" : "Déchiffrer"}
          </button>
        </div>
      </form>
    </div>
  );
}
