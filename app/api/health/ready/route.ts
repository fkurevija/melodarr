import { prisma } from "@/lib/db/prisma";
import { redis } from "@/lib/db/redis";
import { jsonError, jsonOk } from "@/lib/http";
import { getRuntimeConfig } from "@/lib/settings/store";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;

    if (redis) {
      await redis.connect().catch(() => undefined);
      await redis.ping();
    }

    const config = await getRuntimeConfig();
    const hasJellyfin = Boolean(config.jellyfinUrl && config.jellyfinApiKey);
    const hasLidarr = Boolean(config.lidarrUrl && config.lidarrApiKey);

    if (!hasJellyfin || !hasLidarr) {
      return jsonError("Service not ready", 503);
    }

    return jsonOk({ status: "ready" });
  } catch (error) {
    // Log the real cause server-side; return a generic message so the
    // unauthenticated readiness endpoint never leaks internal error details.
    console.error("[health/ready] readiness check failed:", error);
    return jsonError("Not ready", 503);
  }
}