import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { env } from "@/lib/env";

export type AuditAction =
  | "settings.update"
  | "request.create"
  | "request.approve"
  | "request.reject"
  | "request.delete"
  | "password.change"
  | "password.reset"
  | "setup.complete";

export interface AuditInput {
  /** UUID or id of the acting user. */
  actorUserId: string;
  action: AuditAction;
  /** Free-form metadata: target ids, field names, non-sensitive details. */
  meta?: Prisma.InputJsonValue | null;
  /** Best-effort client IP (only meaningful behind a trusted proxy). */
  ipAddress?: string | null;
}

/**
 * Append an audit log entry. Never throws on the request path: a logging
 * failure must not break the mutation it records. Failures are logged to the
 * server console and swallowed.
 */
export async function auditLog(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorUserId: input.actorUserId,
        action: input.action,
        ipAddress: input.ipAddress ?? null,
        ...(input.meta ? { meta: input.meta } : {})
      }
    });
  } catch (error) {
    console.error("[audit] failed to write audit log entry:", error, {
      actorUserId: input.actorUserId,
      action: input.action
    });
  }
}

/**
 * Best-effort client IP. Reads X-Forwarded-For (rightmost hop) only when
 * TRUSTED_PROXY is enabled so a spoofed header cannot be recorded as the
 * caller's address; otherwise returns null rather than a guessable value.
 * Taking the rightmost hop (rather than the leftmost) avoids trusting a value
 * a client can prepend when a trusted proxy appends the real address.
 */
export function getClientIp(req: Request): string | null {
  if (!env.trustedProxy) return null;
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded.split(",").map((value) => value.trim()).filter(Boolean);
    return hops[hops.length - 1] || null;
  }
  return null;
}