"use client";

import React, { useState } from "react";
import { ShieldCheck, Lock, KeyRound, Building2, CheckSquare, ArrowLeft } from "lucide-react";
import { CyberTrustLogo } from "./CyberTrustLogo";
import { loginWithKeycloakSSO } from "@/lib/oidcAuth";

interface AuthPortalProps {
  portalType: "grc" | "client";
  onAuthenticated: (email: string) => void;
  onBack?: () => void;
  hideBackLink?: boolean;
}

export function AuthPortalScreen({ portalType, onAuthenticated, onBack, hideBackLink }: AuthPortalProps) {
  const isGrc = portalType === "grc";
  const [email, setEmail] = useState(isGrc ? "auditeur@cybertrust.inc" : "direction@entreprise-client.dj");
  const [password, setPassword] = useState("CyberTrust2026!");
  const [ndaAccepted, setNdaAccepted] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ndaAccepted) {
      alert("Vous devez accepter la clause de confidentialité et de sécurité avant d'accéder au portail.");
      return;
    }
    onAuthenticated(email);
  };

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
          isGrc
            ? "bg-[#0A192F] border-slate-800"
            : "bg-white border-slate-200"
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

          {/* Message de Confidentialité Obligatoire */}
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

        {/* Colonne droite : Formulaire de Connexion */}
        <div className="p-8 flex flex-col justify-center">
          <div className="mb-6">
            <h3 className="text-lg font-extrabold">
              {isGrc ? "Connexion Console GRC" : "Connexion Espace Client"}
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {isGrc
                ? "Identifiez-vous via votre compte auditeur ou Keycloak SSO + MFA"
                : "Accédez à vos offres, vos rapports d'audit certifiés et votre coffre-fort"}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold mb-1">
                {isGrc ? "Identifiant Auditeur / RSSI" : "Email Professionnel Entreprise"}
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`w-full rounded-lg px-3.5 py-2.5 text-sm border focus:outline-none focus:border-emerald-500 ${
                  isGrc
                    ? "bg-slate-900/90 border-slate-700 text-white"
                    : "bg-slate-50 border-slate-300 text-slate-900"
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-bold mb-1">Mot de passe</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`w-full rounded-lg px-3.5 py-2.5 text-sm border focus:outline-none focus:border-emerald-500 ${
                  isGrc
                    ? "bg-slate-900/90 border-slate-700 text-white"
                    : "bg-slate-50 border-slate-300 text-slate-900"
                }`}
              />
            </div>

            <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={ndaAccepted}
                onChange={(e) => setNdaAccepted(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-emerald-600"
              />
              <span className={isGrc ? "text-slate-300" : "text-slate-600"}>
                J&apos;accepte la <strong>Charte de Confidentialité</strong>, le cloisonnement des données et la traçabilité des accès de <strong>CyberTrust inc</strong>.
              </span>
            </label>

            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-lg bg-[#10B981] hover:bg-emerald-600 text-white font-bold text-sm shadow-md transition flex items-center justify-center gap-2"
            >
              {isGrc ? <Lock className="w-4 h-4" /> : <Building2 className="w-4 h-4" />}
              {isGrc ? "Accéder à l'Outil GRC" : "Accéder au Portail Client"}
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => loginWithKeycloakSSO(isGrc ? "grc" : "portal")}
              className={`w-full py-2 px-4 rounded-lg border text-xs font-bold flex items-center justify-center gap-2 transition ${
                isGrc
                  ? "border-slate-700 bg-slate-900 hover:bg-slate-800 text-emerald-400"
                  : "border-slate-300 bg-white hover:bg-slate-50 text-slate-800"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5 text-emerald-500" />
              Authentification Unique Keycloak SSO + MFA (TOTP)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
