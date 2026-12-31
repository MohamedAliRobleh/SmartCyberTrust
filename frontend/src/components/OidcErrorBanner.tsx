"use client";

import React, { useEffect, useState } from "react";
import { AlertOctagon, X } from "lucide-react";

export function OidcErrorBanner({ externalError, onClear }: { externalError?: string | null; onClear?: () => void }) {
  const [bannerMsg, setBannerMsg] = useState<{ title: string; detail: string } | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const err = url.searchParams.get("error");
    const desc = url.searchParams.get("error_description");
    if (err) {
      setBannerMsg({
        title: `Échec d'authentification OIDC (${err})`,
        detail: desc ? decodeURIComponent(desc.replace(/\+/g, " ")) : "Requête refusée par Keycloak.",
      });
      url.searchParams.delete("error");
      url.searchParams.delete("error_description");
      url.searchParams.delete("iss");
      url.searchParams.delete("state");
      window.history.replaceState({}, document.title, url.pathname + url.search);
    }
  }, []);

  useEffect(() => {
    if (externalError) {
      setBannerMsg({ title: "Session non certifiée", detail: externalError });
    }
  }, [externalError]);

  if (!bannerMsg) return null;

  return (
    <div role="alert" className="bg-red-50 border-b border-red-300 px-6 py-3 text-xs text-red-900 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2.5">
        <AlertOctagon className="w-4 h-4 text-red-600 shrink-0" />
        <div>
          <span className="font-extrabold">{bannerMsg.title} : </span>
          <span>{bannerMsg.detail}</span>
        </div>
      </div>
      <button onClick={() => { setBannerMsg(null); onClear?.(); }} className="p-1 hover:bg-red-200/60 rounded">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
