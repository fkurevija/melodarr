# Security Policy

## Supported Versions

| Version | Supported |
|---------|-----------|
| Current `main` | ✅ |
| Older releases | ❌ |

## Reporting a Vulnerability

Please do not open public issues for security vulnerabilities. Open a private advisory via GitHub Security Advisories on this repository instead, and include:

- A description of the issue and affected component(s)
- Steps to reproduce
- Suggested fix or mitigation, if you have one

## Configuration Security

- `SESSION_SECRET` is required and must stay secret — it encrypts stored API keys. Generate with `openssl rand -hex 64`.
- The image proxy (`/api/image`) signs outgoing links server-side and only fetches signed URLs; remote artwork is never served as active content.
- `TRUSTED_PROXY=true` only when the app sits behind a trusted reverse proxy that manages `X-Forwarded-*` headers.
- Keep Docker Compose `.env` files out of version control; use `.env.example` as a template.

## Audit Log

The `AuditLog` table records security-relevant mutations with actor, action, target metadata, timestamp, and (behind a trusted proxy) client IP. Appended, never updated or deleted by the app. Recorded events:

- Settings changes — field **names** only (never values, so API keys are not logged)
- Request create / approve / reject / delete
- Password change and password reset
- First-time setup completion

Audit writes are best-effort and never fail the request they record; a logging error is logged server-side and swallowed.

## Debug Mode

`debugMode` (Admin Settings) is a server-side flag passed to the Lidarr client to enable additional log output for integration troubleshooting. It does not influence HTTP responses — API errors always return generic messages with internal details (URLs, hostnames, upstream bodies) logged server-side only. It is safe to leave enabled or disabled; disable it in shared/production environments if verbose Lidarr logs are undesirable.
