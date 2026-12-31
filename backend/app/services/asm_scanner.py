import ipaddress
import socket
import ssl
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import urlsplit, urljoin

import dns.resolver


class SsrfBlockedError(Exception):
    """Levee quand la cible resolue n'est pas une adresse IP publique."""


def _is_public_ip(ip_str: str) -> bool:
    """Refuse toute IP privee, loopback, link-local, multicast, reservee ou non specifiee,
    en IPv4 comme en IPv6 (y compris les IPv4 mappees dans une IPv6, ex ::ffff:127.0.0.1)."""
    addr = ipaddress.ip_address(ip_str)
    mapped = getattr(addr, "ipv4_mapped", None)
    if mapped is not None:
        addr = mapped
    return not (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def resolve_and_validate_public_ip(hostname: str, port: int) -> str:
    """Resout le domaine (A + AAAA), rejette tout le resultat si une seule adresse
    resolue n'est pas publique (bloque aussi les domaines a double face / DNS rebinding
    ayant un enregistrement public et un enregistrement prive), et renvoie l'IP publique
    a utiliser pour la connexion reelle (pin : on se connecte a cette IP verifiee, jamais
    a une nouvelle resolution faite plus tard par une librairie HTTP)."""
    try:
        infos = socket.getaddrinfo(hostname, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as exc:
        raise SsrfBlockedError(f"Resolution DNS impossible pour {hostname}: {exc}") from exc

    resolved_ips = sorted({info[4][0] for info in infos})
    if not resolved_ips:
        raise SsrfBlockedError(f"Aucune adresse IP resolue pour {hostname}.")

    for ip_str in resolved_ips:
        if not _is_public_ip(ip_str):
            raise SsrfBlockedError(
                f"Blocage anti-SSRF : {hostname} resout vers une adresse non publique ({ip_str})."
            )

    return resolved_ips[0]


def _raw_http_request(ip: str, hostname: str, port: int, path: str, use_tls: bool, timeout: float = 5.0):
    """Requete HTTP minimale sur un socket connecte a l'IP deja verifiee (jamais une
    re-resolution du nom d'hote). Renvoie (status_code, headers_dict, body_snippet)."""
    sock = socket.create_connection((ip, port), timeout=timeout)
    try:
        if use_tls:
            ctx = ssl.create_default_context()
            conn = ctx.wrap_socket(sock, server_hostname=hostname)
        else:
            conn = sock
        conn.settimeout(timeout)
        request = (
            f"GET {path} HTTP/1.1\r\n"
            f"Host: {hostname}\r\n"
            f"User-Agent: CyberTrust-ASM-Scanner/1.0\r\n"
            f"Accept: */*\r\n"
            f"Connection: close\r\n\r\n"
        )
        conn.sendall(request.encode("ascii", errors="ignore"))

        raw = b""
        while len(raw) < 65536:
            chunk = conn.recv(4096)
            if not chunk:
                break
            raw += chunk
            if b"\r\n\r\n" in raw and len(raw) > 65536:
                break
    finally:
        try:
            conn.close()
        except Exception:
            pass

    head, _, body = raw.partition(b"\r\n\r\n")
    lines = head.decode("iso-8859-1", errors="replace").split("\r\n")
    status_line = lines[0] if lines else "HTTP/1.1 0"
    status_code = int(status_line.split(" ")[1]) if len(status_line.split(" ")) > 1 else 0

    headers: dict[str, str] = {}
    for line in lines[1:]:
        if ":" in line:
            k, _, v = line.partition(":")
            headers[k.strip().lower()] = v.strip()

    return status_code, headers, body[:512]


def _fetch_with_validated_redirects(start_url: str, max_redirects: int = 3, timeout: float = 5.0):
    """Suit les redirections manuellement : chaque cible (meme domaine inclus) est
    re-resolue et re-validee anti-SSRF avant toute connexion. C'est le controle qui
    manquait totalement avant (httpx.follow_redirects=True sans aucune verification)."""
    url = start_url
    for _ in range(max_redirects + 1):
        parts = urlsplit(url)
        hostname = parts.hostname
        if not hostname:
            raise SsrfBlockedError("URL de redirection invalide (hote manquant).")
        use_tls = parts.scheme == "https"
        port = parts.port or (443 if use_tls else 80)
        path = parts.path or "/"
        if parts.query:
            path += f"?{parts.query}"

        ip = resolve_and_validate_public_ip(hostname, port)
        status, headers, _ = _raw_http_request(ip, hostname, port, path, use_tls, timeout)

        if status in (301, 302, 303, 307, 308) and "location" in headers:
            url = urljoin(url, headers["location"])
            continue
        return status, headers, hostname
    raise SsrfBlockedError("Trop de redirections (limite anti-boucle atteinte).")


def check_tls_certificate(domain: str) -> dict:
    try:
        ip = resolve_and_validate_public_ip(domain, 443)
        context = ssl.create_default_context()
        with socket.create_connection((ip, 443), timeout=5.0) as sock:
            with context.wrap_socket(sock, server_hostname=domain) as ssock:
                cert = ssock.getpeercert()
                protocol = ssock.version()
                not_after = datetime.strptime(cert["notAfter"], "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
                days_remaining = (not_after - datetime.now(timezone.utc)).days
                return {
                    "valid": days_remaining > 0,
                    "protocol": protocol,
                    "days_remaining": days_remaining,
                    "score": 35 if days_remaining > 14 else 15,
                }
    except SsrfBlockedError:
        raise
    except Exception as e:
        return {"valid": False, "protocol": None, "days_remaining": 0, "error": str(e), "score": 0}


# Suffixes d'hebergeurs ou chaque client recoit un sous-domaine sans acces a la zone DNS :
# recommander d'y publier un enregistrement serait inapplicable. Liste volontairement courte.
SHARED_HOSTING_SUFFIXES = (
    "vercel.app", "netlify.app", "github.io", "gitlab.io", "pages.dev", "workers.dev", "web.app",
    "firebaseapp.com", "herokuapp.com", "azurewebsites.net", "onrender.com", "fly.dev", "cloudfront.net",
)
_DMARC_POLICIES = ("none", "quarantine", "reject")


def _txt_records(name: str) -> Optional[list[str]]:
    """[] = le DNS repond qu'il n'y a rien ; None = pas de reponse exploitable. Les confondre
    ferait passer une panne DNS pour une absence de protection."""
    try:
        return [b"".join(r.strings).decode("utf-8", "replace").strip() for r in dns.resolver.resolve(name, "TXT", lifetime=4.0)]
    except (dns.resolver.NXDOMAIN, dns.resolver.NoAnswer):
        return []
    except Exception:
        return None


def _lookup_dmarc(domain: str) -> dict:
    """Cherche la politique sur le domaine, puis sur ses parents (sans interroger le TLD).
    Statuts : publie, herite, absent, invalide, indetermine."""
    labels = domain.split(".")
    for i in range(max(1, len(labels) - 1)):
        source = ".".join(labels[i:])
        records = _txt_records(f"_dmarc.{source}")
        if records is None:
            return {"status": "indetermine", "policy": None, "source": source, "record": None}
        records = [r for r in records if r.split(";")[0].replace(" ", "").lower() == "v=dmarc1"]
        if not records:
            continue
        # Lecture balise par balise : chercher "p=reject" dans le texte confondait p= et sp=.
        tags = {k.strip().lower(): v.strip().lower() for k, _, v in (t.partition("=") for t in records[0].split(";"))}
        policy = tags.get("p")
        if i > 0 and tags.get("sp") in _DMARC_POLICIES:
            policy = tags["sp"]
        if len(records) > 1 or policy not in _DMARC_POLICIES:
            return {"status": "invalide", "policy": None, "source": source, "record": " || ".join(records)}
        return {"status": "herite" if i else "publie", "policy": policy, "source": source, "record": records[0]}
    return {"status": "absent", "policy": None, "source": None, "record": None}


def check_email_security(domain: str) -> dict:
    # Lecture DNS TXT via le resolveur systeme/configure : pas de connexion a une IP
    # arbitraire fournie par la cible, donc hors perimetre anti-SSRF.
    txt = _txt_records(domain)
    spf_found = None if txt is None else any(r.lower().split(" ")[0] == "v=spf1" for r in txt)
    dmarc = _lookup_dmarc(domain)
    return {
        "spf_configured": spf_found,
        "dmarc_status": dmarc["status"],
        "dmarc_policy": dmarc["policy"],
        "dmarc_source": dmarc["source"],
        "dmarc_record": dmarc["record"],
        "shared_hosting": next((s for s in SHARED_HOSTING_SUFFIXES if domain.endswith("." + s)), None),
        "score": (15 if spf_found else 0) + {"reject": 20, "quarantine": 15, "none": 5}.get(dmarc["policy"], 0),
    }


def _dmarc_label(email: dict) -> str:
    fixed = {"absent": "absent", "invalide": "invalide", "indetermine": "non vérifié"}.get(email["dmarc_status"])
    if fixed:
        return fixed
    return f"p={email['dmarc_policy']}" + (f" (hérité de {email['dmarc_source']})" if email["dmarc_status"] == "herite" else "")


def _spf_label(email: dict) -> str:
    return {True: "OK", False: "absent", None: "non vérifié"}[email["spf_configured"]]


def _assess_email(email: dict) -> tuple[str, str]:
    """Gravite et recommandation, adaptees a ce que le proprietaire du site peut reellement faire."""
    spf, status, policy, host = email["spf_configured"], email["dmarc_status"], email["dmarc_policy"], email["shared_hosting"]
    if spf is None or status == "indetermine":
        return "Moyen", "Le DNS n'a pas répondu pour au moins un enregistrement : relancer le scan avant de conclure."
    if host and status != "publie":
        advice = (f"Aucun enregistrement à publier ici : la zone DNS appartient à l'hébergeur ({host}). "
                  "Pour envoyer des emails ou maîtriser SPF et DMARC, utiliser votre propre nom de domaine.")
        return ("OK" if policy == "reject" else "Moyen"), advice

    steps = []
    if not spf:
        steps.append("Publier un enregistrement SPF (« v=spf1 -all » si ce domaine n'envoie aucun email).")
    if status == "absent":
        steps.append("Publier un enregistrement DMARC sur votre domaine principal : commencer par p=none avec des rapports (rua), puis viser p=reject.")
    elif status == "invalide":
        steps.append(f"Corriger l'enregistrement _dmarc.{email['dmarc_source']} : un seul enregistrement, avec une balise p= valide.")
    elif policy == "none":
        steps.append(f"DMARC est publié sur {email['dmarc_source']}, mais en simple surveillance : analyser les rapports, puis passer à quarantine et à reject.")
    elif policy == "quarantine":
        steps.append(f"Passer la politique DMARC de {email['dmarc_source']} de quarantine à reject une fois les rapports vérifiés.")

    if spf and policy == "reject":
        severity = "OK"
    elif spf or policy in ("quarantine", "reject"):
        severity = "Moyen"
    else:
        severity = "Élevé"
    return severity, " ".join(steps) or "Conserver SPF et la politique DMARC p=reject."


def check_http_headers(domain: str) -> dict:
    required_headers = [
        "strict-transport-security",
        "content-security-policy",
        "x-frame-options",
        "x-content-type-options",
    ]
    present = {}
    score = 0
    try:
        status, headers_lower, final_host = _fetch_with_validated_redirects(f"https://{domain}/")
        for h in required_headers:
            is_set = h in headers_lower
            present[h] = is_set
            if is_set:
                score += 7.5
    except SsrfBlockedError:
        raise
    except Exception as e:
        return {"headers": {}, "error": str(e), "score": 0}

    return {"headers": present, "score": int(score)}


def run_full_asm_scan(domain: str) -> dict:
    clean_domain = domain.replace("https://", "").replace("http://", "").split("/")[0].strip().lower()

    # Un seul controle anti-SSRF explicite en amont : si le domaine ne resout vers aucune
    # IP publique, on arrete tout de suite avec un message clair plutot que de laisser
    # chaque sous-controle echouer silencieusement un par un.
    resolve_and_validate_public_ip(clean_domain, 443)

    tls = check_tls_certificate(clean_domain)
    email = check_email_security(clean_domain)
    http = check_http_headers(clean_domain)

    total_score = min(100, tls["score"] + email["score"] + http["score"])
    risk_level = "FAIBLE" if total_score >= 80 else ("MODÉRÉ" if total_score >= 50 else "CRITIQUE")

    return {
        "company": "CyberTrust - CT inc",
        "target_domain": clean_domain,
        "asm_score": total_score,
        "risk_level": risk_level,
        "scan_mode": "LIVE",
        "summary": {
            "tls": f"{tls.get('protocol') or 'N/A'} ({tls.get('days_remaining', 0)}j)",
            "http": "HSTS OK" if http["headers"].get("strict-transport-security") else "HSTS Manquant",
            "dns": f"SPF {_spf_label(email)}, DMARC {_dmarc_label(email)}",
        },
        "findings": _build_findings(tls, email, http),
        "tls_status": tls,
        "email_security": email,
        "http_headers": http,
        "scanned_at": datetime.now(timezone.utc).isoformat(),
    }


def _build_findings(tls: dict, email: dict, http: dict) -> list[dict]:
    findings = []

    findings.append({
        "id": "ASM-TLS-01",
        "control": f"Chiffrement TLS ({tls.get('days_remaining', 0)}j restants)" if tls.get("valid") else "Certificat TLS invalide ou injoignable",
        "severity": "OK" if tls.get("valid") and tls.get("days_remaining", 0) > 14 else ("Moyen" if tls.get("valid") else "Critique"),
        "raw_proof": f"Protocol={tls.get('protocol')} | DaysRemaining={tls.get('days_remaining')} | Error={tls.get('error', '-')}",
        "recommendation": "Maintenir TLS 1.3 et la rotation automatique des certificats.",
        "mapped_control": "ISO A.8.24 / NIST PR.DS",
    })

    email_severity, email_advice = _assess_email(email)
    findings.append({
        "id": "ASM-DNS-01",
        "control": "Securite Email SPF & DMARC",
        "severity": email_severity,
        "raw_proof": f"SPF={_spf_label(email)} | DMARC={_dmarc_label(email)} | Enregistrement={email['dmarc_record'] or '-'}",
        "recommendation": email_advice,
        "mapped_control": "ISO A.5.15 / ANC-01",
    })

    csp_present = http["headers"].get("content-security-policy", False)
    findings.append({
        "id": "ASM-HTTP-02",
        "control": "En-tete Content-Security-Policy (CSP)",
        "severity": "OK" if csp_present else "Moyen",
        "raw_proof": f"headers={http.get('headers')} | error={http.get('error', '-')}",
        "recommendation": "Definir une politique CSP restrictive (default-src 'self') pour bloquer les injections XSS.",
        "mapped_control": "ISO A.8.24 / NIST PR.DS / ANC-07",
    })

    return findings
