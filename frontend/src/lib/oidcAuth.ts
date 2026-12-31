export type PortalAudience = "grc" | "portal";

// Le callback OIDC doit revenir sur la route qui sait traiter son "code" (chaque route a
// sa propre logique d'echange dans son useEffect) : /grc pour le portail auditeur, / pour
// le portail client. Aplatir vers / quel que soit le portail ferait toujours atterrir sur
// ClientPortalView, meme pour un auditeur authentifie via /grc.
function redirectPath(portal: PortalAudience): string {
  return portal === "grc" ? "/grc" : "/";
}

// Keycloak est servi sous la MEME origine HTTPS que l'application (reverse-proxy Caddy
// /auth/* -> keycloak:8080) : un appel direct a un autre port en http://, depuis une page
// https://, serait bloque en mixed-content lors de l'echange du jeton (fetch, pas une
// simple navigation de page).
function kcIssuer(): string {
  return `${window.location.origin}/auth/realms/cybertrust`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function generateRandomString(byteLength = 32): string {
  const array = new Uint8Array(byteLength);
  window.crypto.getRandomValues(array);
  return toBase64Url(array);
}

async function deriveCodeChallengeS256(verifier: string): Promise<string> {
  const digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

/** Pages propres a Keycloak, servies par la meme origine que l'application. */
export function keycloakLinks() {
  const base = `${window.location.origin}/auth`;
  return { account: `${base}/realms/cybertrust/account/`, admin: `${base}/admin/master/console/#/cybertrust` };
}

export async function loginWithKeycloakSSO(portal: PortalAudience = "grc") {
  const clientId = portal === "grc" ? "cybertrust-grc-spa" : "cybertrust-portal-spa";
  const redirectUri = `${window.location.origin}${redirectPath(portal)}?portal=${portal}`;
  const verifier = generateRandomString(48);
  const challenge = await deriveCodeChallengeS256(verifier);
  const state = generateRandomString(24);
  const nonce = generateRandomString(24);

  sessionStorage.setItem("ct_pkce_verifier", verifier);
  sessionStorage.setItem("ct_oidc_state", state);
  sessionStorage.setItem("ct_oidc_nonce", nonce);
  sessionStorage.setItem("ct_oidc_portal", portal);

  const url = new URL(`${kcIssuer()}/protocol/openid-connect/auth`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid profile email");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");

  window.location.assign(url.toString());
}

// Aiguillage d'affichage uniquement : le serveur reverifie le role a chaque requete.
const STAFF_ROLES = ["SUPER_ADMIN", "AUDITOR"];

/** Compte connecte sur le mauvais portail : rouvre le bon. La session Keycloak etant deja
 * ouverte, ni le mot de passe ni le code ne sont redemandes. */
export function switchPortal(to: PortalAudience) {
  sessionStorage.removeItem(`ct_refresh_token_${to === "grc" ? "portal" : "grc"}`);
  return loginWithKeycloakSSO(to);
}

export async function exchangeOidcCode(code: string, returnedState: string | null) {
  const savedState = sessionStorage.getItem("ct_oidc_state");
  const verifier = sessionStorage.getItem("ct_pkce_verifier");
  const portal = (sessionStorage.getItem("ct_oidc_portal") as PortalAudience) || "grc";

  if (!returnedState || returnedState !== savedState || !verifier) {
    throw new Error("Validation PKCE/State échouée (risque CSRF ou session expirée).");
  }

  const clientId = portal === "grc" ? "cybertrust-grc-spa" : "cybertrust-portal-spa";
  const redirectUri = `${window.location.origin}${redirectPath(portal)}?portal=${portal}`;

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: clientId,
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });

  const res = await fetch(`${kcIssuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  sessionStorage.removeItem("ct_pkce_verifier");
  sessionStorage.removeItem("ct_oidc_state");

  if (!res.ok) {
    throw new Error(`Échec de l'échange de jeton Keycloak (${res.status}).`);
  }

  const tokens = await res.json();
  const payload = JSON.parse(atob(tokens.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));

  if (tokens.refresh_token) sessionStorage.setItem(`ct_refresh_token_${portal}`, tokens.refresh_token);

  return {
    accessToken: tokens.access_token as string,
    idToken: tokens.id_token as string | undefined,
    email: (payload.email || payload.preferred_username || "utilisateur@cybertrust.inc") as string,
    exp: payload.exp as number,
    isStaff: STAFF_ROLES.some((r) => (payload.realm_access?.roles ?? []).includes(r)),
    portal,
  };
}

/** Renouvelle le jeton d'acces (duree de vie courte, 30 min — voir infra/keycloak/init-iam.sh)
 * avec le jeton de rafraichissement obtenu a la connexion, sans repasser par Keycloak en
 * pleine page : evite qu'une session de demo de plus de 30 min se termine sur une erreur
 * "Jeton expire" sans recours (constat remonte par un testeur reel). Retourne null si le
 * jeton de rafraichissement est lui-meme absent/expire (session SSO vraiment terminee :
 * l'appelant doit alors proposer une reconnexion complete). */
export async function refreshAccessToken(portal: PortalAudience = "grc") {
  const refreshToken = sessionStorage.getItem(`ct_refresh_token_${portal}`);
  if (!refreshToken) return null;

  const clientId = portal === "grc" ? "cybertrust-grc-spa" : "cybertrust-portal-spa";
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: clientId,
    refresh_token: refreshToken,
  });

  const res = await fetch(`${kcIssuer()}/protocol/openid-connect/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  if (!res.ok) {
    sessionStorage.removeItem(`ct_refresh_token_${portal}`);
    return null;
  }

  const tokens = await res.json();
  if (tokens.refresh_token) sessionStorage.setItem(`ct_refresh_token_${portal}`, tokens.refresh_token);

  return {
    accessToken: tokens.access_token as string,
    idToken: tokens.id_token as string | undefined,
  };
}

export function logoutKeycloakSSO(portal: PortalAudience = "grc", idToken?: string) {
  sessionStorage.removeItem(`ct_refresh_token_${portal}`);
  const clientId = portal === "grc" ? "cybertrust-grc-spa" : "cybertrust-portal-spa";
  const url = new URL(`${kcIssuer()}/protocol/openid-connect/logout`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("post_logout_redirect_uri", `${window.location.origin}${redirectPath(portal)}`);
  if (idToken) url.searchParams.set("id_token_hint", idToken);
  window.location.assign(url.toString());
}
