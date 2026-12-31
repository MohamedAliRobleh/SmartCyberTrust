"use client";

import React from "react";
import { ArrowLeft, KeyRound } from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { loginWithKeycloakSSO } from "@/lib/oidcAuth";

interface AuthPortalProps {
  portalType: "grc" | "client";
  onBack?: () => void;
  hideBackLink?: boolean;
}

const CONTENT = {
  client: {
    space: "Espace client",
    title: "Votre audit de cybersécurité, étape par étape",
    steps: [
      ["Offre", "Vous la lisez et l'acceptez en ligne."],
      ["Confidentialité", "Vous signez l'accord avant tout échange."],
      ["Audit", "Vous déposez vos preuves, chiffrées dans votre navigateur."],
      ["Avis du RSSI", "Un responsable valide le travail de l'auditeur."],
      ["Rapport", "Vous téléchargez votre rapport d'audit."],
    ],
    login: "Accéder à votre espace",
    help: "Utilisez le compte que votre auditeur vous a communiqué.",
  },
  grc: {
    space: "Console GRC",
    title: "De l'offre au rapport, chaque décision est signée",
    steps: [
      ["Offre", "L'auditeur ouvre le dossier du client."],
      ["Confidentialité", "Le client signe l'accord sur son portail."],
      ["Audit", "Les preuves sont validées ou refusées une par une."],
      ["Avis du RSSI", "Aucun rapport ne part sans sa validation."],
      ["Rapport", "Chaque action est journalisée, une falsification est détectable."],
    ],
    login: "Accéder à la console",
    help: "Réservée aux auditeurs et au RSSI.",
  },
};

/** Écran de connexion : seul le vrai SSO Keycloak (PKCE) accorde une session (constat #6 —
 * le formulaire mot de passe précédent acceptait n'importe quelle valeur et appelait
 * directement onAuthenticated sans aucune vérification). */
export function AuthPortalScreen({ portalType, onBack, hideBackLink }: AuthPortalProps) {
  const c = CONTENT[portalType];

  return (
    <div className="grid flex-1 bg-white text-slate-900 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="order-2 flex flex-col bg-[#0A192F] px-6 py-10 text-white sm:px-12 lg:order-1 lg:min-h-screen lg:px-16 lg:py-14">
        <div className="hidden items-center gap-3 lg:flex">
          <CyberTrustLogo size={42} />
          <div><p className="text-lg font-bold leading-tight">CyberTrust inc</p><p className="text-sm text-slate-300">{c.space}</p></div>
        </div>
        <div className="my-auto max-w-xl lg:py-10">
          <h1 className="text-balance text-3xl font-bold leading-[1.12] tracking-tight lg:text-[44px]">{c.title}</h1>
          <ol className="mt-10">
            {c.steps.map(([title, text], i) => (
              <li key={title} className="relative flex gap-5 pb-6 last:pb-0">
                {i < c.steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[15px] top-8 w-0.5 bg-slate-700" />}
                <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-emerald-500 text-sm font-bold tabular-nums text-emerald-300">{i + 1}</span>
                <div><p className="pt-0.5 font-bold">{title}</p><p className="text-sm text-slate-300">{text}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="order-1 flex flex-col justify-center px-6 py-12 sm:px-12 lg:order-2 lg:px-16">
        <div className="mx-auto w-full max-w-md">
          {!hideBackLink && onBack && (
            <button onClick={onBack} className="btn btn-secondary btn-sm mb-8"><ArrowLeft className="h-4 w-4" aria-hidden />Retour au choix du portail</button>
          )}
          <div className="mb-10 flex items-center gap-3 lg:hidden">
            <CyberTrustLogo size={38} />
            <div><p className="font-bold leading-tight">CyberTrust inc</p><p className="muted text-sm">{c.space}</p></div>
          </div>
          <h2 className="text-2xl font-bold tracking-tight">{c.login}</h2>
          <p className="muted mt-2">{c.help}</p>
          <button type="button" onClick={() => loginWithKeycloakSSO(portalType === "grc" ? "grc" : "portal")} className="btn btn-primary mt-8 w-full !py-3.5 text-[15px]">
            <KeyRound className="h-5 w-5" aria-hidden />Authentification Unique Keycloak SSO + MFA
          </button>
          <p className="muted mt-4 text-sm">Gardez votre téléphone à portée de main : après le mot de passe, Keycloak demande le code de votre application d&apos;authentification. Rien n&apos;est saisi sur cette page.</p>
        </div>
      </section>
    </div>
  );
}
