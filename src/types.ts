export type SourceName = 'dice' | 'ra';

export interface SourceRef {
  source: SourceName;
  id: string;
  url: string;
}

/** One event, normalised across sources. This is the contract the digest skill reads. */
export interface Event {
  /** `<source>:<id>` of the primary listing. */
  id: string;
  sources: SourceRef[];
  title: string;
  /** Start time as the source gave it (Dice carries an offset; RA is local time in the city). */
  start: string;
  end: string | null;
  /** Local calendar date in the configured city, YYYY-MM-DD. All window filtering uses this. */
  date: string;
  venue: {
    name: string;
    address: string | null;
    lat: number | null;
    lng: number | null;
  };
  /** Name of the matching entry in `venues` in doorman.config.json, if any. */
  venueOfInterest: string | null;
  artists: string[];
  /** Source tags and genres, lower-cased: "gig", "dj", "techno"… */
  tags: string[];
  /** Cheapest ticket in major units (pounds), null if unknown. 0 means free. */
  priceFrom: number | null;
  status: string | null;
  description: string | null;
  /** RA "attending" count, a rough popularity signal. */
  attending: number | null;
  /** When the listing was announced, if the source says. */
  announced: string | null;
  /** Artists from data/taste.json found in the lineup or title. */
  tasteMatches: string[];
  /** Date this event was first seen by a doorman run. */
  firstSeen: string;
  /** First seen on this run (never true on the very first run). */
  isNew: boolean;
}

export interface VenueConfig {
  name: string;
  /** Dice venue slug, e.g. "the-shacklewell-arms-z82z". Find with `doorman venues find`. */
  dice?: string;
  aliases?: string[];
}

export interface Config {
  city: {
    /** Display name, as Dice spells it on venue pages: "London", "Manchester"… */
    name: string;
    /** City slug in Dice browse URLs: dice.fm/browse/<slug>/music/gig */
    dice: string;
    /** IANA timezone used to decide which calendar day an event falls on. */
    timezone: string;
  };
  /** The digest covers today plus this many days. */
  windowDays: number;
  /** How far ahead to keep events at venues of interest (for "just announced"). */
  lookaheadDays: number;
  venues: VenueConfig[];
  sources: {
    dice: { enabled: boolean; browse: string[]; enrich: boolean; maxEnrich: number };
    /** areaId is RA's id for the city (13 is London); it's in the URL RA's site requests. */
    ra: { enabled: boolean; areaId: number; maxPages: number };
  };
  spotify: { clientId: string; redirectPort: number };
}

export interface Snapshot {
  generatedAt: string;
  window: { from: string; to: string };
  lookaheadTo: string;
  counts: Record<string, number>;
  warnings: string[];
  events: Event[];
}

export interface TasteArtist {
  name: string;
  id: string;
  /** Where the signal came from: "top:short_term", "top:long_term", "followed"… */
  signals: string[];
}

export interface Taste {
  syncedAt: string;
  artists: TasteArtist[];
}
