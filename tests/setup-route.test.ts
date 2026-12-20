import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";

const { envState } = vi.hoisted(() => ({
  envState: {
    setupToken: " test-setup-token-1234567890" as string | undefined,
    trustedProxy: false,
    production: false,
  },
}));

const isAppInitialized = vi.fn();
const hashPassword = vi.fn();
const attachSessionCookie = vi.fn(async (response: NextResponse) => response);
const createSession = vi.fn();
const getRuntimeSecret = vi.fn();
const enforceRateLimit = vi.fn();
const validateMutationRequest = vi.fn();

type SetupTx = {
  $executeRawUnsafe: ReturnType<typeof vi.fn>;
  user: {
    count: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
  };
};

const tx: SetupTx = {
  $executeRawUnsafe: vi.fn(),
  user: {
    count: vi.fn(),
    create: vi.fn(),
  },
};

const prisma = {
  $transaction: vi.fn((callback: (tx: SetupTx) => Promise<unknown>) => callback(tx)),
};

vi.mock("@/lib/app-state", () => ({ isAppInitialized }));
vi.mock("@/lib/auth/password", () => ({ hashPassword }));
vi.mock("@/lib/auth/session", () => ({ attachSessionCookie, createSession }));
vi.mock("@/lib/env", () => ({
  env: envState,
  get isProduction() {
    return envState.production;
  },
}));
vi.mock("@/lib/rate-limit/simple", () => ({ enforceRateLimit }));
vi.mock("@/lib/db/prisma", () => ({ prisma }));
vi.mock("@/lib/http/mutation-guard", () => ({ validateMutationRequest }));
vi.mock("@/lib/runtime/secret", () => ({ getRuntimeSecret }));

const setupRequest = (body: Record<string, unknown>, headers: Record<string, string> = {}) =>
  new NextRequest("http://localhost:3000/api/setup", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });

const validBody = {
  username: "admin",
  password: "correct horse battery staple",
  setupToken: " test-setup-token-1234567890",
};

describe("POST /api/setup", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    envState.setupToken = " test-setup-token-1234567890";
    envState.trustedProxy = false;
    envState.production = false;
    isAppInitialized.mockResolvedValue(false);
    hashPassword.mockResolvedValue("password-hash");
    attachSessionCookie.mockImplementation(async (response: NextResponse) => response);
    createSession.mockResolvedValue({ token: "session-token", expiresAt: new Date(0) });
    getRuntimeSecret.mockResolvedValue("runtime-secret");
    enforceRateLimit.mockResolvedValue({ allowed: true, remaining: 9, retryAfterSec: 900 });
    validateMutationRequest.mockResolvedValue(null);
    tx.$executeRawUnsafe.mockResolvedValue(1);
    tx.user.count.mockResolvedValue(0);
    tx.user.create.mockResolvedValue({ id: "user-1" });
  });

  it("rejects an invalid setup token without creating a user", async () => {
    const { POST } = await import("../app/api/setup/route");
    const response = await POST(
      setupRequest({ ...validBody, setupToken: " wrong-token-00000000000000000000" })
    );
    const payload = await response.json();

    expect(response.status).toBe(403);
    expect(payload).toEqual({ error: "Invalid setup token" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(hashPassword).not.toHaveBeenCalled();
  });

  it("requires a setup token in production", async () => {
    envState.production = true;
    envState.setupToken = undefined;

    const { POST } = await import("../app/api/setup/route");
    const response = await POST(setupRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload).toEqual({ error: "Setup token is not configured" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects setup when already initialized", async () => {
    isAppInitialized.mockResolvedValue(true);

    const { POST } = await import("../app/api/setup/route");
    const response = await POST(setupRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(409);
    expect(payload).toEqual({ error: "Setup has already been completed" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("locks the user table before creating the first admin", async () => {
    const { POST } = await import("../app/api/setup/route");
    const response = await POST(setupRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toEqual({ ok: true });
    expect(tx.$executeRawUnsafe).toHaveBeenCalledWith(
      'LOCK TABLE "User" IN EXCLUSIVE MODE'
    );
    expect(tx.user.count).toHaveBeenCalledTimes(1);
    expect(tx.user.create).toHaveBeenCalledWith({
      data: {
        username: "admin",
        passwordHash: "password-hash",
        role: Role.ADMIN,
      },
    });
    expect(tx.$executeRawUnsafe.mock.invocationCallOrder[0]).toBeLessThan(
      tx.user.create.mock.invocationCallOrder[0]
    );
    expect(attachSessionCookie).toHaveBeenCalledTimes(1);
  });

  it("rate limits setup attempts per client ip", async () => {
    enforceRateLimit.mockResolvedValue({ allowed: false, remaining: 0, retryAfterSec: 120 });

    const { POST } = await import("../app/api/setup/route");
    const response = await POST(setupRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(429);
    expect(payload).toEqual({ error: "Too many setup attempts. Try again later." });
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("ignores forwarding headers from clients when not behind a trusted proxy", async () => {
    const keys: string[] = [];
    enforceRateLimit.mockImplementation(async (key) => {
      keys.push(key);
      return { allowed: true, remaining: 9, retryAfterSec: 900 };
    });

    const { POST } = await import("../app/api/setup/route");
    for (let index = 0; index < 5; index += 1) {
      await POST(
        setupRequest(
          { ...validBody, setupToken: " wrong-token-00000000000000000000" },
          {
            "X-Real-IP": `10.0.0.${index}`,
            "X-Forwarded-For": `203.0.113.${index}`
          }
        )
      );
    }

    expect(keys).toEqual(Array.from({ length: 5 }, () => "setup:ip:null"));
  });

  it("uses X-Forwarded-For when behind a trusted proxy", async () => {
    envState.trustedProxy = true;
    const { POST } = await import("../app/api/setup/route");
    await POST(
      setupRequest(validBody, {
        "X-Forwarded-For": "203.0.113.9, 10.0.0.1",
        "X-Real-IP": "10.0.0.2"
      })
    );

    // rightmost hop is what the trusted proxy appended (spoof-resistant)
        expect(enforceRateLimit).toHaveBeenCalledWith("setup:ip:10.0.0.1", {
          max: 10,
          windowSec: 900
        });
  });

  it("rejects a configured setup token shorter than 16 characters", async () => {
    envState.setupToken = "short";
    const { POST } = await import("../app/api/setup/route");
    const response = await POST(setupRequest(validBody));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(payload).toEqual({ error: "Setup token must be at least 16 characters" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

});
