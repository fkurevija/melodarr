import { beforeEach, describe, expect, it, vi } from "vitest";

const getStoredRuntimeFields = vi.fn();
const upsert = vi.fn();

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
    sessionSecret: undefined,
  },
  isProduction: true,
}));

describe("runtime secret in production", () => {
  beforeEach(() => {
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

  it("requires SESSION_SECRET instead of generating or persisting a fallback", async () => {
    const { getRuntimeSecret } = await import("../lib/runtime/secret");

    await expect(getRuntimeSecret()).rejects.toThrow(
      "SESSION_SECRET is required in production"
    );
    expect(getStoredRuntimeFields).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});
