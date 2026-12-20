import { beforeEach, describe, expect, it, vi } from "vitest";

const auditLogCreate = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    auditLog: {
      create: auditLogCreate
    }
  }
}));

vi.mock("@/lib/env", () => ({
  env: { trustedProxy: true }
}));

describe("audit log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("writes actor, action, IP and meta", async () => {
    auditLogCreate.mockResolvedValue({ id: "log-1" });
    const { auditLog } = await import("../lib/audit/log");

    await auditLog({
      actorUserId: "user-1",
      action: "settings.update",
      ipAddress: "10.0.0.5",
      meta: { changedFields: ["appUrl"] }
    });

    expect(auditLogCreate).toHaveBeenCalledWith({
      data: {
        actorUserId: "user-1",
        action: "settings.update",
        ipAddress: "10.0.0.5",
        meta: { changedFields: ["appUrl"] }
      }
    });
  });

  it("omits meta when absent (JSON null handled as SQL NULL)", async () => {
    auditLogCreate.mockResolvedValue({ id: "log-2" });
    const { auditLog } = await import("../lib/audit/log");

    await auditLog({ actorUserId: "user-1", action: "request.create" });

    const data = auditLogCreate.mock.calls[0][0].data;
    expect(data).not.toHaveProperty("meta");
    expect(data.ipAddress).toBeNull();
  });

  it("does not throw when the database write fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    auditLogCreate.mockRejectedValue(new Error("db down"));
    const { auditLog } = await import("../lib/audit/log");

    await expect(
      auditLog({ actorUserId: "user-1", action: "request.delete" })
    ).resolves.toBeUndefined();

    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});