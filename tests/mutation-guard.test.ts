import { beforeEach, describe, expect, it, vi } from "vitest";

import { validateMutationRequest } from "../lib/http/mutation-guard";
import { getEffectiveAppUrl } from "@/lib/runtime/app-config";

const { trustedProxyState, productionState } = vi.hoisted(() => ({
  trustedProxyState: { value: false },
  productionState: { value: false }
}));

vi.mock("@/lib/env", () => ({
  env: {
    get trustedProxy() {
      return trustedProxyState.value;
    }
  },
  get isProduction() {
    return productionState.value;
  }
}));

vi.mock("@/lib/runtime/app-config", () => ({
  getEffectiveAppUrl: vi.fn(async () => "https://melodarr.example.com")
}));

beforeEach(() => {
  trustedProxyState.value = false;
  productionState.value = false;
});

const request = (input: { method: string; headers?: Record<string, string> }) => ({
  method: input.method,
  headers: new Headers(input.headers),
  url: "https://melodarr.example.com/api/test"
});

describe("validateMutationRequest", () => {
  it("fails fast (503) on non-bootstrap mutations when APP_URL is unset/invalid in production", async () => {
    productionState.value = true;
    vi.mocked(getEffectiveAppUrl).mockRejectedValueOnce(new Error("APP_URL required"));

    const res = await validateMutationRequest({
      ...request({
        method: "POST",
        headers: { origin: "https://melodarr.example.com", "sec-fetch-site": "same-origin" }
      }),
      url: "https://proxy.example.com/api/requests"
    });

    expect(res?.status).toBe(503);
  });

  it("allows the setup bootstrap route when APP_URL is unset in production (via request-origin CSRF)", async () => {
    productionState.value = true;
    vi.mocked(getEffectiveAppUrl).mockRejectedValueOnce(new Error("APP_URL required"));

    const res = await validateMutationRequest({
      ...request({
        method: "POST",
        headers: { origin: "https://proxy.example.com", "sec-fetch-site": "same-origin" }
      }),
      url: "https://proxy.example.com/api/setup"
    });

    expect(res).toBeNull();
  });

  it("allows safe methods", async () => {
    await expect(validateMutationRequest(request({ method: "GET" }))).resolves.toBeNull();
  });

  it("allows same-origin browser mutations", async () => {
    await expect(
      validateMutationRequest(request({
        method: "POST",
        headers: {
          origin: "https://melodarr.example.com",
          "sec-fetch-site": "same-origin"
        }
      }))
    ).resolves.toBeNull();
  });

  it("allows mutations from the request URL origin when app URL differs", async () => {
    await expect(
      validateMutationRequest({
        ...request({
          method: "POST",
          headers: {
            origin: "http://localhost:30000",
            "sec-fetch-site": "same-origin"
          }
        }),
        url: "http://localhost:30000/api/setup"
      })
    ).resolves.toBeNull();
  });

  it("allows same-origin mutations through forwarded proxy headers", async () => {
    trustedProxyState.value = true;
    vi.mocked(getEffectiveAppUrl).mockResolvedValueOnce("https://configured.example.com");

    await expect(
      validateMutationRequest({
        method: "POST",
        headers: new Headers({
          host: "localhost:3000",
          origin: "https://music.example.com",
          "sec-fetch-site": "same-origin",
          "x-forwarded-host": "music.example.com",
          "x-forwarded-proto": "https"
        }),
        url: "http://localhost:3000/api/auth/logout"
      })
    ).resolves.toBeNull();
  });

  it("allows forwarded hosts when the request origin provides the protocol", async () => {
    trustedProxyState.value = true;
    vi.mocked(getEffectiveAppUrl).mockResolvedValueOnce("https://configured.example.com");

    await expect(
      validateMutationRequest({
        method: "POST",
        headers: new Headers({
          origin: "https://music.example.com",
          "sec-fetch-site": "same-origin",
          "x-forwarded-host": "music.example.com"
        }),
        url: "http://localhost:3000/api/auth/logout"
      })
    ).resolves.toBeNull();
  });

  it("allows proxy header lists by using the first forwarded origin values", async () => {
    trustedProxyState.value = true;
    vi.mocked(getEffectiveAppUrl).mockResolvedValueOnce("https://configured.example.com");

    await expect(
      validateMutationRequest({
        method: "POST",
        headers: new Headers({
          host: "internal:3000, public.example.com",
          origin: "https://public.example.com",
          "sec-fetch-site": "same-origin",
          "x-forwarded-host": "public.example.com, internal:3000",
          "x-forwarded-proto": "HTTPS, http"
        }),
        url: "http://internal:3000/api/auth/logout"
      })
    ).resolves.toBeNull();
  });

  it("allows non-browser clients that omit origin and fetch metadata", async () => {
    await expect(validateMutationRequest(request({ method: "PATCH" }))).resolves.toBeNull();
  });

  it("rejects explicit cross-site browser mutations", async () => {
    const response = await validateMutationRequest(request({
      method: "DELETE",
      headers: { "sec-fetch-site": "cross-site" }
    }));

    expect(response?.status).toBe(403);
  });

  it("rejects mismatched origins", async () => {
    const response = await validateMutationRequest(request({
      method: "PUT",
      headers: { origin: "https://evil.example.com" }
    }));

    expect(response?.status).toBe(403);
  });

  it("rejects origin mismatches when the request URL is invalid", async () => {
    const response = await validateMutationRequest({
      ...request({
        method: "POST",
        headers: {
          origin: "http://localhost:30000",
          "sec-fetch-site": "same-origin"
        }
      }),
      url: "not-a-url"
    });

    expect(response?.status).toBe(403);
  });
});