import { getMusicSnapshot } from "~~/server/utils/pulsar";

/**
 * One Pulsar snapshot for the about page: the account's music stats, recent
 * scrobbles, and the three chart windows behind the section's period switcher.
 * Cached in `getMusicSnapshot` for ten minutes, which is what the header tells
 * the browser and any proxy.
 */
export default defineEventHandler(async (event) => {
  const snapshot = await getMusicSnapshot(event);
  setHeader(event, "cache-control", "public, max-age=300, stale-while-revalidate=600");
  return snapshot;
});
