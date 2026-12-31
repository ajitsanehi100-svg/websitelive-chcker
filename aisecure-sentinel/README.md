# AISecure Sentinel

AISecure Sentinel is an independently implemented, safety-first security posture assessment engine for explicitly authorised assets.

This directory contains original AISecure implementation code. It does not contain copied ARTEX source code. The ARTEX project is an independent upstream project and is not a dependency of Sentinel.

## Initial capabilities

- Strict, explicit target and authorisation validation.
- Fixed assessment profiles; no user-supplied commands or toolchains.
- Passive reconnaissance and bounded HTTP/TLS posture checks are the only planned live-target profiles.
- Structured evidence and limitations for AISecure reporting.
- Dry-run by default; no target requests unless an operator explicitly enables a reviewed profile.

## Safety boundaries

Sentinel does not implement exploit execution, credential attacks, phishing delivery, malware, persistence, lateral movement, data extraction, destructive actions, denial-of-service/load testing, or payment/ledger operations. Banking workflow validation is synthetic tabletop data only.

## Status

This is the original engine foundation and policy layer. It is not yet a deployed runner and must not be represented as a completed penetration-testing product. Integration with the AISecure queue requires runner identity binding, per-tenant isolation, replay protection, scope revalidation, and staging tests before live execution.

## Run policy tests

```bash
python -m unittest discover -s tests -v
```
