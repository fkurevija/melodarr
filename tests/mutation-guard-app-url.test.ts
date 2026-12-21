import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  isProduction: false,
  trustedProxy: false,
  appUrl: "https://melodarr.example.com" as string | undefined
}));

vi.mock("@/lib/env", () => ({
  env: {
    get trustedProxy() {
      return state.trustedProxy;
    }
  },
  get isProduction() {
    return state.isProduction;
  }
}));

vi.mock("@/lib/runtime/app-config", () => ({
  getEffectiveAppUrl: async () => {
    if (state.isProduction && !state.appUrl) {
      throw new Error("APP_URL is required in production");
    }
    return state.appUrl ?? "http://localhost:3000";
  }
}));

const makeReq = (method: string, url: string, origin: string, extra: Record<string, string> = {}) =>
  new Request(url, { method, headers: { origin, ...extra } });

describe("validateMutationRequest APP_URL fail-fast", () => {
  beforeEach(() => {
    state.isProduction = true;
    state.trustedProxy = false;
    state.appUrl = "https://melodarr.example.com";
  });

  it("returns 503 for non-bootstrap mutations when APP_URL is unset in production", async () => {
    state.appUrl = undefined;
    const { validateMutationRequest } = await import("../lib/http/mutation-guard");
    const res = await validateMutationRequest(
      makeReq("POST", "http://localhost/api/requests", "http://localhost")
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(503);
  });

  it("allows the settings bootstrap route when APP_URL is unset", async () => {
    state.appUrl = undefined;
    const { validateMutationRequest } = await import("../lib/http/mutation-guard");
    const res = await validateMutationRequest(
      makeReq("POST", "http://localhost/api/settings", "http://localhost")
    );
    expect(res).toBeNull();
  });

  it("allows the login bootstrap route when APP_URL is unset", async () => {
    state.appUrl = undefined;
    const { validateMutationRequest } = await import("../lib/http/mutation-guard");
    const res = await validateMutationRequest(
      makeReq("POST", "http://localhost/api/auth/login", "http://localhost")
    );
    expect(res).toBeNull();
  });

  it("allows non-bootstrap mutations when APP_URL is set", async () => {
    state.appUrl = "https://melodarr.example.com";
    const { validateMutationRequest } = await import("../lib/http/mutation-guard");
    const res = await validateMutationRequest(
      makeReq("POST", "http://localhost/api/requests", "http://localhost")
    );
    expect(res).toBeNull();
  });

  it("rejects cross-site mutations regardless of APP_URL", async () => {
    state.appUrl = undefined;
    const { validateMutationRequest } = await import("../lib/http/mutation-guard");
    const res = await validateMutationRequest(
      makeReq("POST", "http://localhost/api/requests", "http://localhost", {
        "sec-fetch-site": "cross-site"
      })
    );
    expect(res!.status).toBe(403);
  });
});