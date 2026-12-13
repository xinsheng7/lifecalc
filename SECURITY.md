# Security Policy

## Supported Versions

Security fixes are applied to the latest state of the `main` branch.

| Version | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older commits | No |

## Reporting a Vulnerability

Please **do not** report security vulnerabilities through public GitHub issues.

Instead, report them privately using GitHub Security Advisories:

- https://github.com/xinsheng7/lifecalc/security/advisories/new

Please include:

- A clear description of the vulnerability and potential impact
- Steps to reproduce or a minimal proof of concept
- Any suggested remediation, if known

You can expect an initial acknowledgment within 7 days. Once confirmed, a fix will be prepared and disclosed responsibly after release.

## Security Model & Scope

LifeCalc is designed as a **local-first** application:

- Personal records are stored locally in `data/lifecalc.db` and browser storage, not on a hosted multi-tenant backend.
- External requests are limited to public sports, exchange-rate, map, or market data endpoints routed through local server proxies or configured optional providers.

In-scope security concerns include:

- Local API / proxy vulnerabilities (SSRF, path traversal, arbitrary file read/write, unsafe header forwarding)
- SQL injection or unsafe persistence handling in `src/server/localSqlitePlugin.ts`
- XSS or unsafe URL/HTML rendering from external API responses, CSV imports, or JSON backups
- Prototype pollution or denial-of-service in backup/import parsers
- Credential or sensitive-data exposure in client bundles or repository history
