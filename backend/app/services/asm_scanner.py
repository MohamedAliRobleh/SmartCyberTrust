import ssl
import socket
from datetime import datetime, timezone
import dns.resolver
import httpx


def check_tls_certificate(domain: str) -> dict:
    try:
        context = ssl.create_default_context()
        with socket.create_connection((domain, 443), timeout=5.0) as sock:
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
    except Exception as e:
        return {"valid": False, "protocol": None, "days_remaining": 0, "error": str(e), "score": 0}


def check_email_security(domain: str) -> dict:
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
        with httpx.Client(timeout=5.0, follow_redirects=True) as client:
            resp = client.get(f"https://{domain}")
            headers_lower = {k.lower(): v for k, v in resp.headers.items()}
            for h in required_headers:
                is_set = h in headers_lower
                present[h] = is_set
                if is_set:
                    score += 7.5
    except Exception as e:
        return {"headers": {}, "error": str(e), "score": 0}

    return {"headers": present, "score": int(score)}


def run_full_asm_scan(domain: str) -> dict:
    clean_domain = domain.replace("https://", "").replace("http://", "").split("/")[0].strip().lower()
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
        "tls_status": tls,
        "email_security": email,
        "http_headers": http,
        "scanned_at": datetime.now(timezone.utc).isoformat(),
    }
