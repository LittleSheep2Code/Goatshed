import type {
  MusicArtist,
  MusicChart,
  MusicDomain,
  MusicPeriod,
  MusicSnapshot,
  MusicTrack,
} from "~/types/music";
import type { Shelf, ShelfItem, ShelvesSnapshot } from "~/types/shelf";
import { snFetch, snFetchWithTotal } from "~~/server/utils/sn-api";

/**
 * Pulsar client for the about page's music section.
 *
 * One snapshot — stats for the three chart windows, the account's music
 * history, and the live session — is assembled server-side and kept for
 * `CACHE_TTL_MS`. The page renders it with the rest of the SSR output, which is
 * also what lets the reveal observer in `useScrollReveal` find the section on
 * first mount.
 *
 * Pulsar is the media service behind `api.solian.app/pulsar`; the shapes below
 * mirror the public routes FloatLand reads (`/users/{name}/stats`,
 * `/users/{name}/now-playing`, `/users/{name}/history`).
 */

const CACHE_TTL_MS = 10 * 60_000;

/** Chart periods, narrowest first: the page shows them as one switcher. */
const PERIODS: MusicPeriod[] = ["7day", "1month", "overall"];

/** Days back from now for each bounded period. */
const PERIOD_DAYS: Record<Exclude<MusicPeriod, "overall">, number> = {
  "7day": 7,
  "1month": 30,
};

/** Row counts the section's two columns are laid out for, at every size. */
const TOP_TRACKS = 6;
const TOP_ARTISTS = 6;
const RECENT_TRACKS = 6;

/**
 * The history read behind the log. The page only shows `RECENT_TRACKS` of it,
 * but the rest seeds the chart's artwork: aggregate rows carry no catalog id,
 * so the covers are matched back by title and artist.
 */
const HISTORY_TAKE = 50;

/** The collection section holds up to four shelves, four covers each. */
const SHELF_LIMIT = 4;
const SHELF_ITEM_LIMIT = 4;

/** Public Solar Network pages a Pulsar record links back to. */
const ACCOUNT_BASE = "https://solian.app/accounts/";
const SHARE_BASE = "https://solian.app/share/m/";

/** One aggregated row from `/users/{name}/stats`. */
interface PulsarTopEntity {
  name: string;
  subtitle?: string;
  count: number;
  seconds?: number;
  artworkUrl?: string;
}

/** The subset of `MediaStats` the section reads. */
interface PulsarMediaStats {
  totalScrobbles: number;
  totalSeconds: number;
  topItems?: PulsarTopEntity[];
  topCreators?: PulsarTopEntity[];
  domainBreakdown?: Record<string, number>;
  daysActive: number;
  mostActiveDay?: PulsarTopEntity;
}

interface PulsarCatalogItem {
  id: string;
  urn?: string;
  title: string;
  subtitle?: string;
  caption?: string;
  artworkUrl?: string;
}

interface PulsarScrobble {
  id: string;
  catalogId?: string;
  domain: string;
  title: string;
  subtitle?: string;
  caption?: string;
  artworkUrl?: string;
  playedAt?: string;
  catalogItem?: PulsarCatalogItem;
}

interface PulsarSession {
  id: string;
  domain: string;
  title: string;
  subtitle?: string;
  caption?: string;
  artworkUrl?: string;
  startedAt?: string;
  isPaused?: boolean;
  catalogItem?: PulsarCatalogItem;
}

interface PulsarCollectionItem {
  id: string;
  catalogId?: string;
  rating?: number | null;
  status?: string | null;
  note?: string | null;
  catalogItem?: PulsarCatalogItem;
}

interface PulsarShelf {
  id: string;
  domain: string;
  kind: string;
  name: string;
  description?: string | null;
  isPublic: boolean;
  items?: PulsarCollectionItem[];
}

/**
 * The share page for a catalog record. Pulsar resolves both a URN and a UUID
 * on `/share/m/{id}`, and the URN is the stable spelling when the record has
 * one.
 */
function shareUrl(item: PulsarCatalogItem | null | undefined): string | null {
  const id = item?.urn || item?.id;
  return id ? `${SHARE_BASE}${encodeURIComponent(id)}` : null;
}

/** A scrobble or live session, normalised for the page's track rows. */
function toTrack(
  raw: PulsarScrobble | PulsarSession,
  nowPlaying: boolean,
): MusicTrack {
  const item = raw.catalogItem;
  return {
    name: raw.title,
    artist: raw.subtitle || item?.subtitle || "未知艺人",
    album: raw.caption || item?.caption || null,
    url: shareUrl(item),
    art: raw.artworkUrl || item?.artworkUrl || null,
    playcount: null,
    // A live session is not a scrobble: its start time is not a play time.
    playedAt: nowPlaying
      ? null
      : "playedAt" in raw
        ? (raw.playedAt ?? null)
        : (raw.startedAt ?? null),
    nowPlaying,
  };
}

