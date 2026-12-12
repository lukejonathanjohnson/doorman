import path from 'node:path';
import * as dice from './sources/dice.ts';
import * as ra from './sources/ra.ts';
import { DATA, addDays, localDate, norm, readJson, uniq, writeJson } from './util.ts';
import type { Config, Event, Snapshot, Taste } from './types.ts';

const SEEN_FILE = path.join(DATA, 'seen.json');
export const LATEST_FILE = path.join(DATA, 'latest.json');
export const TASTE_FILE = path.join(DATA, 'taste.json');

function venueOfInterest(config: Config, venueName: string): string | null {
  const key = norm(venueName);
  for (const v of config.venues) {
    if ([v.name, ...(v.aliases ?? [])].some((n) => norm(n) === key)) return v.name;
  }
  return null;
}

function sameEvent(a: Event, b: Event): boolean {
  if (a.date !== b.date || norm(a.venue.name) !== norm(b.venue.name)) return false;
  const ta = norm(a.title);
  const tb = norm(b.title);
  if (ta === tb || ta.includes(tb) || tb.includes(ta)) return true;
  const artistsA = new Set(a.artists.map(norm));
  if (b.artists.some((x) => artistsA.has(norm(x)))) return true;
  const wa = new Set(ta.split(' ').filter((w) => w.length > 2));
  const wb = tb.split(' ').filter((w) => w.length > 2);
  const shared = wb.filter((w) => wa.has(w)).length;
  return shared / Math.max(1, Math.min(wa.size, wb.length)) >= 0.6;
}

/** Fold duplicates together; the first listing seen wins and absorbs the others' details. */
function dedupe(events: Event[]): Event[] {
  const out: Event[] = [];
  for (const e of events) {
    const twin = out.find((o) => o.id === e.id || sameEvent(o, e));
    if (!twin) {
      out.push(e);
      continue;
    }
    for (const s of e.sources) {
      if (!twin.sources.some((t) => t.source === s.source && t.id === s.id)) twin.sources.push(s);
    }
    twin.artists = uniq([...twin.artists, ...e.artists]);
    twin.tags = uniq([...twin.tags, ...e.tags]);
    twin.venueOfInterest ??= e.venueOfInterest;
    twin.venue.lat ??= e.venue.lat;
    twin.venue.lng ??= e.venue.lng;
    twin.venue.address ??= e.venue.address;
    twin.priceFrom ??= e.priceFrom;
    twin.attending ??= e.attending;
    twin.description ??= e.description;
    twin.announced ??= e.announced;
  }
  return out;
}

function tasteMatches(event: Event, taste: Taste | null): string[] {
  if (!taste) return [];
  const lineup = new Set(event.artists.map(norm));
  const title = ` ${norm(event.title)} `;
  return taste.artists
    .filter((a) => {
      const n = norm(a.name);
      if (!n) return false;
      // Short names ("Low", "Air") are only trusted from a real lineup, not a title.
      return lineup.has(n) || (n.length >= 5 && title.includes(` ${n} `));
    })
    .map((a) => a.name);
}

export async function run(config: Config, log: (msg: string) => void): Promise<Snapshot> {
  const today = localDate(new Date());
  const windowTo = addDays(today, config.windowDays);
  const lookaheadTo = addDays(today, config.lookaheadDays);
  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  let events: Event[] = [];

  const attempt = async (label: string, fn: () => Promise<Event[]>) => {
    try {
      const found = await fn();
      counts[label] = found.length;
      events.push(...found);
      log(`  ${label}: ${found.length}`);
    } catch (err) {
      warnings.push(`${label} failed: ${(err as Error).message}`);
      log(`  ${label}: FAILED (${(err as Error).message})`);
    }
  };

  if (config.sources.dice.enabled) {
    for (const v of config.venues) {
      if (v.dice) await attempt(`dice venue ${v.name}`, () => dice.venueEvents(v));
      else warnings.push(`${v.name} has no Dice slug; only matched by name in other sources`);
    }
    for (const b of config.sources.dice.browse) {
      await attempt(`dice browse ${b}`, () => dice.browseEvents(config.city.dice, b));
    }
  }
  if (config.sources.ra.enabled) {
    await attempt(`ra ${config.city.name}`, async () => {
      const { events: found, total } = await ra.listings(
        config.sources.ra.areaId,
        today,
        windowTo,
        config.sources.ra.maxPages,
      );
      if (found.length < total) warnings.push(`RA returned ${found.length} of ${total} listings (maxPages)`);
      return found;
    });
  }

  for (const e of events) e.venueOfInterest ??= venueOfInterest(config, e.venue.name);
  events = dedupe(events).filter((e) => {
    if (e.date < today) return false;
    return e.date <= (e.venueOfInterest ? lookaheadTo : windowTo);
  });

  // First-seen tracking powers "just announced". The first ever run is the baseline.
  const seen = readJson<Record<string, string>>(SEEN_FILE);
  const nextSeen: Record<string, string> = {};
  for (const e of events) {
    const prior = e.sources.map((s) => seen?.[`${s.source}:${s.id}`]).find(Boolean);
    e.firstSeen = prior ?? today;
    e.isNew = seen !== null && !prior;
    for (const s of e.sources) nextSeen[`${s.source}:${s.id}`] = e.firstSeen;
  }

  if (config.sources.dice.enabled && config.sources.dice.enrich) {
    const targets = events
      .filter((e) => e.sources.some((s) => s.source === 'dice') && (e.date <= windowTo || e.isNew))
      .sort((a, b) => a.date.localeCompare(b.date));
    const batch = targets.slice(0, config.sources.dice.maxEnrich);
    if (targets.length > batch.length) {
      warnings.push(`enriched ${batch.length} of ${targets.length} Dice events (maxEnrich)`);
    }
    log(`  enriching ${batch.length} Dice events (cached for a week)…`);
    for (const e of batch) {
      try {
        await dice.enrich(e);
      } catch (err) {
        warnings.push(`could not enrich "${e.title}": ${(err as Error).message}`);
      }
    }
  }

  const taste = readJson<Taste>(TASTE_FILE);
  if (!taste) warnings.push('no data/taste.json; run `doorman spotify sync` for taste matching');
  for (const e of events) e.tasteMatches = tasteMatches(e, taste);

  events.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
  counts.total = events.length;

  const snapshot: Snapshot = {
    generatedAt: new Date().toISOString(),
    window: { from: today, to: windowTo },
    lookaheadTo,
    counts,
    warnings,
    events,
  };
  writeJson(LATEST_FILE, snapshot);
  writeJson(path.join(DATA, 'events', `${today}.json`), snapshot);
  // Keep ids for events that have dropped off a page, so they don't look new if they return.
  writeJson(SEEN_FILE, { ...seen, ...nextSeen });
  return snapshot;
}
