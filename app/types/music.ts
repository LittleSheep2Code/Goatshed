/**
 * Shapes for the Pulsar snapshot behind the about page's music section.
 * Everything is already normalised by `server/utils/pulsar.ts`: Pulsar's
 * snake_case wire keys are camelCased by `snFetch`, and the page never sees the
 * raw catalog/session records.
 */

/** One scrobble, or the track Pulsar reports as playing right now. */
export interface MusicTrack {
  name: string;
  artist: string;
  /** Album name from the catalog item's caption, absent when Pulsar has none. */
  album: string | null;
  /** Pulsar's share page for the media, absent for aggregate chart rows. */
  url: string | null;
  /** Cover artwork, or null when the client that scrobbled it sent none. */
  art: string | null;
  /** Plays over the chart's period; null on the recent list, which does not count. */
  playcount: number | null;
  /** ISO timestamp of the scrobble; null while the track is still playing. */
  playedAt: string | null;
  /** True only for the one session Pulsar reports as active right now. */
  nowPlaying: boolean;
}

export interface MusicArtist {
  name: string;
  playcount: number;
}

/** A media domain Pulsar tracks, e.g. music, gaming or coding. */
export interface MusicDomain {
  name: string;
  /** How many scrobbles the account has in that domain. */
  count: number;
}

/** The three windows the section's period switcher offers. */
export type MusicPeriod = "7day" | "1month" | "overall";

export interface MusicChart {
  period: MusicPeriod;
  tracks: MusicTrack[];
  artists: MusicArtist[];
}

export interface MusicStats {
  /** Lifetime scrobbles in the music domain. */
  scrobbles: number;
  /** Total listened seconds in the music domain. */
  seconds: number;
  /** Days with at least one scrobble. */
  daysActive: number;
  /** Scrobbles on the busiest day, null when Pulsar omits the day. */
  peakDay: number | null;
}

export interface MusicSnapshot {
  user: { name: string; url: string };
  /** Null between tracks; the page falls back to the newest scrobble. */
  nowPlaying: MusicTrack | null;
  recent: MusicTrack[];
  /** One entry per `MusicPeriod`, charted ahead of time so switching costs no request. */
  charts: MusicChart[];
  /** Every domain the account scrobbles, largest first. */
  domains: MusicDomain[];
  stats: MusicStats;
  /** ISO timestamp this snapshot was assembled, not when Pulsar answered. */
  updatedAt: string;
}