/** Identity the aggregate rows and scrobbles share: title plus artist. */
function trackKey(title: string, subtitle?: string): string {
  return `${title}\u0000${subtitle ?? ""}`;
}

/** One row of the aggregate chart: no catalog id, so no share link. */
function toChartedTrack(
  raw: PulsarTopEntity,
  art: string | null,
): MusicTrack {
  return {
    name: raw.name,
    artist: raw.subtitle || "未知艺人",
    album: null,
    url: null,
    art: art || raw.artworkUrl || null,
    playcount: raw.count,
    playedAt: null,
    nowPlaying: false,
  };
}

function toArtist(raw: PulsarTopEntity): MusicArtist {
  return { name: raw.name, playcount: raw.count };
}

/**
 * Optional half of the snapshot: a call that fails is dropped, not fatal, so a
 * single flaky route cannot blank the whole section.
 */
function optional<T>(request: Promise<T>, label: string): Promise<T | null> {
  return request.catch((error: unknown) => {
    console.warn(`[pulsar] ${label} unavailable:`, error);
    return null;
  });
}

/** Music stats for one chart window; `overall` sends no lower bound. */
function fetchStats(
  event: Parameters<typeof useRuntimeConfig>[0],
  user: string,
  period: MusicPeriod,
): Promise<PulsarMediaStats> {
  const query = new URLSearchParams({ domain: "music" });
  if (period !== "overall") {
    const from = new Date(
      Date.now() - PERIOD_DAYS[period] * 24 * 60 * 60 * 1000,
    );
    query.set("from", from.toISOString());
  }

  return snFetch<PulsarMediaStats>(
    event,
    `/pulsar/users/${encodeURIComponent(user)}/stats?${query}`,
  );
}

/** All domains, for the "media distribution" chips under the log. */
function fetchAllMediaStats(
  event: Parameters<typeof useRuntimeConfig>[0],
  user: string,
): Promise<PulsarMediaStats> {
  return snFetch<PulsarMediaStats>(
    event,
    `/pulsar/users/${encodeURIComponent(user)}/stats`,
  );
}

function chartFrom(
  period: MusicPeriod,
  stats: PulsarMediaStats | null,
  artByTrack: Map<string, string>,
): MusicChart {
  return {
    period,
    tracks: (stats?.topItems ?? [])
      .slice(0, TOP_TRACKS)
      .map((item) =>
        toChartedTrack(
          item,
          artByTrack.get(trackKey(item.name, item.subtitle)) ?? null,
        ),
      ),
    artists: (stats?.topCreators ?? []).slice(0, TOP_ARTISTS).map(toArtist),
  };
}

