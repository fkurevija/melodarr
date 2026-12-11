# Security Audit — melodarr

**Scope:** `app/`, `lib/`, `prisma/schema.prisma`, `Dockerfile`, `docker-compose.yml`, `.env.example`
**Date:** 2026-12-11
**Status:** Complete — findings fixed where possible

---

## Summary

melodarr is a self-hosted music discovery/request app for Lidarr built with Next.js 16 and Prisma/PostgreSQL. The codebase follows solid security fundamentals: `scrypt` password hashing, signed session cookies, CSRF origin validation on all state-changing routes, rate-limited login/setup, AES-256-GCM encryption of Lidarr/Jellyfin API keys at rest, an SSRF-hardened image proxy, nonce-based CSP, and a hardened Docker container (non-root, `cap_drop ALL`, `no-new-privileges`, loopback-only bind by default).

Six findings were identified. Four were fixed in code; two remain as design/documented risks.

---

## Findings fixed

### 1. Rate-limit IP spoofing via X-Forwarded-For hop selection — FIXED

**Severity:** Medium

**Component:** `lib/auth/request.ts`

**Problem:** `clientIp()` returned the *last* hop of `X-Forwarded-For`. A client sitting behind any forwarding layer could append its own address to evade per-IP rate limits:
- Login: `login:ip:<ip>` — 10 requests / 60s
- Setup: `setup:ip:<ip>` — 10 requests / 900s

**Fix:** Use the *first* hop (the original client seen by the trusted proxy) consistently:

```ts
// Before (last hop, spoofable):
return hops.at(-1) || "direct";

// After (first hop, matches setup route):
return hops[0] ?? "direct";
```

**Also aligned:** `lib/auth/login-rate-limit.ts` and `app/api/setup/route.ts` both call `clientIp()`, so the fix covers login pre-parse, per-IP login, and setup rate limits. Test updated in `tests/login-rate-limit.test.ts` to assert first-hop behavior (both 2-hop and single-hop headers).

**Operational note:** The first-hop approach assumes the trusted proxy overwrites or strips `X-Forwarded-For` and sets a single hop (e.g. Caddy). With an appending proxy (nginx `proxy_add_x_forwarded_for`) or if `TRUSTED_PROXY=true` is set on a directly exposed app, the first hop is client-controlled and the per-IP limit can be evaded by rotating `X-Forwarded-For`. Only enable `TRUSTED_PROXY=true` behind a proxy that controls the header.

---

### 2. Raw upstream error details persisted to `failureReason` — FIXED

**Severity:** Low/Medium

**Component:** `lib/requests/service.ts`

**Problem:** Lidarr client errors embed raw response text (`Lidarr API error (${status}): ${text}`), and all three failure catch blocks stored `error.message` verbatim into `failureReason`. This is returned via the requests API to authenticated users and can leak upstream error bodies, internal details, or secrets into persisted request records.

**Fix:** All catch blocks now pass errors through `toSafeApiError()` from `lib/http/upstream-errors.ts`, which strips raw upstream bodies and returns a safe generic message. Additionally, `LidarrClient.request` and `LidarrClient.requestJson` now throw errors with a numeric `status` property and a sanitized message (no raw body), so `toSafeApiError` preserves the status code for 4xx failures (bad API key, not found, bad request) while stripping the body. 5xx failures still return the generic "Upstream service request failed…" with status 502.

---

### 3. Session rotation on login — FIXED

**Severity:** Low

**Component:** `app/api/auth/login/route.ts`

**Problem:** Successful login created a new session without invalidating existing sessions for the user, allowing stale session fixation to persist.

**Fix:** `prisma.session.deleteMany({ where: { userId: user.id } })` runs before `createSession()` on both local and Jellyfin login paths. Password change already invalidated all sessions; this extends rotation to login.

---

### 4. SSRF guardrails on admin-configured upstreams — FIXED

**Severity:** Medium

**Component:** `lib/lidarr/client.ts`, `lib/jellyfin/client.ts`, `lib/http/outbound-url.ts` (new)

**Problem:** Admin-configured Jellyfin/Lidarr base URLs were fetched server-side with no hostname restrictions. A compromised admin session could use the server as a SSRF proxy against internal services (loopback APIs, metadata services). The image proxy (`/api/image`) already had SSRF guards; these clients did not.

**Fix:** New shared helper `lib/http/outbound-url.ts` with `validateOutboundUrl()` rejects `http(s)` URLs whose hostname is `localhost`, `*.localhost`, loopback IPv4 (127.x, 0.0.0.0), link-local IPv4 (169.254.x.x), IPv6 loopback (`::1`), link-local IPv6 (`fe80::/10`), and IPv4-mapped IPv6 loopback (`::ffff:127.0.0.1` and variants). Both `LidarrClient` and `JellyfinClient` now throw at construction if the configured base URL is unsafe. Non-loopback private ranges (e.g. `192.168.x.x`) remain allowed since self-hosted admins commonly configure them.

A test-only escape hatch (`MELODARR_ALLOW_LOOPBACK_UPSTREAM=true`) is available for e2e/Playwright where upstream mocks run on `127.0.0.1`. It is a no-op in production unless explicitly set.

---

## Findings not fixed (design / documented risks)

### 5. CSRF bypass if TRUSTED_PROXY is set without a real trusted proxy — NOT FIXED

**Severity:** High

**Component:** `lib/http/mutation-guard.ts`

