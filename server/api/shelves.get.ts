import { getShelvesSnapshot } from "~~/server/utils/pulsar";

/**
 * One Pulsar shelves snapshot for the about page: the account's public
 * collections, each cut down to the covers and the single note the section
 * shows. Cached in `getShelvesSnapshot` for ten minutes.
 */
export default defineEventHandler(async (event) => {
  const snapshot = await getShelvesSnapshot(event);
  setHeader(event, "cache-control", "public, max-age=300, stale-while-revalidate=600");
  return snapshot;
});
