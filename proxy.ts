import { randomUUID } from "crypto";
import { NextResponse, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { getBasePath } from "@/lib/navigation/base-path";

// `upgrade-insecure-requests` rewrites every subresource URL to HTTPS. On a
// plain-HTTP deployment (direct `next start`, e.g. the LAN URL) that turns
// every asset and fetch into an SSL error and leaves the page unstyled and
// un-hydrated. Emit it only when an upstream proxy reports the request
// arrived over HTTPS; forwarded headers are trusted only when TRUSTED_PROXY
// is enabled, matching the mutation-guard trust model.
const requestIsSecure = (request: NextRequest): boolean => {
  if (!env.trustedProxy) {
    return false;
  }
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  return forwardedProto === "https";
};

const buildContentSecurityPolicy = (nonce: string, upgradeInsecure: boolean): string => {
  // Next.js dev tooling (React server-error stack reconstruction, Fast Refresh)
  // calls eval(), which a strict script-src blocks. Allow it only in
  // development — production keeps strict-dynamic without unsafe-eval.
  const isDev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    `style-src 'self' 'nonce-${nonce}' 'unsafe-inline'`,
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(upgradeInsecure ? ["upgrade-insecure-requests"] : [])
  ].join("; ");
}

// Pages that must never be cached by shared intermediaries or indexed: setup,
// login, and authenticated admin/settings screens. Sent on every response for
// these paths (the proxy already runs for all non-static routes).
const SENSITIVE_PAGE_PREFIXES = ["/setup", "/login", "/admin", "/settings"];

const isSensitivePage = (pathname: string): boolean =>
  SENSITIVE_PAGE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

const withNoStoreHeaders = (response: NextResponse, pathname: string): NextResponse => {
  if (isSensitivePage(pathname)) {
    response.headers.set("Cache-Control", "no-store, no-cache, must-revalidate");
    response.headers.set("Pragma", "no-cache");
    response.headers.set("Expires", "0");
    response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  }
  return response;
};

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(randomUUID()).toString("base64");
  const contentSecurityPolicy = buildContentSecurityPolicy(nonce, requestIsSecure(request));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const basePath = getBasePath();
  const { pathname } = request.nextUrl;

  if (basePath && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
    const url = request.nextUrl.clone();
    url.pathname = pathname === basePath ? "/discover" : pathname.slice(basePath.length) || "/discover";
    const response = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    response.headers.set("Content-Security-Policy", contentSecurityPolicy);
    return withNoStoreHeaders(response, pathname);
  }

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return withNoStoreHeaders(response, pathname);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.png|apple-icon.png).*)"]
};