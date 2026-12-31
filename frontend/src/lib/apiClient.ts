// Vide par defaut = chemin relatif (meme origine que la page, via le reverse-proxy Caddy
// /api/* -> backend:8000). Sert directement http://localhost:8000 casserait le HTTPS du
// gateway (mixed-content bloque par le navigateur) et obligerait a gerer CORS pour rien.
// Ne definir NEXT_PUBLIC_API_URL que pour un usage hors gateway (ex : next dev seul).
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

export type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

export type TokenProvider = {
  getAccessToken: () => string | null;
  /** Renouvelle le jeton via le jeton de rafraichissement et met a jour l'etat React
   * appelant ; retourne le nouveau jeton d'acces, ou null si la session SSO est
   * reellement terminee (l'appelant doit alors proposer une reconnexion complete). */
  refresh: () => Promise<string | null>;
};

/** Fabrique un fetch qui prefixe API_URL et joint le jeton OIDC verifie par le backend
 * (voir app/core/security.py:verify_bearer_token) a chaque appel. Sans jeton, le backend
 * refuse desormais la requete (401) : il n'existe plus d'appel "anonyme" vers l'API.
 * Sur un 401 (jeton d'acces expire — duree de vie volontairement courte, 30 min), une
 * seule tentative de renouvellement silencieux via le jeton de rafraichissement est
 * faite avant de rejouer la requete, pour qu'une session de demo plus longue que 30 min
 * ne se termine pas sur une erreur sans recours. */
export function createAuthFetch(tokenProvider: TokenProvider | string | null): AuthFetch {
  const tp: TokenProvider =
    typeof tokenProvider === "object" && tokenProvider !== null
      ? tokenProvider
      : { getAccessToken: () => tokenProvider, refresh: async () => null };

  const doFetch = (path: string, init: RequestInit, token: string | null) => {
    const headers = new Headers(init.headers || {});
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, { ...init, headers });
  };

  return async (path: string, init: RequestInit = {}) => {
    let res = await doFetch(path, init, tp.getAccessToken());
    if (res.status === 401) {
      const refreshed = await tp.refresh();
      if (refreshed) res = await doFetch(path, init, refreshed);
    }
    return res;
  };
}

export async function readApiError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    return body.detail || fallback;
  } catch {
    return fallback;
  }
}
