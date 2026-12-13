/**
 * Shapes for the Pulsar shelves behind the about page's collection section.
 * `server/utils/pulsar.ts` normalises Pulsar's collection records into these,
 * so the page only ever renders a shelf, its covers, and the one note it
 * quotes back.
 */

/** One catalog entry on a shelf, with the reader's own rating and note. */
export interface ShelfItem {
  id: string;
  title: string;
  /** Author, artist, studio — whatever Pulsar carries as the subtitle. */
  subtitle: string | null;
  art: string | null;
  /** The reader's score, on Pulsar's 1–10 scale; null when unrated. */
  rating: number | null;
  /** Pulsar's collection status, e.g. `completed` or `watching`. */
  status: string | null;
  /** Pulsar's share page for the catalog entry, absent when it has no id. */
  url: string | null;
}

export interface Shelf {
  id: string;
  /** Media domain: book, literature, anime, gaming, … */
  domain: string;
  kind: string;
  name: string;
  description: string | null;
  /** Every item on the shelf, not only the covers sent to the page. */
  total: number;
  items: ShelfItem[];
  /** One short note from the shelf, flattened to a single line. */
  note: string | null;
  /** The work that note belongs to. */
  noteTitle: string | null;
}

export interface ShelvesSnapshot {
  user: { name: string; url: string };
  shelves: Shelf[];
  /** ISO timestamp this snapshot was assembled, not when Pulsar answered. */
  updatedAt: string;
}
