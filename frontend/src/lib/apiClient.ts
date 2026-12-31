// Vide par defaut = chemin relatif (meme origine que la page, via le reverse-proxy Caddy
// /api/* -> backend:8000). Sert directement http://localhost:8000 casserait le HTTPS du
// gateway (mixed-content bloque par le navigateur) et obligerait a gerer CORS pour rien.
// Ne definir NEXT_PUBLIC_API_URL que pour un usage hors gateway (ex : next dev seul).
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "";

export type AuthFetch = (path: string, init?: RequestInit) => Promise<Response>;

/** Fabrique un fetch qui prefixe API_URL et joint le jeton OIDC verifie par le backend
 * (voir app/core/security.py:verify_bearer_token) a chaque appel. Sans jeton, le backend
 * refuse desormais la requete (401) : il n'existe plus d'appel "anonyme" vers l'API. */
export function createAuthFetch(accessToken: string | null): AuthFetch {
  return async (path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers || {});
    if (accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(`${API_URL}${path}`, { ...init, headers });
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
