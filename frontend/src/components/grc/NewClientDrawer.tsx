"use client";

import React, { useEffect, useRef, useState } from "react";
import { Building2, Loader2, UserPlus, X } from "lucide-react";
import { AuthFetch } from "@/lib/apiClient";
import { Engagement, createEngagement } from "@/lib/engagementsApi";
import { Avatar } from "./Avatar";
import { Notice } from "./ui";

const SECTORS = ["Administration", "Finance", "Santé", "Télécommunications", "PME", "Autre"];
const EMPTY_FORM = {
  company_name: "", sector: "", domain: "", client_email: "",
  offer_title: "Audit complet ISO 27001, NIST CSF 2.0 et Directive ANC", offer_price: "",
};

export function NewClientButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="group inline-flex items-center gap-3 rounded-full bg-white py-1.5 pl-1.5 pr-5 text-[15px] font-bold text-[#0A192F] transition-colors hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
    >
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-700 text-white transition-colors group-hover:bg-emerald-800">
        <UserPlus className="h-5 w-5" aria-hidden />
      </span>
      Nouveau client
    </button>
  );
}

/** La saisie est conservee si le panneau est ferme par erreur ; elle n'est videe qu'apres creation. */
export function NewClientDrawer({ open, authFetch, onClose, onCreated }: {
  open: boolean;
  authFetch: AuthFetch;
  onClose: () => void;
  onCreated: (e: Engagement) => Promise<void>;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && !ref.current?.open) {
      ref.current?.showModal();
      // Sans cela, le focus va sur la croix et la barre d'espace referme le panneau.
      ref.current?.querySelector<HTMLInputElement>("#client-company_name")?.focus();
    }
    if (!open && ref.current?.open) ref.current.close();
  }, [open]);

  const set = (key: keyof typeof EMPTY_FORM, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const bind = (key: keyof typeof EMPTY_FORM) => ({
    id: `client-${key}`,
    required: true,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, e.target.value),
    className: "field py-2.5",
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createEngagement(authFetch, {
        company_name: form.company_name.trim(),
        sector: form.sector,
        domain: form.domain.trim().toLowerCase(),
        client_email: form.client_email.trim().toLowerCase(),
        offer_title: form.offer_title.trim(),
        offer_price: form.offer_price.trim(),
      });
      await onCreated(created);
      setForm(EMPTY_FORM);
      onClose();
    } catch (err: any) {
      setError(err.message || "Le dossier n'a pas pu être créé. Réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="new-client-title"
      className="drawer bg-white text-slate-900 dark:bg-[#0F1E38] dark:text-slate-100"
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form onSubmit={submit} className="flex h-full flex-col">
        <header className="flex items-center gap-4 bg-[#0A192F] px-6 py-6 text-white">
          <Avatar name={form.company_name} size={60}><Building2 className="h-6 w-6" /></Avatar>
          <div className="min-w-0 flex-1">
            <h2 id="new-client-title" className="truncate text-xl font-bold tracking-tight">{form.company_name.trim() || "Nouveau client"}</h2>
            <p className="truncate text-sm text-slate-300">{form.sector || "Ouvre le dossier et publie l'offre"}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="self-start rounded-md p-1.5 text-slate-300 hover:bg-white/10 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex-1 space-y-8 overflow-y-auto px-6 py-6">
          <section className="space-y-5">
            <h3 className="text-base font-bold">Le client</h3>
            <div>
              <label className="field-label" htmlFor="client-company_name">Organisation</label>
              <input {...bind("company_name")} autoComplete="organization" />
            </div>
            <fieldset>
              <legend className="field-label">Secteur</legend>
              <div className="flex flex-wrap gap-2">
                {SECTORS.map((s) => (
                  <label key={s} className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors focus-within:ring-2 focus-within:ring-emerald-600/40 ${
                    form.sector === s ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 hover:border-slate-500 dark:border-slate-600"
                  }`}>
                    <input type="radio" name="sector" required className="sr-only" checked={form.sector === s} onChange={() => set("sector", s)} />
                    {s}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label className="field-label" htmlFor="client-client_email">Email du contact</label>
              <input {...bind("client_email")} type="email" aria-describedby="email-help" />
              <p id="email-help" className="muted mt-1.5 text-[13px]">Le dossier s&apos;affichera pour ce compte sur le portail client.</p>
            </div>
          </section>

          <section className="space-y-5 border-t border-slate-200 pt-7 dark:border-slate-700">
            <h3 className="text-base font-bold">La mission</h3>
            <div>
              <label className="field-label" htmlFor="client-offer_title">Offre</label>
              <input {...bind("offer_title")} />
            </div>
            <div>
              <label className="field-label" htmlFor="client-offer_price">Prix ou modalités</label>
              <input {...bind("offer_price")} />
            </div>
            <div>
              <label className="field-label" htmlFor="client-domain">Domaine à auditer</label>
              <input {...bind("domain")} placeholder="exemple.com" aria-describedby="domain-help" />
              <p id="domain-help" className="muted mt-1.5 text-[13px]">Uniquement un domaine que le client vous autorise à analyser.</p>
            </div>
          </section>
        </div>

        <footer className="space-y-3 border-t border-slate-200 px-6 py-4 dark:border-slate-700">
          {error && <Notice tone="bad">{error}</Notice>}
          <div className="flex gap-3">
            <button type="button" onClick={onClose} className="btn btn-secondary">Annuler</button>
            <button type="submit" disabled={busy} className="btn btn-primary flex-1 py-2.5">
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
              {busy ? "Création du dossier" : "Créer le dossier"}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  );
}
