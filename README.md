# doorman

A weekly digest of gigs worth going to in your city. It reads the listings for the
venues you care about, checks them against what you listen to, and has Claude
write up the week: your venues first, then anything newly announced there, then
picks from the rest of the city. It defaults to London; see [Config](#config) to
point it somewhere else.

## Quick start

Needs Node 23.6 or newer and [Claude Code](https://claude.com/claude-code).
There is nothing to install to run it.

```bash
node src/cli.ts fetch     # gather listings into data/latest.json
node src/cli.ts brief     # see what was found
```

To get a `doorman` command that works from any directory, alias the launcher in
your shell profile. The examples below assume you have:

```bash
alias doorman="/path/to/doorman/bin/doorman"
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
doorman add "moth club" "the lexington"
```

If a name is ambiguous it lists the candidates instead. To look one up without
adding it, use `venues find`, then add an entry by hand if you like:

```bash
doorman venues find moth club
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
2. `doorman spotify set-client-id <id>` with the app's client ID. This saves it as
   `spotify.clientId` in `doorman.config.json`; exporting `SPOTIFY_CLIENT_ID`
   works too. There is no client secret.
3. `doorman spotify login`, open the URL it prints, approve.
4. `doorman spotify sync`. Rerun whenever you like.

## Sources

| Source | What it gives | Status |
|---|---|---|
| Dice | Upcoming events at each venue of interest, plus the soonest gigs in your city from each `browse` path | On |
| Resident Advisor | All of the city's listings for the week, with lineups and genres | Off by default |
| Spotify | Artists you listen to and follow | Needs setup above |

Dice has no public listings API, so Doorman reads the data its public pages
serve, slowly and about once a week. Only the first page of Dice's city-wide
browse is available that way, so Dice coverage is really per-venue: the more
venues you list, the better the digest.

Resident Advisor is the only source with city-wide listings, but its terms of use
do not permit automated access without written permission. It is included for
personal use at your own discretion: set `sources.ra.enabled` to `true` to turn
it on. Do not share or publish anything built from it.

## Config

| Key | Meaning |
|---|---|
| `city.name` | City name as Dice shows it on venue pages; used to pick the right venue when names clash |
| `city.dice` | City slug in Dice browse URLs (`dice.fm/browse/<slug>/…`) |
| `city.timezone` | IANA timezone, e.g. `Europe/London` |
| `windowDays` | The digest covers today plus this many days |
| `lookaheadDays` | How far ahead to watch venues of interest for new announcements |
| `venues` | Venues whose listings lead the digest |
| `sources.dice.browse` | Dice browse paths to sample, e.g. `music/gig`, `music/gig/punk` |
| `sources.dice.maxEnrich` | Cap on per-event detail requests per run |
| `sources.ra.areaId` | Resident Advisor's numeric id for the city (13 is London) |

## Roadmap

- Run `/weekly-digest` on a schedule.
- Delivery beyond the terminal: email, a WhatsApp group, a page on the website.
- More sources for small-venue gigs.

## Licence

MIT. The licence covers this code, not the listings it reads: those belong to
their sources, and their terms apply to what you do with them.