function domainsFrom(stats: PulsarMediaStats | null): MusicDomain[] {
  return Object.entries(stats?.domainBreakdown ?? {})
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

function toShelfItem(raw: PulsarCollectionItem): ShelfItem {
  const catalog = raw.catalogItem;
  return {
    id: raw.id,
    title: catalog?.title || "未命名",
    subtitle: catalog?.subtitle || null,
    art: catalog?.artworkUrl || null,
    rating: raw.rating ?? null,
    status: raw.status ?? null,
    url: shareUrl(catalog),
  };
}

/** The first note on a shelf, flattened so it can be quoted on one line. */
function noteFrom(
  items: PulsarCollectionItem[],
): { note: string; title: string } | null {
  for (const item of items) {
    const note = item.note?.replace(/\s+/g, " ").trim();
    if (note) return { note, title: item.catalogItem?.title || "未命名" };
  }
  return null;
}

async function collectSnapshot(
  event: Parameters<typeof useRuntimeConfig>[0],
  user: string,
): Promise<MusicSnapshot> {
  const account = encodeURIComponent(user);

  const [overall, sevenDay, oneMonth, recentPage, sessions, allMedia] =
    await Promise.all([
      // The one required call: if this fails, the section has nothing to show.
      fetchStats(event, user, "overall"),
      optional(fetchStats(event, user, "7day"), "stats 7day"),
      optional(fetchStats(event, user, "1month"), "stats 1month"),
      optional(
        snFetchWithTotal<PulsarScrobble[]>(
          event,
          `/pulsar/users/${account}/history?domain=music&take=${HISTORY_TAKE}`,
        ),
        "history",
      ),
      optional(
        snFetch<PulsarSession[]>(
          event,
          `/pulsar/users/${account}/now-playing`,
        ),
        "now-playing",
      ),
      optional(fetchAllMediaStats(event, user), "all-media stats"),
    ]);

  const playing =
    sessions?.find((session) => session.domain === "music") ?? null;
  const nowPlaying = playing ? toTrack(playing, true) : null;
  const history = recentPage?.data ?? [];
  const recent = history
    .slice(0, RECENT_TRACKS)
    .map((scrobble) => toTrack(scrobble, false));

  /*
    Chart rows are aggregates, so they carry no catalog item and usually no
    cover of their own. The history page is already in hand and names the same
    tracks, so its catalog artwork fills those tiles where the windows overlap.
  */
  const artByTrack = new Map<string, string>();
  for (const scrobble of history) {
    const art = scrobble.artworkUrl || scrobble.catalogItem?.artworkUrl;
    if (art) artByTrack.set(trackKey(scrobble.title, scrobble.subtitle), art);
  }

  const statsByPeriod: Record<MusicPeriod, PulsarMediaStats | null> = {
    "7day": sevenDay,
    "1month": oneMonth,
    overall,
  };

  return {
    user: { name: user, url: `${ACCOUNT_BASE}${account}` },
    nowPlaying,
    recent,
    charts: PERIODS.map((period) =>
      chartFrom(period, statsByPeriod[period], artByTrack),
    ),
    // The distribution is a whole-library reading, so it comes from the
    // unfiltered stats call and falls back to the music window when that call
    // is unavailable.
    domains: domainsFrom(allMedia ?? overall),
    stats: {
      scrobbles: overall.totalScrobbles,
      seconds: overall.totalSeconds,
      daysActive: overall.daysActive,
      peakDay: overall.mostActiveDay?.count ?? null,
    },
    updatedAt: new Date().toISOString(),
  };
}

const cache = new Map<string, { value: MusicSnapshot; at: number }>();
const inFlight = new Map<string, Promise<MusicSnapshot>>();

/**
 * Snapshot for the configured account, reused for `CACHE_TTL_MS`. Concurrent
 * callers on a cold cache share one fan-out, and a refresh that fails falls
 * back to the stale copy rather than blanking the section.
 */
export async function getMusicSnapshot(
  event: Parameters<typeof useRuntimeConfig>[0],
): Promise<MusicSnapshot> {
  const { pulsarUser } = useRuntimeConfig(event).public;
  const user = pulsarUser || "littlesheep";
  const cached = cache.get(user);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;

  let pending = inFlight.get(user);
  if (!pending) {
    pending = collectSnapshot(event, user)
      .then((value) => {
        cache.set(user, { value, at: Date.now() });
        return value;
      })
      .finally(() => inFlight.delete(user));
    inFlight.set(user, pending);
  }

  try {
    return await pending;
  } catch (error) {
    if (cached) {
      console.warn("[pulsar] refresh failed, serving the cached snapshot:", error);
      return cached.value;
    }
    throw error;
  }
}

async function collectShelves(
  event: Parameters<typeof useRuntimeConfig>[0],
  user: string,
): Promise<ShelvesSnapshot> {
  const account = encodeURIComponent(user);
  const shelves = await snFetch<PulsarShelf[]>(
    event,
    `/pulsar/users/${account}/shelves`,
  );

  return {
    user: { name: user, url: `${ACCOUNT_BASE}${account}` },
    shelves: shelves
      .filter((shelf) => shelf.isPublic && (shelf.items?.length ?? 0) > 0)
      // A shelf with more entries is the better first impression.
      .sort((a, b) => (b.items?.length ?? 0) - (a.items?.length ?? 0))
      .slice(0, SHELF_LIMIT)
      .map((shelf): Shelf => {
        const items = shelf.items ?? [];
        const quoted = noteFrom(items);
        return {
          id: shelf.id,
          domain: shelf.domain,
          kind: shelf.kind,
          name: shelf.name,
          description: shelf.description || null,
          total: items.length,
          items: items.slice(0, SHELF_ITEM_LIMIT).map(toShelfItem),
          note: quoted?.note ?? null,
          noteTitle: quoted?.title ?? null,
        };
      }),
    updatedAt: new Date().toISOString(),
  };
}

const shelvesCache = new Map<string, { value: ShelvesSnapshot; at: number }>();
const shelvesInFlight = new Map<string, Promise<ShelvesSnapshot>>();

/**
 * Public shelves for the configured account, cached beside the music snapshot.
 * A failed refresh keeps the last good copy rather than dropping the section.
 */
export async function getShelvesSnapshot(
  event: Parameters<typeof useRuntimeConfig>[0],
): Promise<ShelvesSnapshot> {
  const { pulsarUser } = useRuntimeConfig(event).public;
  const user = pulsarUser || "littlesheep";
  const cached = shelvesCache.get(user);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value;

  let pending = shelvesInFlight.get(user);
  if (!pending) {
    pending = collectShelves(event, user)
      .then((value) => {
        shelvesCache.set(user, { value, at: Date.now() });
        return value;
      })
      .finally(() => shelvesInFlight.delete(user));
    shelvesInFlight.set(user, pending);
  }

  try {
    return await pending;
  } catch (error) {
    if (cached) {
      console.warn(
        "[pulsar] shelves refresh failed, serving the cached snapshot:",
        error,
      );
      return cached.value;
    }
    throw error;
  }
}
