"use client";

import React, { useState, useEffect } from "react";
import { AuthPortalScreen } from "@/components/AuthPortals";
import { ClientPortalView } from "@/components/ClientPortalView";
import { OidcErrorBanner } from "@/components/OidcErrorBanner";
import { exchangeOidcCode } from "@/lib/oidcAuth";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export default function ClientPublicEntry() {
  const [authenticated, setAuthenticated] = useState(false);
  const [clientEmail, setClientEmail] = useState("direction@entreprise-client.dj");
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const err = url.searchParams.get("error");
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");

    if (err) {
      setAuthenticated(false);
      return;
    }

    if (code) {
      exchangeOidcCode(code, state)
        .then((session) => {
          setClientEmail(session.email);
          setAuthenticated(true);
          url.searchParams.delete("code");
          url.searchParams.delete("state");
          url.searchParams.delete("session_state");
          url.searchParams.delete("iss");
          url.searchParams.delete("portal");
          window.history.replaceState({}, document.title, url.pathname);
        })
        .catch((e: any) => {
          setAuthenticated(false);
          setAuthError(e.message || "Échec d'authentification OIDC.");
        });
    }
  }, []);

  const downloadPdfReport = async () => {
    const res = await fetch(`${API_URL}/api/v1/grc/report/pdf`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        organization_name: "Entreprise Cliente — CyberTrust inc",
        sector: "Entreprise",
        mfa_enabled: true,
        encryption_at_rest: true,
        incident_response_plan: true,
        regular_backups: true,
        staff_phishing_training: true,
        access_review_quarterly: true,
      }),
    });
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Rapport_Certifie_CyberTrust_inc.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  if (!authenticated) {
    return (
      <div className="min-h-screen flex flex-col">
        <OidcErrorBanner externalError={authError} onClear={() => setAuthError(null)} />
        <AuthPortalScreen
          portalType="client"
          hideBackLink
          onAuthenticated={(email) => {
            setClientEmail(email);
            setAuthenticated(true);
          }}
        />
      </div>
    );
  }

  return (
    <ClientPortalView
      clientEmail={clientEmail}
      onLogout={() => setAuthenticated(false)}
      onDownloadPdf={downloadPdfReport}
    />
  );
}
