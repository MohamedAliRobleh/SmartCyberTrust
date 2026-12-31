"use client";

import React, { useState, useEffect, useMemo } from "react";
import { AuthPortalScreen } from "@/components/AuthPortals";
import { ClientPortalView } from "@/components/ClientPortalView";
import { OidcErrorBanner } from "@/components/OidcErrorBanner";
import { exchangeOidcCode, logoutKeycloakSSO } from "@/lib/oidcAuth";
import { createAuthFetch } from "@/lib/apiClient";

export default function ClientPublicEntry() {
  const [authenticated, setAuthenticated] = useState(false);
  const [clientEmail, setClientEmail] = useState("");
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [idToken, setIdToken] = useState<string | undefined>(undefined);
  const [authError, setAuthError] = useState<string | null>(null);
  const authFetch = useMemo(() => createAuthFetch(accessToken), [accessToken]);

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
          setAccessToken(session.accessToken);
          setIdToken(session.idToken);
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

  if (!authenticated) {
    return (
      <div className="min-h-screen flex flex-col">
        <OidcErrorBanner externalError={authError} onClear={() => setAuthError(null)} />
        <AuthPortalScreen portalType="client" hideBackLink />
      </div>
    );
  }

  return (
    <ClientPortalView
      clientEmail={clientEmail}
      authFetch={authFetch}
      onLogout={() => logoutKeycloakSSO("portal", idToken)}
    />
  );
}
