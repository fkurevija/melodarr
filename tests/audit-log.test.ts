import { beforeEach, describe, expect, it, vi } from "vitest";

const auditLogCreate = vi.fn();

// Mutable trustedProxy so gating can be tested both ways.
const state = vi.hoisted(() => ({ trustedProxy: true }));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    auditLog: {
      create: auditLogCreate
    }
  }
}));

vi.mock("@/lib/env", () => ({
  env: {
    get trustedProxy() {
      return state.trustedProxy;
    }
  }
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

  it("omits meta when absent (SQL NULL)", async () => {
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

describe("getClientIp", () => {
  const req = (headers: Record<string, string>) =>
    new Request("http://localhost/api/test", { headers });

  it("returns null when TRUSTED_PROXY is disabled (ignores XFF)", async () => {
    state.trustedProxy = false;
    const { getClientIp } = await import("../lib/audit/log");
    expect(getClientIp(req({ "x-forwarded-for": "1.2.3.4" }))).toBeNull();
  });

  it("returns the rightmost XFF hop when trusted (proxy-appended real IP)", async () => {
    state.trustedProxy = true;
    const { getClientIp } = await import("../lib/audit/log");
    // Leftmost is client-prependable; rightmost is what the trusted proxy added.
    expect(getClientIp(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.9" }))).toBe(
      "203.0.113.9"
    );
  });

  it("returns the single hop when there is only one", async () => {
    state.trustedProxy = true;
    const { getClientIp } = await import("../lib/audit/log");
    expect(getClientIp(req({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
  });

  it("returns null when the header is absent", async () => {
    state.trustedProxy = true;
    const { getClientIp } = await import("../lib/audit/log");
    expect(getClientIp(req({}))).toBeNull();
  });
});