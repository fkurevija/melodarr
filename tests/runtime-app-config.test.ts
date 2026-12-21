import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const upsert = vi.fn();

// Mutable state so individual tests can flip production mode / APP_URL.
const state = vi.hoisted(() => ({
  isProduction: false,
  appUrl: undefined as string | undefined
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    appConfig: {
      findUnique,
      upsert
    }
  }
}));

vi.mock("@/lib/env", () => ({
  env: {
    get appUrl() {
      return state.appUrl;
    }
  },
  get isProduction() {
    return state.isProduction;
  }
}));

const storedNulls = {
  appUrl: null,
  runtimeSecret: null,
  jellyfinApiKeyEncrypted: null,
  lidarrApiKeyEncrypted: null
};

describe("runtime app config", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.isProduction = false;
    state.appUrl = undefined;
  });

  it("returns empty stored runtime fields when app config has not been created", async () => {
    findUnique.mockResolvedValue(null);

    const { getStoredRuntimeFields } = await import("../lib/runtime/app-config");
    const result = await getStoredRuntimeFields();

    expect(result).toEqual(storedNulls);
    expect(upsert).not.toHaveBeenCalled();
  });

  it("falls back to localhost app url without writing config in development", async () => {
    findUnique.mockResolvedValue(storedNulls);

    const { getEffectiveAppUrl } = await import("../lib/runtime/app-config");
    const result = await getEffectiveAppUrl();

    expect(result).toBe("http://localhost:3000");
    expect(upsert).not.toHaveBeenCalled();
  });

  it("throws in production when APP_URL is unset (no localhost fallback)", async () => {
    state.isProduction = true;
    findUnique.mockResolvedValue(storedNulls);

    const { getEffectiveAppUrl } = await import("../lib/runtime/app-config");
    await expect(getEffectiveAppUrl()).rejects.toThrow(/APP_URL is required in production/);
  });

  it("uses APP_URL in production when set", async () => {
    state.isProduction = true;
    state.appUrl = "https://melodarr.example.com";
    findUnique.mockResolvedValue(storedNulls);

    const { getEffectiveAppUrl } = await import("../lib/runtime/app-config");
    const result = await getEffectiveAppUrl();

    expect(result).toBe("https://melodarr.example.com");
  });
});