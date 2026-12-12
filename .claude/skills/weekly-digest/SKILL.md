---
name: weekly-digest
description: Fetch this week's gig listings for the configured city and write the Doorman weekly digest — venues of interest first, then taste matches and picks from the rest of the city. Use when asked for the weekly digest, "what's on this week", or gig recommendations from this repo.
---

# Weekly digest

You are writing a short, opinionated gig guide for one person. The scripts gather
and normalise listings; the judgement about what is worth going to is yours.

## 1. Gather

Run from the repo root:

```bash
node src/cli.ts fetch     # hits the sources; takes a minute or so, be patient
node src/cli.ts brief     # compact, sectioned view of data/latest.json
```

Skip `fetch` if `data/latest.json` was generated today and the user hasn't asked
for a refresh; just run `brief`. Never run `fetch` in a loop or raise its request
rate; it is deliberately slow.

Then read:

- `taste.md` — the reader's own notes on what they like, dislike and can't do.
  These override everything else. If it doesn't exist, copy `taste.example.md`
  to `taste.md`, tell the reader it's there to fill in, and carry on without it.
- `data/taste.json` if it exists — artists from their Spotify (top and followed).
  The brief already marks exact name hits as `TASTE MATCH`; use the list yourself
  to judge *similar* acts, which the scripts cannot do.
- The most recent file in `digests/`, so you don't repeat last week's blurbs and
  can note what has changed (sold out, moved, newly added support).

If the brief carries `warning:` lines, act on them: a failed source or missing
taste data must be stated in the digest footer, not hidden.

## 2. Choose

The brief's sections map onto the digest:

1. **Your venues, this week** — one subsection per venue of interest. List every
   live-music event in the window, in date order. Club nights, DJ sets, quizzes
   and talks (tags `dj`, `talks`, `comedy`…) get one line together at the end of
   the venue's subsection, unless `taste.md` says the reader wants them.
2. **Just announced** — events marked `NEW` at venues of interest beyond this
   week. These matter because small shows sell out; lead with any taste matches.
   Omit the section when there are none.
3. **Elsewhere in the city** (use the city's name from the brief) — taste matches first, then at most five further picks
   from "everything else" that fit the reader's taste. Say why each is there.
   Leave this section out rather than pad it.

Do not list "Later at your venues (already seen)" events; they were covered when
they were new. Mention one only if it has become urgent (low tickets, this is the
last digest before it).

## 3. Write

- Open with two or three sentences: the pick of the week and anything
  time-sensitive.
- One entry per event: **day and date · artist/title · venue** — price, then one
  sentence on what it is and why it's worth it. Link the title to the event URL.
- Only describe an act if you actually know it or the listing's description tells
  you. If you don't, say what the listing says and stop. Never invent genres,
  comparisons or backstory for a band you don't recognise.
- Prices and sold-out status come from the data; don't guess them.
- Plain, dry, specific. No hype words, no emoji.
- Footer: the window covered, which sources ran and how many events each
  contributed, and any warnings.

## 4. Deliver

1. Save to `digests/<ISO week>.md`, using the label in the brief's first line
   (e.g. `digests/2026-W51.md`). Overwrite if rerun in the same week.
2. Print the digest in the terminal as your reply.

`digests/` is gitignored on purpose. Do not commit, email or post the digest
anywhere unless asked.

## Changing what's covered

- Add venues: `node src/cli.ts venues add "<name>" "<name>"` resolves each on
  Dice and writes it to `doorman.config.json`. `venues find <words>` only looks up.
- Refresh taste: `node src/cli.ts spotify sync` (after a one-off `spotify login`).
