import { RequestStatus } from "@prisma/client";
import { NextRequest } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { jsonError, jsonOk } from "@/lib/http";
import { validateMutationRequest } from "@/lib/http/mutation-guard";
import { approvePendingRequest, deleteRequestFromLidarr } from "@/lib/requests/service";
import { auditLog, getClientIp } from "@/lib/audit/log";

const updateSchema = z.object({
  action: z.enum(["approve", "reject", "deleteFromLidarr"])
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const blocked = await validateMutationRequest(req);
    if (blocked) return blocked;

    const actor = await requireAdmin(req);
    const { id } = await context.params;
    const body = updateSchema.parse(await req.json());
    const ip = getClientIp(req);

    if (body.action === "reject") {
      const request = await prisma.request.update({
        where: { id },
        data: {
          status: RequestStatus.REJECTED
        }
      });

      await auditLog({ actorUserId: actor.id, action: "request.reject", ipAddress: ip, meta: { requestId: id, provider: request.provider } });

      return jsonOk({ request });
    }

    if (body.action === "deleteFromLidarr") {
      const existing = await prisma.request.findUnique({ where: { id }, select: { provider: true } });
      await deleteRequestFromLidarr(id);

      await auditLog({ actorUserId: actor.id, action: "request.delete", ipAddress: ip, meta: { requestId: id, provider: existing?.provider } });

      return jsonOk({ success: true });
    }

    const request = await approvePendingRequest(id);
    await auditLog({ actorUserId: actor.id, action: "request.approve", ipAddress: ip, meta: { requestId: id, provider: request.provider } });

    return jsonOk({ request });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError(error.issues[0]?.message ?? "Invalid payload", 400);
    }

    const status = (error as { status?: number }).status ?? 500;
    return jsonError(error instanceof Error ? error.message : "Failed to update request", status);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const blocked = await validateMutationRequest(req);
    if (blocked) return blocked;

    const actor = await requireAdmin(req);
    const { id } = await context.params;
    const ip = getClientIp(req);

    const existing = await prisma.request.findUnique({
      where: { id },
      select: { provider: true }
    });

    // Delete the request
    await prisma.request.delete({
      where: { id }
    });

    await auditLog({ actorUserId: actor.id, action: "request.delete", ipAddress: ip, meta: { requestId: id, provider: existing?.provider } });

    return jsonOk({ success: true });
  } catch (error) {
    const status = (error as { status?: number }).status ?? 500;
    return jsonError(error instanceof Error ? error.message : "Failed to delete request", status);
  }
}