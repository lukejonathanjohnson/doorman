// Dice has no public discovery API. Its pages are server-rendered by Next.js and
// carry their data as JSON in a <script id="__NEXT_DATA__"> tag, which is what we
// read. Venue pages list ~30 upcoming events; browse pages list only the ~19
// soonest (further pages load through /api/, which robots.txt disallows, so we
// don't). Dice is therefore a per-venue source here, not a city-wide one.
import { get } from '../http.ts';
import { localDate, uniq } from '../util.ts';
import type { Event, VenueConfig } from '../types.ts';

const BASE = 'https://dice.fm';

function nextData(html: string, url: string): any {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`no __NEXT_DATA__ in ${url} (page layout changed, or blocked)`);
  return JSON.parse(m[1]!).props.pageProps;
}

interface VenueGeo {
  lat: number | null;
  lng: number | null;
}

function toEvent(raw: any, geo: VenueGeo, venueOfInterest: string | null): Event {
  const v = raw.venues?.[0] ?? {};
  const pence = raw.price?.amount_from ?? raw.price?.amount ?? null;
  return {
    id: `dice:${raw.id}`,
    sources: [{ source: 'dice', id: raw.id, url: `${BASE}/event/${raw.id}` }],
    title: raw.name,
    start: raw.dates.event_start_date,
    end: raw.dates.event_end_date ?? null,
    date: localDate(raw.dates.event_start_date),
    venue: { name: v.name ?? 'Unknown venue', address: v.address ?? null, ...geo },
    venueOfInterest,
    artists: [],
    tags: [],
    priceFrom: typeof pence === 'number' ? pence / 100 : null,
    status: raw.status ?? null,
    description: null,
    attending: null,
    announced: raw.dates.announcement_date ? localDate(raw.dates.announcement_date) : null,
    tasteMatches: [],
    firstSeen: '',
    isNew: false,
  };
}

/** Upcoming events at one venue of interest. */
export async function venueEvents(venue: VenueConfig): Promise<Event[]> {
  const url = `${BASE}/venue/${venue.dice}`;
  const pp = nextData(await get(url), url);
  const loc = pp.profile?.venue?.location;
  const geo = { lat: loc?.lat ?? null, lng: loc?.lng ?? null };
  const sections: any[] = pp.profile?.sections ?? [];
  const raw = sections.flatMap((s) => s.events ?? []);
  return raw.map((e) => toEvent(e, geo, venue.name));
}

/** The soonest events on a city's browse page, e.g. "music/gig" or "music/gig/punk". */
export async function browseEvents(citySlug: string, browsePath: string): Promise<Event[]> {
  const url = `${BASE}/browse/${citySlug}/${browsePath}`;
  const pp = nextData(await get(url), url);
  return (pp.events ?? []).map((e: any) => toEvent(e, { lat: null, lng: null }, null));
}

/**
 * Fill in what list pages leave out: lineup, tags (gig vs DJ night), description,
 * venue coordinates and the canonical URL. One request per event, cached for a week.
 */
export async function enrich(event: Event): Promise<void> {
  const ref = event.sources.find((s) => s.source === 'dice');
  if (!ref) return;
  const html = await get(`${BASE}/event/${ref.id}`, { cacheHours: 24 * 7 });

  const artists: string[] = [];
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let ld: any;
    try {
      ld = JSON.parse(m[1]!);
    } catch {
      continue;
    }
    if (ld['@type'] !== 'MusicEvent' && ld['@type'] !== 'Event') continue;
    if (ld.url) ref.url = ld.url;
    for (const perf of ld.performer ?? []) if (perf?.name) artists.push(perf.name);
    const g = ld.location?.geo;
    if (g && event.venue.lat === null) {
      event.venue.lat = g.latitude ?? null;
      event.venue.lng = g.longitude ?? null;
    }
    if (ld.description) event.description = ld.description;
  }

  try {
    let state = nextData(html, ref.url).initialState;
    if (typeof state === 'string') state = JSON.parse(state);
    const e = state?.event?.event;
    for (const t of e?.tags_types ?? []) {
      const tag = String(t.value ?? t.name ?? '').split(':').pop();
      if (tag) event.tags.push(tag.replace(/_/g, ' ').toLowerCase());
    }
    for (const a of e?.summary_lineup?.top_artists ?? []) if (a?.name) artists.push(a.name);
    if (e?.about?.description) event.description = e.about.description;
  } catch {
    // The JSON-LD above is enough; the Next.js state is a bonus.
  }

  event.artists = uniq([...event.artists, ...artists]);
  event.tags = uniq(event.tags);
  if (event.description && event.description.length > 600) {
    event.description = event.description.slice(0, 600).trimEnd() + '…';
  }
}

/** A venue's display name and city, from its page. */
export async function venueProfile(slug: string): Promise<{ name: string; city: string | null }> {
  const url = `${BASE}/venue/${slug}`;
  const v = nextData(await get(url, { cacheHours: 24 }), url).profile?.venue;
  if (!v?.name) throw new Error(`no venue found at ${url}`);
  return { name: v.name, city: v.city?.name ?? null };
}

/** Look a venue up in Dice's sitemap to get its slug (they carry a random suffix). */
export async function findVenues(query: string): Promise<string[]> {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const index = await get(`${BASE}/sitemaps/venues/sitemap.xml`, { cacheHours: 24 * 7 });
  const hits = new Set<string>();
  for (const m of index.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const xml = await get(m[1]!, { cacheHours: 24 * 7 });
    for (const v of xml.matchAll(/<loc>https:\/\/dice\.fm\/venue\/([^<?]+)<\/loc>/g)) {
      if (words.every((w) => v[1]!.includes(w))) hits.add(v[1]!);
    }
  }
  return [...hits].sort();
}
