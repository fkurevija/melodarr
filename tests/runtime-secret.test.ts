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

  it("throws when SESSION_SECRET is not set in development", async () => {
    sessionSecret = undefined;
    getStoredRuntimeFields.mockResolvedValue({
      appUrl: null,
      runtimeSecret: null,
      jellyfinApiKeyEncrypted: null,
      lidarrApiKeyEncrypted: null
    });

    const { getRuntimeSecret } = await import("../lib/runtime/secret");

    await expect(getRuntimeSecret()).rejects.toThrow(
      "SESSION_SECRET is required. Set it in your environment or .env file."
    );
    expect(upsert).not.toHaveBeenCalled();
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