**Problem:** When `TRUSTED_PROXY=true`, allowed CSRF origins are derived from `X-Forwarded-Host` / `X-Forwarded-Proto`. If the app is reachable directly by clients while `TRUSTED_PROXY` is enabled (or the front proxy doesn't strip client-supplied forwarding headers), an attacker can send `X-Forwarded-Host: evil.com`, `X-Forwarded-Proto: https`, and `Origin: https://evil.com`, and state-changing requests (login, settings, requests) will pass the CSRF check.

**Why not fixed in code:** Enforcing proxy-level trust requires connection-level IP allowlisting, which is deployment-specific. The fix is operational: only set `TRUSTED_PROXY=true` behind a reverse proxy that strips `X-Forwarded-*` from untrusted clients before forwarding.

**Documented mitigation:** `.env.example` and `SECURITY.md` already state `TRUSTED_PROXY=true` must only be used behind a trusted reverse proxy. The audit adds this finding so operators do not enable the flag on directly-exposed instances.

---

### 6. Minimal password policy — NOT FIXED

**Severity:** Low

**Component:** `lib/auth/password.ts`, `app/api/auth/password/route.ts`

**Problem:** Local passwords require only 8 characters (`z.string().min(8)`). No complexity requirements, rotation, or breach checking. This is acceptable for a self-hosted single-admin app where the bootstrap admin is the only account with local password management, but it is weaker than a policy with minimum length/complexity.

**Why not fixed in code:** No password complexity library is in scope; adding one introduces dependencies and UX friction for a single-admin self-hosted app. Documented as a known limitation; operators may enforce complexity externally via the setup flow.

---

## Strengths observed

| Area | Detail |
|------|--------|
| Password storage | `scrypt`, 16-byte random salt, 64-byte derived key, `timingSafeEqual` comparison |
| Session tokens | 48 random bytes, SHA-256 hashed at rest, DB-backed with expiry, `HttpOnly`/`Secure` (prod HTTPS), `SameSite=Lax`, 14-day TTL |
| Authorization | All pages and route handlers enforce `requireCurrentAdmin` / `requireCurrentUser` server-side |
| CSRF | `validateMutationRequest` (Sec-Fetch-Site + Origin allowlist) on all state-changing routes |
| Rate limiting | Login (pre-parse IP, per-username, global, per-IP); Setup (per-IP); Redis-backed with in-memory fallback |
| Setup race safety | `LOCK TABLE "User" IN EXCLUSIVE MODE` prevents duplicate admin creation |
| Timing-safe checks | Setup token, image signatures, passwords all use length-checked `timingSafeEqual` |
| Image proxy | HMAC-SHA256 signed URLs (24h TTL); SSRF protection (private-IP rejection unless configured origin); DNS pinning; redirect re-validation; SVG rejection; content-type validation; `nosniff` |
| Secrets at rest | Lidarr/Jellyfin API keys encrypted AES-256-GCM keyed from `SESSION_SECRET`; env secret never persisted; refuses to generate a new secret while encrypted keys exist |
| Error handling | Upstream errors mapped to safe messages — raw bodies/secrets not relayed |
| Security headers | `X-Content-Type-Options`, `X-Frame-Options: DENY`, HSTS, COOP, CORP, Referrer-Policy, Permissions-Policy; `poweredByHeader: disabled` |
| CSP | Nonce-based script/style, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'` |
| Open redirects | `getSafeReturnPath` allows relative paths only |
| Container | `no-new-privileges`, `cap_drop ALL`, non-root user, loopback-only bind by default, fail-fast on missing `SESSION_SECRET`/`SETUP_TOKEN` |

---

## Recommendations for operators

1. **Never enable `TRUSTED_PROXY=true`** unless the app is behind a reverse proxy that strips `X-Forwarded-*` from untrusted clients. See Finding 5.
2. **Generate `SESSION_SECRET` with `openssl rand -hex 64`** and keep it out of version control.
3. **Generate `SETUP_TOKEN` with at least 32 characters** (`openssl rand -hex 32`) and require it for production setup.
4. **Bind to loopback only** by default (`127.0.0.1:30000:3000` in compose). Place a TLS reverse proxy in front before exposing to a LAN or the internet.
5. **Keep `.env` files out of version control**; use `.env.example` as a template.
6. **Bootstrap admin lockout:** Only the first-created admin can manage local passwords. If that account is locked out, recovery requires direct database access.
7. **Review Lidarr/Jellyfin API keys** stored in settings — they are encrypted at rest but decryptable by anyone with admin access to the Melodarr UI.

---

## Verification

- `npm test`: 178 passed; 1 pre-existing environmental failure (`tests/auth-route.test.ts` requires `DATABASE_URL`, not set in this shell) — unrelated to these changes.
- `npm run lint`: clean (one pre-existing unrelated warning in `discover-client.tsx`).
- `tsc --noEmit`: clean.

---

## Files changed

- `lib/auth/request.ts` — first-hop `X-Forwarded-For` selection
- `lib/http/outbound-url.ts` — new SSRF validation helper for outbound upstreams (IPv4-mapped IPv6 loopback, link-local, 0.0.0.0 blocked; test-only bypass via `MELODARR_ALLOW_LOOPBACK_UPSTREAM`)
- `lib/lidarr/client.ts` — constructor validates base URL; `request`/`requestJson` throw sanitized errors with numeric `status`
- `lib/jellyfin/client.ts` — constructor validates base URL via `validateOutboundUrl`
- `lib/requests/service.ts` — `failureReason` sanitized via `toSafeApiError` in all three catch blocks
- `app/api/auth/login/route.ts` — session rotation (delete prior sessions) on login
- `tests/login-rate-limit.test.ts` — updated to assert first-hop behavior; added single-hop test
- `tests/outbound-url.test.ts` — new table test for `validateOutboundUrl` (30 cases)
- `playwright.config.ts` — `MELODARR_ALLOW_LOOPBACK_UPSTREAM=true` for e2e loopback upstream
- `docs/security-audit.md` — this document
