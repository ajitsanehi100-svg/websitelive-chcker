"""Safe DNS, TLS and HTTP posture checks. No exploitation or arbitrary commands."""
from __future__ import annotations
import ipaddress
import socket
import ssl
import time
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from urllib.parse import urlsplit

from .policy import PolicyError, validate_public_target

MAX_BODY_BYTES = 16_384
CONNECT_TIMEOUT = 4.0

@dataclass
class Observation:
    check_id: str
    status: str
    severity: str
    summary: str
    evidence: dict

def _resolve_public(host: str, port: int) -> list[str]:
    try:
        records = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise PolicyError(f"DNS resolution failed: {exc.__class__.__name__}") from exc
    addresses = sorted({row[4][0] for row in records})
    if not addresses:
        raise PolicyError("Target did not resolve to an address.")
    for value in addresses:
        ip = ipaddress.ip_address(value)
        if not ip.is_global:
            raise PolicyError("DNS resolved to a non-public address; connection blocked.")
    return addresses

def dns_check(host: str) -> Observation:
    addresses = _resolve_public(host, 443)
    return Observation("DNS-001", "pass", "info", "Hostname resolves only to public IP addresses.",
                       {"hostname": host, "addresses": addresses})

def tls_check(host: str) -> list[Observation]:
    addresses = _resolve_public(host, 443)
    context = ssl.create_default_context()
    started = time.monotonic()
    with socket.create_connection((addresses[0], 443), timeout=CONNECT_TIMEOUT) as raw:
        with context.wrap_socket(raw, server_hostname=host) as conn:
            cert = conn.getpeercert()
            cipher = conn.cipher()
            version = conn.version()
    elapsed_ms = round((time.monotonic() - started) * 1000)
    not_after = cert.get("notAfter")
    expiry = None
    days_left = None
    if not_after:
        expires = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(tzinfo=timezone.utc)
        days_left = (expires - datetime.now(timezone.utc)).days
        expiry = expires.isoformat()
    observations = [Observation("TLS-001", "pass", "info", "TLS certificate chain and hostname validation succeeded.",
        {"hostname": host, "expires_at": expiry, "days_until_expiry": days_left,
         "protocol": version, "cipher": cipher[0] if cipher else None, "handshake_ms": elapsed_ms})]
    if days_left is not None and days_left < 0:
        observations.append(Observation("TLS-002", "fail", "high", "TLS certificate is expired.", {"expires_at": expiry}))
    elif days_left is not None and days_left <= 30:
        observations.append(Observation("TLS-002", "warn", "medium", "TLS certificate expires within 30 days.",
                                        {"expires_at": expiry, "days_until_expiry": days_left}))
    return observations

def _request_once(host: str, port: int, path: str, use_tls: bool) -> tuple[int, dict]:
    addresses = _resolve_public(host, port)
    raw = socket.create_connection((addresses[0], port), timeout=CONNECT_TIMEOUT)
    sock = raw
    try:
        if use_tls:
            sock = ssl.create_default_context().wrap_socket(raw, server_hostname=host)
        request = (f"HEAD {path or '/'} HTTP/1.1\r\nHost: {host}\r\n"
                   "User-Agent: AISecure-Sentinel/0.1\r\nAccept: */*\r\nConnection: close\r\n\r\n")
        sock.sendall(request.encode("ascii", "strict"))
        data = sock.recv(MAX_BODY_BYTES)
        head = data.split(b"\r\n\r\n", 1)[0].decode("iso-8859-1", "replace")
        lines = head.split("\r\n")
        status = int(lines[0].split(" ", 2)[1])
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                key, value = line.split(":", 1)
                headers[key.strip().lower()] = value.strip()
        return status, headers
    finally:
        try: sock.close()
        except OSError: pass
        if sock is not raw:
            try: raw.close()
            except OSError: pass

def http_posture_check(target: str) -> list[Observation]:
    safe = validate_public_target(target)
    parsed = urlsplit(safe)
    host = parsed.hostname
    if not host:
        raise PolicyError("Target hostname missing.")
    tls = parsed.scheme == "https"
    port = parsed.port or (443 if tls else 80)
    if port not in ({443, 80}):
        raise PolicyError("Only standard HTTP/HTTPS ports are allowed.")
    status, headers = _request_once(host, port, parsed.path or "/", tls)
    results = [Observation("HTTP-001", "pass", "info", "HTTP HEAD request completed.",
                           {"status_code": status, "scheme": parsed.scheme, "host": host})]
    checks = [
        ("HTTP-SEC-001", "strict-transport-security", "Strict-Transport-Security", "medium"),
        ("HTTP-SEC-002", "content-security-policy", "Content-Security-Policy", "medium"),
        ("HTTP-SEC-003", "x-content-type-options", "X-Content-Type-Options", "low"),
        ("HTTP-SEC-004", "referrer-policy", "Referrer-Policy", "low"),
        ("HTTP-SEC-005", "permissions-policy", "Permissions-Policy", "low"),
    ]
    for check_id, key, label, severity in checks:
        if key not in headers and (key != "strict-transport-security" or tls):
            results.append(Observation(check_id, "warn", severity, f"{label} header was not observed.",
                                       {"header": label, "present": False}))
        elif key in headers:
            results.append(Observation(check_id, "pass", "info", f"{label} header is present.",
                                       {"header": label, "value": headers[key][:1024]}))
    cookie = headers.get("set-cookie", "")
    if cookie:
        lower = cookie.lower()
        for flag in ("secure", "httponly", "samesite"):
            results.append(Observation("COOKIE-" + flag.upper(), "pass" if flag in lower else "warn",
                "info" if flag in lower else "low", f"Cookie {flag} attribute " + ("is present." if flag in lower else "was not observed."),
                {"attribute": flag, "present": flag in lower}))
    return results

def assess(target: str) -> dict:
    safe = validate_public_target(target)
    host = urlsplit(safe).hostname
    started = datetime.now(timezone.utc).isoformat()
    observations = [dns_check(host)]
    if urlsplit(safe).scheme == "https":
        observations.extend(tls_check(host))
    observations.extend(http_posture_check(safe))
    weights = {"critical": 25, "high": 15, "medium": 8, "low": 3, "info": 0}
    deductions = sum(weights.get(item.severity, 0) for item in observations if item.status in {"warn", "fail"})
    score = max(0, 100 - deductions)
    return {"product": "AISecure Sentinel", "started_at": started, "target": safe,
            "risk_score": score, "observations": [asdict(item) for item in observations],
            "disclaimer": "Bounded posture observations only; absence of a finding is not proof of security."}
