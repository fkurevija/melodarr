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
