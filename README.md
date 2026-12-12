# doorman

A weekly digest of London gigs worth going to. It reads the listings for the
venues you care about, checks them against what you listen to, and has Claude
write up the week: your venues first, then anything newly announced there, then
picks from the rest of London.

## Quick start

Needs Node 23.6 or newer and [Claude Code](https://claude.com/claude-code).
There is nothing to install to run it.

```bash
node src/cli.ts fetch     # gather listings into data/latest.json
node src/cli.ts brief     # see what was found
```

Then, in Claude Code from this directory, run `/weekly-digest`. The digest is
printed in the terminal and saved to `digests/<year>-W<week>.md`.

Your settings live in `doorman.config.json` and `taste.md`. Both are gitignored,
as are `data/` and `digests/`, so nothing about you ends up in the repo. The
first run creates the config from `doorman.config.example.json`.

## Make it yours

**Venues.** Add venues by name; each is looked up on Dice and written to
`doorman.config.json`:

```bash
node src/cli.ts venues add "moth club" "the lexington"
```

If a name is ambiguous it lists the candidates instead. To look one up without
adding it, use `venues find`, then add an entry by hand:

```bash
node src/cli.ts venues find moth club
```

```json
{ "name": "MOTH Club", "dice": "<slug from the command above>" }
```

`aliases` lets a venue match under other spellings in other sources.

**Taste notes.** Copy `taste.example.md` to `taste.md` and fill it in. It is read every week and outranks
everything else.

**Spotify (optional).** Adds your top and followed artists, so their shows are
flagged wherever they play.

1. Create an app at <https://developer.spotify.com/dashboard> (your account needs
   Premium). Set the redirect URI to `http://127.0.0.1:8974/callback`.
2. Put the app's client ID in `spotify.clientId` in `doorman.config.json`, or
   export `SPOTIFY_CLIENT_ID`. There is no client secret.
3. `node src/cli.ts spotify login`, open the URL it prints, approve.
4. `node src/cli.ts spotify sync`. Rerun whenever you like.

## Sources

| Source | What it gives | Status |
|---|---|---|
| Dice | Upcoming events at each venue of interest, plus the soonest London gigs from each `browse` path | On |
| Resident Advisor | All London listings for the week, with lineups and genres | Off by default |
| Spotify | Artists you listen to and follow | Needs setup above |

Dice has no public listings API, so Doorman reads the data its public pages
serve, slowly and about once a week. Only the first page of Dice's London-wide
browse is available that way, so Dice coverage is really per-venue: the more
venues you list, the better the digest.

Resident Advisor is the only source with city-wide listings, but its terms of use
do not permit automated access without written permission. It is included for
personal use at your own discretion: set `sources.ra.enabled` to `true` to turn
it on. Do not share or publish anything built from it.

## Config

| Key | Meaning |
|---|---|
| `windowDays` | The digest covers today plus this many days |
| `lookaheadDays` | How far ahead to watch venues of interest for new announcements |
| `venues` | Venues whose listings lead the digest |
| `sources.dice.browse` | Dice browse paths to sample, e.g. `music/gig`, `music/gig/punk` |
| `sources.dice.maxEnrich` | Cap on per-event detail requests per run |
| `sources.ra.areaId` | RA area (13 is London) |

## Roadmap

- Run `/weekly-digest` on a schedule.
- Delivery beyond the terminal: email, a WhatsApp group, a page on the website.
- More sources for small-venue gigs.

## Licence

MIT. The licence covers this code, not the listings it reads: those belong to
their sources, and their terms apply to what you do with them.
