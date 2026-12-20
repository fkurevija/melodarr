import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  attachSessionCookie,
  createSession,
  requireAdmin,
  requireUser
} from "@/lib/auth/session";
import { enforceLoginRateLimit } from "@/lib/auth/login-rate-limit";
import { clientIp } from "@/lib/auth/request";
import { enforceRateLimit } from "@/lib/rate-limit/simple";
import { prisma } from "@/lib/db/prisma";
import { auditLog } from "@/lib/audit/log";
import { jsonError, jsonOk } from "@/lib/http";
import { validateMutationRequest } from "@/lib/http/mutation-guard";

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9]).{8,}$/, {
    message: "Password must be at least 8 characters with uppercase, lowercase, number, and symbol"
  })
});

const resetPasswordSchema = z.object({
  username: z.string().min(1),
  newPassword: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[^a-zA-Z0-9]).{8,}$/, {
    message: "Password must be at least 8 characters with uppercase, lowercase, number, and symbol"
  })
});

const canManageLocalPasswords = async (userId: string): Promise<boolean> => {
  const [self, bootstrapAdmin] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true }
    }),
    prisma.user.findFirst({
      where: { role: "ADMIN" },
      orderBy: { createdAt: "asc" },
      select: { id: true }
    })
  ]);

  return Boolean(self?.passwordHash) && Boolean(bootstrapAdmin?.id === userId);
};

export async function PUT(req: NextRequest) {
  try {
    const blocked = await validateMutationRequest(req);
    if (blocked) return blocked;

    const user = await requireUser(req);
    const allowed = await canManageLocalPasswords(user.id);
    if (!allowed) {
      return jsonError("Only the setup local admin can change local passwords", 403);
    }

    // Rate limit password changes per user
    const changeLimit = await enforceRateLimit(`password:change:${user.id}`, {
      max: 5,
      windowSec: 300
    });
    if (!changeLimit.allowed) {
      return jsonError(
        `Too many password change attempts. Retry in ${changeLimit.retryAfterSec}s`,
        429
      );
    }

    const body = changePasswordSchema.parse(await req.json());

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, passwordHash: true }
    });

    if (!dbUser?.passwordHash) {
      return jsonError("This account does not use local password authentication", 400);
    }

    const valid = await verifyPassword(body.currentPassword, dbUser.passwordHash);
    if (!valid) {
      return jsonError("Invalid current password", 401);
    }

    const passwordHash = await hashPassword(body.newPassword);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash }
      });

      await tx.session.deleteMany({
        where: { userId: user.id }
      });
    });

    await auditLog({ actorUserId: user.id, action: "password.change", ipAddress: clientIp(req), meta: { target: "self" } });

    const session = await createSession(user.id);
    const response = jsonOk({ ok: true });
    return await attachSessionCookie(response, session.token, session.expiresAt, req.headers);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError(error.issues[0]?.message ?? "Invalid payload", 400);
    }

    const status = (error as { status?: number }).status ?? 500;
    return jsonError(error instanceof Error ? error.message : "Password update failed", status);
  }
}

export async function POST(req: NextRequest) {
  try {
    const blocked = await validateMutationRequest(req);
    if (blocked) return blocked;

    const actor = await requireAdmin(req);
    const allowed = await canManageLocalPasswords(actor.id);
    if (!allowed) {
      return jsonError("Only the setup local admin can reset local passwords", 403);
    }

    // Rate limit password resets per actor
    const resetLimit = await enforceRateLimit(`password:reset:${actor.id}`, {
      max: 5,
      windowSec: 300
    });
    if (!resetLimit.allowed) {
      return jsonError(
        `Too many password reset attempts. Retry in ${resetLimit.retryAfterSec}s`,
        429
      );
    }

    const body = resetPasswordSchema.parse(await req.json());

    const targetUser = await prisma.user.findUnique({
      where: { username: body.username },
      select: { id: true, username: true }
    });

    if (!targetUser) {
      return jsonError("User not found", 404);
    }

    const passwordHash = await hashPassword(body.newPassword);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { passwordHash }
      });

      await tx.session.deleteMany({
        where: { userId: targetUser.id }
      });
    });

    await auditLog({ actorUserId: actor.id, action: "password.reset", ipAddress: clientIp(req), meta: { target: targetUser.username } });

    if (targetUser.id === actor.id) {
      const session = await createSession(actor.id);
      const response = NextResponse.json({ ok: true, username: targetUser.username });
      return await attachSessionCookie(response, session.token, session.expiresAt, req.headers);
    }

    return jsonOk({ ok: true, username: targetUser.username });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError(error.issues[0]?.message ?? "Invalid payload", 400);
    }

    const status = (error as { status?: number }).status ?? 500;
    return jsonError(error instanceof Error ? error.message : "Password update failed", status);
  }
}