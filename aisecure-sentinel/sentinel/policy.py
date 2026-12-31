"""Fail-closed policy validation for AISecure Sentinel jobs."""
from dataclasses import dataclass
from urllib.parse import urlsplit
import ipaddress
import re

PROFILES = frozenset({
    "passive_recon",
    "web_posture",
    "detection_validation",
    "banking_tabletop",
})
MAX_BUDGET_SECONDS = 120
MAX_REQUESTS = 10

@dataclass(frozen=True)
class AssessmentJob:
    profile: str
    target: str
    authorised: bool
    scope_approved: bool
    authorisation_ref: str
    budget_seconds: int = 30
    max_requests: int = 5

class PolicyError(ValueError):
    """Raised when a job violates Sentinel's fixed safety policy."""

def validate_public_target(target: str) -> str:
    if not isinstance(target, str) or not target or len(target) > 2048:
        raise PolicyError("A target URL or hostname is required (maximum 2048 characters).")
    candidate = target.strip()
    if any(ch.isspace() for ch in candidate):
        raise PolicyError("Whitespace is not allowed in a target.")
    if "://" not in candidate:
        candidate = "https://" + candidate
    parsed = urlsplit(candidate)
    if parsed.scheme not in {"http", "https"} or not parsed.hostname:
        raise PolicyError("Only HTTP/HTTPS public targets are supported.")
    if parsed.username or parsed.password:
        raise PolicyError("Credential-bearing URLs are not allowed.")
    host = parsed.hostname.rstrip(".").lower()
    if host == "localhost" or host.endswith((".localhost", ".local", ".internal", ".test")):
        raise PolicyError("Local and internal hostnames are not allowed.")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        if len(host) > 253 or not re.fullmatch(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}", host):
            raise PolicyError("Target must be a valid public DNS hostname.")
    else:
        if not address.is_global:
            raise PolicyError("Private, loopback, link-local and reserved IPs are not allowed.")
        raise PolicyError("IP-literal targets are not accepted; use an approved DNS hostname.")
    return candidate

def validate_job(job: AssessmentJob) -> str:
    if job.profile not in PROFILES:
        raise PolicyError("Profile is not in the fixed Sentinel allow-list.")
    if job.authorised is not True or job.scope_approved is not True:
        raise PolicyError("Written authorisation and approved scope are mandatory.")
    if not isinstance(job.authorisation_ref, str) or len(job.authorisation_ref.strip()) < 8:
        raise PolicyError("A valid authorisation/change reference is required.")
    if not isinstance(job.budget_seconds, int) or not 1 <= job.budget_seconds <= MAX_BUDGET_SECONDS:
        raise PolicyError("Execution budget exceeds the Sentinel limit.")
    if not isinstance(job.max_requests, int) or not 0 <= job.max_requests <= MAX_REQUESTS:
        raise PolicyError("Request budget exceeds the Sentinel limit.")
    if job.profile in {"passive_recon", "detection_validation", "banking_tabletop"} and job.max_requests != 0:
        raise PolicyError("This profile must not send requests to the target.")
    return validate_public_target(job.target)
