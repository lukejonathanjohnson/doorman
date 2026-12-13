# CLAUDE.md

Doorman builds a weekly digest of gigs in one city for one reader. The city is
config (`city`, plus `sources.ra.areaId`); London is only the default, so don't
hard-code it. Scripts fetch and
normalise listings; the `/weekly-digest` skill (`.claude/skills/weekly-digest/`)
has Claude choose and write. Keep that split: anything deterministic belongs in
`src/`, anything that needs taste belongs in the skill.

## Commands

Zero runtime dependencies. Node ≥ 23.6 runs the TypeScript directly (type
stripping), so there is no build step.

```bash
node src/cli.ts fetch               # sources -> data/latest.json (+ dated copy in data/events/)
node src/cli.ts brief               # compact sectioned view of the latest snapshot
node src/cli.ts add <name>…         # add venues of interest by name (same as `venues add`)
node src/cli.ts venues find <name>  # look up a Dice venue slug without adding it
node src/cli.ts spotify set-client-id <id>  # save the Spotify app's client ID to the config
node src/cli.ts spotify login|sync  # taste signal -> data/taste.json
npm run typecheck                   # tsc --noEmit; the only check there is
```

`bin/doorman` wraps the CLI so it works from any directory.

Because Node only strips types, write erasable TypeScript: no enums, namespaces or
parameter properties, and import siblings with the `.ts` extension. `tsconfig.json`
enforces this (`erasableSyntaxOnly`).

## Layout

- `doorman.config.json` — digest window, venues of interest, which sources run.
  Gitignored; created from `doorman.config.example.json` on first run.
- `taste.md` — the reader's free-form preferences. The skill reads it; code doesn't.
  Gitignored; the skill creates it from `taste.example.md`.
- `src/types.ts` — the normalised `Event` and `Snapshot`. This is the contract
  between fetchers, the brief and any future delivery channel; change it carefully.
- `src/sources/` — one module per source, each returning `Event[]`.
- `src/pipeline.ts` — runs sources, tags venues of interest, dedupes across
  sources, tracks first-seen dates, enriches, matches taste, writes the snapshot.
- `src/http.ts` — the only place that makes listing requests.
- `data/` — gitignored: snapshots, HTTP cache, `seen.json`, Spotify token and taste.
- `digests/` — gitignored output, one `YYYY-Www.md` per week.

## This repo is public

Nothing personal is tracked: no venues list, taste notes, Spotify data or written
digests. Keep it that way. New config keys go in `doorman.config.example.json`
with a neutral default, and examples in docs must not come from the owner's real
config or listening data.

## Things that are the way they are on purpose

- **Request rate.** `src/http.ts` serialises all requests with a 1.2 s gap and an
  honest User-Agent. Neither Dice nor RA offers a public API; we read what their
  public pages serve, about once a week. Don't parallelise, don't spoof a browser,
  don't add retry loops.
- **Dice is per-venue, not city-wide.** Venue pages give ~30 upcoming events.
  Browse pages give only the ~19 soonest; further pages come from `/api/`, which
  Dice's robots.txt disallows, and the embeddable-widget API needs a partner key.
  Don't use either, and don't lift the key embedded in Dice's page source.
- **Dice list pages lack lineups and tags**, hence `enrich()`: one request per
  event, cached for a week, limited to this week's events and newly announced ones
  (`maxEnrich`). The `gig` vs `dj` tag it adds is what separates bands from club
  nights.
- **RA ships disabled.** It works without a key and is the only city-wide source,
  but RA's terms (§4.4) forbid automated access without written permission.
  Enabling it is the owner's call, for personal use only; RA data must never go
  into anything published or sent to other people.
- **`data/seen.json` drives "just announced".** An event is `isNew` the first run
  it appears, never on the very first run (that's the baseline). Deleting the file
  resets the baseline.
- **Spotify gives names only.** Genres, related artists and recommendations were
  removed from the Web API for development-mode apps (2024–2026). "Sounds like
  what you listen to" is the skill's job, not an API call.

## Before any wider delivery (email list, WhatsApp, website)

The digest currently has an audience of one. Republishing listings changes the
position with the sources: check Dice's terms, keep RA out entirely, and link to
the source listing for every event. The intended route for a web version is a
static page built from the digests, published deliberately rather than by
committing `digests/` here.
