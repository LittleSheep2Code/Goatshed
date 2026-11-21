import type { PublisherStats } from "~/types/publisher";
import { snFetch } from "~~/server/utils/sn-api";

interface CachedStats {
  data: PublisherStats;
  cachedAt: number;
}

const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

export default defineEventHandler(async (event) => {
  const name = getRouterParam(event, "name");
  if (!name) {
    throw createError({ statusCode: 400, statusMessage: "Missing publisher name" });
  }

  const storage = useStorage("data");
  const cacheKey = `publishers:stats:${name}`;
  const cached = await storage.getItem<CachedStats>(cacheKey);

  if (
    cached &&
    typeof cached === "object" &&
    Date.now() - cached.cachedAt <= CACHE_TTL
  ) {
    return cached.data;
  }

  const data = await snFetch<PublisherStats>(
    event,
    `/sphere/publishers/${encodeURIComponent(name)}/content-stats`,
  );

  await storage.setItem(cacheKey, {
    data,
    cachedAt: Date.now(),
  });

  return data;
});
