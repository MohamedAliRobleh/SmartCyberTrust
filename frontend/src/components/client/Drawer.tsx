"use client";

import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";

/** Panneau lateral du portail client. Monte = ouvert : les phrases secretes saisies
 * disparaissent de la memoire du composant des qu'il est ferme. */
export function Drawer({ title, subtitle, icon, busy, onClose, onSubmit, footer, children }: {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  busy: boolean;
  onClose: () => void;
  onSubmit: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-first-field]")?.focus();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby="drawer-title"
      className="drawer bg-white text-slate-900"
      onCancel={(e) => { if (busy) e.preventDefault(); }}
      onClose={onClose}
    >
      <form onSubmit={(e) => { e.preventDefault(); onSubmit(); }} className="flex h-full flex-col">
        <header className="flex items-center gap-4 bg-[#0A192F] px-6 py-6 text-white">
          {icon}
          <div className="min-w-0 flex-1">
            <h2 id="drawer-title" className="text-xl font-bold tracking-tight">{title}</h2>
            <p className="truncate text-sm text-slate-300">{subtitle}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Fermer" className="self-start rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white disabled:opacity-40">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex-1 space-y-7 overflow-y-auto px-6 py-6">{children}</div>
        <footer className="space-y-3 border-t border-slate-200 px-6 py-4">{footer}</footer>
      </form>
    </dialog>
  );
}

/** Saisie en double : une faute de frappe rendrait le fichier definitivement illisible. */
export function PassphraseFields({ value, confirm, onValue, onConfirm }: {
  value: string; confirm: string; onValue: (v: string) => void; onConfirm: (v: string) => void;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="text-base font-bold">Votre phrase secrète</h3>
        <p className="muted mt-1 text-sm">Elle chiffre le fichier dans ce navigateur et ne nous est jamais envoyée. Notez-la : sans elle, personne ne pourra rouvrir le fichier, pas même nous.</p>
      </div>
      <div>
        <label className="field-label" htmlFor="pass">Phrase secrète, 8 caractères minimum</label>
        <input id="pass" type="password" autoComplete="new-password" required minLength={8} className="field py-2.5" value={value} onChange={(e) => onValue(e.target.value)} />
      </div>
      <div>
        <label className="field-label" htmlFor="pass-confirm">Confirmer la phrase secrète</label>
        <input id="pass-confirm" type="password" autoComplete="new-password" required className="field py-2.5" value={confirm} onChange={(e) => onConfirm(e.target.value)}
          aria-invalid={confirm.length > 0 && confirm !== value} aria-describedby="pass-error" />
        <p id="pass-error" role="status" className="mt-1.5 text-[13px] font-semibold text-red-700">{confirm.length > 0 && confirm !== value ? "Les deux phrases sont différentes." : ""}</p>
      </div>
    </section>
  );
}

export const passphraseReady = (value: string, confirm: string) => value.length >= 8 && value === confirm;
