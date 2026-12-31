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


def check_email_security(domain: str) -> dict:
    # Lecture DNS TXT via le resolveur systeme/configure : pas de connexion a une IP
    # arbitraire fournie par la cible, donc hors perimetre anti-SSRF.
    spf_found = False
    dmarc_policy = "none"
    score = 0

    try:
        txt_records = dns.resolver.resolve(domain, "TXT", lifetime=4.0)
        for rdata in txt_records:
            txt = rdata.to_text().strip('"')
            if txt.startswith("v=spf1"):
                spf_found = True
                score += 15
    except Exception:
        pass

    try:
        dmarc_records = dns.resolver.resolve(f"_dmarc.{domain}", "TXT", lifetime=4.0)
        for rdata in dmarc_records:
            txt = rdata.to_text().strip('"')
            if "v=DMARC1" in txt:
                if "p=reject" in txt:
                    dmarc_policy = "reject"
                    score += 20
                elif "p=quarantine" in txt:
                    dmarc_policy = "quarantine"
                    score += 15
                else:
                    dmarc_policy = "none"
                    score += 5
    except Exception:
        pass

    return {"spf_configured": spf_found, "dmarc_policy": dmarc_policy, "score": score}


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
            "dns": f"SPF {'OK' if email['spf_configured'] else 'Manquant'} • DMARC {email['dmarc_policy']}",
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

    findings.append({
        "id": "ASM-DNS-01",
        "control": "Securite Email SPF & DMARC",
        "severity": "OK" if email["dmarc_policy"] == "reject" and email["spf_configured"] else "Moyen" if email["spf_configured"] or email["dmarc_policy"] != "none" else "Élevé",
        "raw_proof": f"SPF configure={email['spf_configured']} | DMARC policy={email['dmarc_policy']}",
        "recommendation": "Publier un enregistrement SPF et une politique DMARC p=reject.",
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
