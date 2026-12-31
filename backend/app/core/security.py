import os
import time
from typing import Optional

import httpx
import jwt
from fastapi import Depends, HTTPException, Request
from jwt import PyJWKClient

KEYCLOAK_ISSUER = os.getenv("KEYCLOAK_ISSUER", "http://localhost:8180/auth/realms/cybertrust")
KEYCLOAK_JWKS_URL = os.getenv(
    "KEYCLOAK_JWKS_URL",
    "http://keycloak:8080/auth/realms/cybertrust/protocol/openid-connect/certs",
)
# Audiences acceptees : les 2 clients SPA reellement utilises par le frontend.
ALLOWED_AUDIENCES = ["cybertrust-grc-spa", "cybertrust-portal-spa", "account"]

_jwk_client: Optional[PyJWKClient] = None


def _get_jwk_client() -> PyJWKClient:
    global _jwk_client
    if _jwk_client is None:
        _jwk_client = PyJWKClient(KEYCLOAK_JWKS_URL, cache_keys=True, lifespan=300)
    return _jwk_client


class AuthenticatedUser:
    def __init__(self, sub: str, email: str, roles: list[str]):
        self.sub = sub
        self.email = email
        self.roles = roles

    def has_role(self, *roles: str) -> bool:
        return any(r in self.roles for r in roles)


def verify_bearer_token(request: Request) -> AuthenticatedUser:
    """Verifie la signature (via JWKS Keycloak), l'emetteur, l'audience et l'expiration
    du jeton. Toute route qui depend de cette fonction refuse une requete sans jeton
    valide (401) avant meme d'atteindre la logique metier."""
    auth_header = request.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Jeton d'authentification manquant (Authorization: Bearer <token>).")
    token = auth_header[len("Bearer "):].strip()

    try:
        signing_key = _get_jwk_client().get_signing_key_from_jwt(token)
        payload = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=KEYCLOAK_ISSUER,
            audience=ALLOWED_AUDIENCES,
            options={"require": ["exp", "iat", "sub"]},
        )
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Jeton expire.")
    except jwt.InvalidAudienceError:
        raise HTTPException(status_code=401, detail="Jeton refuse : audience invalide.")
    except jwt.InvalidIssuerError:
        raise HTTPException(status_code=401, detail="Jeton refuse : emetteur invalide.")
    except jwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"Jeton invalide : {exc}")
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503, detail=f"Impossible de joindre Keycloak (JWKS) : {exc}")

    realm_roles = (payload.get("realm_access") or {}).get("roles", [])
    email = payload.get("email") or payload.get("preferred_username") or ""
    sub = payload.get("sub")
    if not sub or not email:
        raise HTTPException(status_code=401, detail="Jeton refuse : claims sub/email manquants.")

    return AuthenticatedUser(sub=sub, email=email, roles=realm_roles)


def require_roles(*allowed_roles: str):
    """Dependance FastAPI : exige un jeton valide ET un des roles donnes.
    Utiliser sur chaque route sensible (constat #6 : avant, aucune route ne verifiait rien)."""

    def _dependency(user: AuthenticatedUser = Depends(verify_bearer_token)) -> AuthenticatedUser:
        if not user.has_role(*allowed_roles):
            raise HTTPException(status_code=403, detail=f"Role insuffisant (requis : {', '.join(allowed_roles)}).")
        return user

    return _dependency
