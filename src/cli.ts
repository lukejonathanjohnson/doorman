import { LATEST_FILE, TASTE_FILE, run } from './pipeline.ts';
import { findVenues, venueProfile } from './sources/dice.ts';
import * as spotify from './spotify.ts';
import { isoWeek, loadConfig, p, readJson, writeJson } from './util.ts';
import type { Event, Snapshot } from './types.ts';

const HELP = `doorman — weekly gig digest for your city

  doorman fetch              Fetch events from enabled sources into data/latest.json
  doorman brief              Print the latest snapshot as a compact, sectioned brief
  doorman add <name>…        Add venues of interest by name (quote names with spaces)
  doorman venues find <name> Look up a Dice venue slug without adding it
  doorman spotify set-client-id <id>
                             Save your Spotify app's client ID to the config
  doorman spotify login      Connect Spotify (one-off, opens a browser URL)
  doorman spotify sync       Refresh data/taste.json from top and followed artists

Config lives in doorman.config.json; free-form taste notes in taste.md.
The digest itself is written by the /weekly-digest skill in Claude Code.`;

function line(e: Event): string {
  const day = new Date(e.date + 'T12:00:00Z').toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
  const parts = [`${day}`, e.venue.name, e.title];
  if (e.artists.length) parts.push(`lineup: ${e.artists.slice(0, 8).join(', ')}`);
  if (e.tags.length) parts.push(`tags: ${e.tags.join(', ')}`);
  if (e.priceFrom !== null) parts.push(e.priceFrom === 0 ? 'free' : `£${e.priceFrom.toFixed(2)}`);
  if (e.status && e.status !== 'on-sale') parts.push(e.status);
  if (e.attending) parts.push(`${e.attending} attending`);
  if (e.tasteMatches.length) parts.push(`TASTE MATCH: ${e.tasteMatches.join(', ')}`);
  if (e.isNew) parts.push('NEW');
  parts.push(e.sources.map((s) => s.url).join(' '));
  return '- ' + parts.join(' | ');
}

function brief(s: Snapshot, city: string): string {
  const inWindow = (e: Event) => e.date <= s.window.to;
  const out: string[] = [
    `# Doorman brief ${isoWeek(s.window.from)}`,
    `window: ${s.window.from} to ${s.window.to} | fetched: ${s.generatedAt} | events: ${s.events.length}`,
  ];
  for (const w of s.warnings) out.push(`warning: ${w}`);

  const section = (title: string, events: Event[]) => {
    out.push('', `## ${title} (${events.length})`, ...events.map(line));
  };

  const venues = [...new Set(s.events.map((e) => e.venueOfInterest).filter((v): v is string => !!v))];
  for (const v of venues) {
    section(`Your venues: ${v}, this week`, s.events.filter((e) => e.venueOfInterest === v && inWindow(e)));
  }
  section('Just announced at your venues (new since last run, beyond this week)',
    s.events.filter((e) => e.venueOfInterest && e.isNew && !inWindow(e)));
  section('Later at your venues (already seen)',
    s.events.filter((e) => e.venueOfInterest && !e.isNew && !inWindow(e)));
  section(`Taste matches elsewhere in ${city}`,
    s.events.filter((e) => !e.venueOfInterest && e.tasteMatches.length));
  section(`Everything else in ${city} this week`,
    s.events.filter((e) => !e.venueOfInterest && !e.tasteMatches.length));
  return out.join('\n');
}

async function main(): Promise<void> {
  let [cmd, sub, ...rest] = process.argv.slice(2);
  // `doorman add <name>…` is shorthand for `doorman venues add <name>…`.
  if (cmd === 'add') [cmd, sub, rest] = ['venues', 'add', sub ? [sub, ...rest] : []];
  const config = loadConfig();

  if (cmd === 'fetch') {
    console.log('Fetching…');
    const s = await run(config, console.log);
    console.log(`\n${s.events.length} events, ${s.window.from} to ${s.window.to}. Wrote data/latest.json`);
    for (const w of s.warnings) console.log(`warning: ${w}`);
  } else if (cmd === 'brief') {
    const s = readJson<Snapshot>(LATEST_FILE);
    if (!s) throw new Error('No data/latest.json yet. Run `doorman fetch` first.');
    console.log(brief(s, config.city.name));
  } else if (cmd === 'venues' && sub === 'find' && rest.length) {
    const hits = await findVenues(rest.join(' '));
    if (!hits.length) console.log('No Dice venues match. Try fewer or different words.');
    for (const slug of hits) console.log(`${slug}   https://dice.fm/venue/${slug}`);
  } else if (cmd === 'venues' && sub === 'add' && rest.length) {
    // Each argument is one venue name; quote names with spaces.
    for (const query of rest) {
      const slugs = await findVenues(query);
      const profiles = [];
      for (const slug of slugs.slice(0, 8)) profiles.push({ slug, ...(await venueProfile(slug)) });
      const local = profiles.filter((v) => v.city === config.city.name);
      const pick = local.length === 1 ? local[0] : profiles.length === 1 ? profiles[0] : null;
      if (!pick) {
        console.log(`? "${query}": ${slugs.length ? 'more than one match, add the right slug by hand:' : 'no match'}`);
        for (const v of profiles) console.log(`    ${v.slug}   ${v.name} (${v.city ?? 'unknown city'})`);
      } else if (config.venues.some((v) => v.dice === pick.slug)) {
        console.log(`= ${pick.name} is already listed`);
      } else {
        config.venues.push({ name: pick.name, dice: pick.slug });
        writeJson(p('doorman.config.json'), config);
        console.log(`+ ${pick.name} (${pick.slug})`);
      }
    }
  } else if (cmd === 'spotify' && sub === 'set-client-id') {
    const id = (rest[0] ?? '').trim();
    // Spotify client IDs are 32 hex characters; catch a pasted secret or a typo early.
    if (rest.length !== 1 || !/^[0-9a-f]{32}$/i.test(id)) {
      throw new Error('Usage: doorman spotify set-client-id <id> (32 hex characters, from the app\'s dashboard page)');
    }
    config.spotify.clientId = id;
    writeJson(p('doorman.config.json'), config);
    console.log('Saved spotify.clientId to doorman.config.json. Next: doorman spotify login');
    if (process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_ID !== id) {
      console.log('note: SPOTIFY_CLIENT_ID is set to a different value in this shell and takes precedence.');
    }
  } else if (cmd === 'spotify' && sub === 'login') {
    await spotify.login(config);
  } else if (cmd === 'spotify' && sub === 'sync') {
    const taste = await spotify.sync(config, TASTE_FILE);
    console.log(`Synced ${taste.artists.length} artists to data/taste.json`);
  } else {
    console.log(HELP);
  }
}

main().catch((err) => {
  console.error(`doorman: ${(err as Error).message}`);
  process.exit(1);
});
