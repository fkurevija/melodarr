import { prisma } from "@/lib/db/prisma";
import { env, isProduction } from "@/lib/env";

const DEFAULT_APP_URL = "http://localhost:3000";

type StoredRuntimeFields = {
  appUrl: string | null;
  runtimeSecret: string | null;
  jellyfinApiKeyEncrypted: string | null;
  lidarrApiKeyEncrypted: string | null;
};

export const ensureAppConfig = async () => {
  return prisma.appConfig.upsert({
    where: { id: 1 },
    update: {},
    create: { id: 1 }
  });
};

export const getStoredRuntimeFields = async () => {
  const stored = await prisma.appConfig.findUnique({
    where: { id: 1 },
    select: {
      appUrl: true,
      runtimeSecret: true,
      jellyfinApiKeyEncrypted: true,
      lidarrApiKeyEncrypted: true
    }
  });

  return stored ?? {
    appUrl: null,
    runtimeSecret: null,
    jellyfinApiKeyEncrypted: null,
    lidarrApiKeyEncrypted: null
  } satisfies StoredRuntimeFields;
};

export const getEffectiveAppUrl = async (): Promise<string> => {
  const stored = await getStoredRuntimeFields();
  if (stored.appUrl?.trim()) {
    return stored.appUrl.trim();
  }

  if (env.appUrl?.trim()) {
    return env.appUrl.trim();
  }

  if (isProduction) {
    // Fail fast in production rather than falling back to localhost, which
    // would weaken CSRF origin validation and HTTPS detection.
    throw new Error(
      "APP_URL is required in production. Set APP_URL or store it via /api/settings."
    );
  }

  return DEFAULT_APP_URL;
};
