import { beforeEach, describe, expect, it, vi } from "vitest";

const getStoredRuntimeFields = vi.fn();
const upsert = vi.fn();

let sessionSecret: string | undefined;

vi.mock("@/lib/runtime/app-config", () => ({
  getStoredRuntimeFields,
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    appConfig: {
      upsert,
    },
  },
}));

vi.mock("@/lib/env", () => ({
  env: {
    get sessionSecret() {
      return sessionSecret;
    },
  },
  isProduction: false,
}));

describe("runtime secret", () => {
  beforeEach(() => {
    sessionSecret = undefined;
    vi.clearAllMocks();
    vi.resetModules();
    getStoredRuntimeFields.mockResolvedValue({
      appUrl: null,
      runtimeSecret: null,
      jellyfinApiKeyEncrypted: null,
      lidarrApiKeyEncrypted: null,
    });
    upsert.mockResolvedValue({});
  });

  it("uses SESSION_SECRET without persisting it", async () => {
    sessionSecret = " env-session-secret ";

    const { getRuntimeSecret } = await import("../lib/runtime/secret");

    await expect(getRuntimeSecret()).resolves.toBe("env-session-secret");
    await expect(getRuntimeSecret()).resolves.toBe("env-session-secret");
    expect(getStoredRuntimeFields).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it("generates and stores a runtime secret in development when no env secret is set", async () => {
    sessionSecret = undefined;
    getStoredRuntimeFields.mockResolvedValue({
      appUrl: null,
      runtimeSecret: null,
      jellyfinApiKeyEncrypted: null,
      lidarrApiKeyEncrypted: null,
    });

    const { getRuntimeSecret } = await import("../lib/runtime/secret");
    const secret = await getRuntimeSecret();

    expect(secret).toMatch(/^[0-9a-f]{128}$/);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { runtimeSecret: secret },
        create: { id: 1, runtimeSecret: secret },
      })
    );
  });

  it("uses SESSION_SECRET without overwriting an existing stored runtime secret", async () => {
    sessionSecret = " env-session-secret ";
    getStoredRuntimeFields.mockResolvedValue({
      appUrl: null,
      runtimeSecret: "stored-secret",
      jellyfinApiKeyEncrypted: null,
      lidarrApiKeyEncrypted: null,
    });

    const { getRuntimeSecret } = await import("../lib/runtime/secret");

    await expect(getRuntimeSecret()).resolves.toBe("env-session-secret");
    expect(getStoredRuntimeFields).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});
