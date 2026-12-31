"use client";

import React, { useState } from "react";
import { ExternalLink, Loader2 } from "lucide-react";
import { AuthFetch, readApiError } from "@/lib/apiClient";
import { keycloakLinks } from "@/lib/oidcAuth";
import { Notice, PageHeader, PanelHeader } from "./ui";

interface ChainResult { valid: boolean; broken_at_seq_id: number | null; total_rows_checked: number }

const RULES = [
  ["Portails séparés", "Les clients travaillent sur leur portail, les auditeurs et le RSSI sur cette console. Aucun lien ne mène de l'un à l'autre."],
  ["Besoin d'en connaître", "Le serveur déduit l'organisation du client de son jeton vérifié, jamais d'un champ envoyé par le navigateur."],
  ["Double contrôle", "L'auditeur rédige, le RSSI décide. Le serveur réserve la validation finale aux comptes RSSI."],
];

export function GovernanceTab({ authFetch }: { authFetch: AuthFetch }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ChainResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const links = keycloakLinks();

  const verify = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await authFetch("/api/v1/audit/verify-chain");
      if (!res.ok) throw new Error(await readApiError(res, "La vérification a échoué."));
      setResult(await res.json());
    } catch (err: any) {
      setError(err.message || "La vérification a échoué.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Gouvernance et accès" description="Qui peut faire quoi, et comment vérifier que le journal n'a pas été modifié." />
      <section className="panel">
        <PanelHeader
          title="Journal d'audit"
          description="Chaque entrée est liée à la précédente par une empreinte SHA-256, ce qui rend une falsification détectable."
          aside={<button className="btn btn-primary" disabled={busy} onClick={verify}>{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}Vérifier la chaîne</button>}
        />
        <div className="p-5 text-sm">
          {error && <Notice tone="bad">{error}</Notice>}
          {!result && !error && <p className="muted">La vérification recalcule toutes les empreintes depuis la première entrée.</p>}
          {result && (result.valid
            ? <Notice tone="good">Chaîne intacte : {result.total_rows_checked} entrée{result.total_rows_checked > 1 ? "s" : ""} vérifiée{result.total_rows_checked > 1 ? "s" : ""}.</Notice>
            : <Notice tone="bad">Falsification détectée à l&apos;entrée n° {result.broken_at_seq_id}.</Notice>)}
        </div>
      </section>
      <section className="panel">
        <PanelHeader title="Identités et connexion (Keycloak)" description="Keycloak gère les comptes, les mots de passe et les rôles. Chaque lien s'ouvre dans un nouvel onglet." />
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {[
            ["Mon compte", "Mot de passe, double authentification et sessions ouvertes de votre compte.", links.account, "Gérer mon compte"],
            ["Administration", "Utilisateurs et rôles de la plateforme. Demande le compte administrateur Keycloak, distinct des comptes auditeur et RSSI.", links.admin, "Ouvrir l'administration"],
          ].map(([title, text, href, action]) => (
            <li key={title} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 text-sm">
              <div className="min-w-0 max-w-prose">
                <p className="font-semibold">{title}</p>
                <p className="muted mt-0.5">{text}</p>
                <a href={href} target="_blank" rel="noopener noreferrer" className="mt-1 block break-all text-[13px] text-emerald-800 underline underline-offset-2 dark:text-emerald-300">{href}</a>
              </div>
              <a href={href} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm"><ExternalLink className="h-4 w-4" aria-hidden />{action}</a>
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <PanelHeader title="Règles d'accès appliquées" />
        <dl className="divide-y divide-slate-100 dark:divide-slate-800">
          {RULES.map(([title, text]) => (
            <div key={title} className="grid gap-1 px-5 py-4 text-sm sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-6">
              <dt className="font-semibold">{title}</dt><dd className="muted max-w-prose">{text}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
