"use client";

import React from "react";
import { ShieldCheck, KeyRound, ArrowLeft } from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { loginWithKeycloakSSO } from "@/lib/oidcAuth";

interface AuthPortalProps {
  portalType: "grc" | "client";
  onBack?: () => void;
  hideBackLink?: boolean;
}

/** Écran de connexion : seul le vrai SSO Keycloak (PKCE) accorde une session (constat #6 —
 * le formulaire mot de passe précédent acceptait n'importe quelle valeur et appelait
 * directement onAuthenticated sans aucune vérification). */
export function AuthPortalScreen({ portalType, onBack, hideBackLink }: AuthPortalProps) {
  const isGrc = portalType === "grc";

  return (
    <div
      className={`min-h-screen flex flex-col justify-center items-center p-6 ${
        isGrc
          ? "bg-[#060D1A] text-white"
          : "bg-gradient-to-br from-slate-50 via-blue-50/40 to-emerald-50/40 text-slate-900"
      }`}
    >
      {!hideBackLink && onBack && (<div className="w-full max-w-4xl mb-4">
        <button
          onClick={onBack}
          className={`inline-flex items-center gap-2 text-xs font-bold px-3 py-1.5 rounded-lg transition ${
            isGrc ? "text-slate-300 hover:bg-slate-800" : "text-slate-600 hover:bg-white"
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Retour au choix du portail
        </button>
      </div>)}

      <div
        className={`w-full max-w-4xl rounded-2xl overflow-hidden shadow-2xl border grid grid-cols-1 lg:grid-cols-2 ${
          isGrc ? "bg-[#0A192F] border-slate-800" : "bg-white border-slate-200"
        }`}
      >
        {/* Colonne gauche : Identité & Clause de Confidentialité */}
        <div
          className={`p-8 flex flex-col justify-between ${
            isGrc
              ? "bg-gradient-to-b from-[#0F2544] to-[#0A192F] border-b lg:border-b-0 lg:border-r border-slate-800"
              : "bg-[#0A192F] text-white"
          }`}
        >
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <CyberTrustLogo size={46} />
              <div>
                <h2 className="text-lg font-extrabold tracking-tight text-white">
                  CyberTrust <span className="text-emerald-400">inc</span>
                </h2>
                <p className="text-xs text-slate-400">
                  {isGrc ? "Console Auditeur & Gouvernance GRC" : "Portail Client & Souveraineté Numérique"}
                </p>
              </div>
            </div>

            <div className="pt-4 space-y-3">
              <span
                className={`inline-block px-3 py-1 rounded-full text-[11px] font-bold ${
                  isGrc
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                }`}
              >
                {isGrc ? "ACCÈS RESTREINT • AUDITEURS & RSSI" : "ESPACE CLIENT • ZERO-KNOWLEDGE"}
              </span>

              <h1 className="text-2xl font-extrabold leading-snug text-white">
                {isGrc
                  ? "Authentification Forte & Contrôle d'Audit"
                  : "Pilotage de votre Conformité & Coffre-Fort Chiffré"}
              </h1>
            </div>
          </div>

          <div className="mt-8 p-4 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-2 text-xs">
            <p className="font-bold text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" />
              Avis de Confidentialité &amp; Secret Professionnel
            </p>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              {isGrc
                ? "Toute session sur la console GRC est soumise au principe du Moindre Privilège et au Besoin d'en Connaître (ISO/IEC 27001). Les actions d'audit, empreintes SHA-256 et consultations sont journalisées de manière immuable."
                : "Vos documents déposés sont chiffrés localement dans votre navigateur (AES-256-GCM) avant tout transfert. CyberTrust inc ne détient jamais vos clés de déchiffrement."}
            </p>
          </div>
        </div>

        {/* Colonne droite : Connexion — uniquement SSO Keycloak réel */}
        <div className="p-8 flex flex-col justify-center">
          <div className="mb-6">
            <h3 className="text-lg font-extrabold">
              {isGrc ? "Connexion Console GRC" : "Connexion Espace Client"}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {isGrc
                ? "L'accès à la console GRC exige un jeton Keycloak valide (signature, émetteur, audience, rôle)."
                : "L'accès à vos offres, vos rapports et votre coffre-fort exige un jeton Keycloak valide."}
            </p>
          </div>

          <button
            type="button"
            onClick={() => loginWithKeycloakSSO(isGrc ? "grc" : "portal")}
            className="w-full py-3 px-4 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2"
          >
            <KeyRound className="w-4 h-4" />
            Authentification Unique Keycloak SSO + MFA (TOTP)
          </button>

          <p className="text-[11px] text-slate-500 mt-4 leading-relaxed">
            Vous serez redirigé vers Keycloak (flux OIDC Authorization Code + PKCE). Aucun mot de passe
            n&apos;est saisi ni traité sur cette page.
          </p>
        </div>
      </div>
    </div>
  );
}
