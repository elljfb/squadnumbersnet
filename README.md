# squadnumbers.net

Football squad numbers, season by season. Static Astro site, hosted on GitHub Pages.

## Commands

| Command          | What it does                                             |
| ---------------- | -------------------------------------------------------- |
| `npm run dev`    | Local dev server at http://localhost:4321                |
| `npm run build`  | Build the static site to `dist/`                         |
| `npm run preview`| Serve `dist/` locally                                    |
| `npm run check`  | Type-check `.astro` and `.ts` files                      |
| `npm run import` | Rebuild `src/data/players.json` + squads from `data-raw/` |
| `npm run wiki:resolve` | Check which players' Wikipedia titles redirect elsewhere, so renamed articles still match (run before `import` after collecting) |
| `npm run wiki:births` | Look up linked players' birth years, so the importer can spot links to the wrong person (run after `wiki:resolve`) |
| `npm run collect:current` | Download the current season's squads for other leagues from Wikipedia (see below) |
| `npm run collect:pl` | Download historical Premier League squads from Wikipedia into `data-raw/` (see below) |
| `npm run collect:history` | Download every past season of Serie A, La Liga, Bundesliga and Ligue 1 since squad numbers began (see below) |
| `npm run badges:footylogos` | Download missing club badges from footylogos.com and link them in `teams.json` (see below) |
| `npm run deploy` | Build and `wrangler deploy` to Cloudflare (old option, not used: see Hosting below) |

## Articles

Each article is a page in `src/pages/articles/`, with its title, date, sources and main photo in `src/lib/articles.ts`.
Figures come from `src/lib/article-data.ts`, so tables follow the squad data; check the text still agrees after a big data fix.
Photos go in `src/assets/articles/` and need an entry in `src/lib/article-images.ts` with the photographer, licence and source.
Only use photos whose licence allows commercial use (not NC or ND).

## Data

```
data-raw/<competition>/<season>/<team>.txt   ← edit these (squad lists)
src/data/teams.json                          ← edit by hand
src/data/competitions.json                   ← edit by hand
src/data/seasons.json                        ← edit by hand
src/data/league-seasons.json                 ← edit by hand (which teams were in which league each season)
src/data/players.json                        ← generated, but ids are permanent (see below)
src/data/squads/<season>/<competition>/<team>.json  ← generated
```

Schemas live in `src/content.config.ts`. The build fails if any reference doesn't resolve.

### Player ids

Every player gets a random 6-character id (e.g. `k7x2mq`) the first time they're imported.
It never changes, even if their name is corrected, so player URLs (`/players/<slug>-<id>/`) and
history stay stable. **Commit `players.json`**: it's the id registry.

The importer matches raw rows to existing players by name. If two different people share a name,
or a source spells a name differently, pin the row with `id=`:

```
14|Danny Ward|GK|Wales|id=abc234
```

### Raw file format

```
# asOf: 2026-09-03
# source: https://…
# verified: false
# captain: Martin Ødegaard
[squad]
7|Bukayo Saka|FW|England
12|Promise David|FW|Canada|loan=Union Saint-Gilloise   ← on loan IN
[loaned-out]
22|Ethan Nwaneri|FW|England|loan=Borussia Dortmund     ← on loan OUT
-|Some Player|DF|Spain                                 ← no number
```

### Badges

Club badges live in `public/badges/<country>/<club>.svg`. English clubs use the same filename as their
team id (e.g. `manchester-united.svg`). A team links to its badge with `"badge"` in `teams.json`. The build
fails if that file doesn't exist. Teams without a badge show `public/badges/placeholder.svg`.

To fetch badges for teams that don't have one yet (e.g. clubs added by a collector):

```sh
npm run badges:footylogos -- --list                 # list teams missing a badge (no download)
npm run badges:footylogos -- --dry-run              # find badges but don't download them
npm run badges:footylogos                           # download and link them in teams.json
npm run badges:footylogos -- --team bari --team chievo   # only these teams
npm run badges:footylogos -- --force                # also replace badges you already have
npm run build
```

Badges are saved to `public/badges/<country>/<team-id>.svg`, with any scripts or external references
removed. Check footylogos.com's terms before publishing them.

### Collecting history from Wikipedia

`scripts/collect-premier-league.mjs` builds raw squad files for every Premier League season since squad
numbers began (1993–94) from Wikipedia's "<season> <club> season" articles.

```
npm run collect:pl                                  # 1993–94 to 2025–26
npm run collect:pl -- --from 2010 --to 2012         # some seasons
npm run collect:pl -- --dry-run                     # parse and report only
npm run collect:pl -- --force                       # overwrite existing raw files
npm run collect:pl -- --refresh                     # re-download (otherwise uses data-raw/.cache)
npm run wiki:resolve                                # see "Renamed Wikipedia articles" below
npm run import && npm run build
```

- Existing raw files are never overwritten without `--force`, so hand fixes are safe.
- New clubs are added to `teams.json` with placeholder colours. Fill in the real details.
- Players are matched by Wikipedia article (`wiki=`), which keeps same-named players apart.
- Historic lists include everyone given a number that season, so a few clubs show two players on one
  number (a mid-season change). Players listed as leaving go under `[left]`.
- Reports: `data-raw/_reports/collect-premier-league.md` (what couldn't be read) and
  `data-raw/_reports/import.md` (name-only player matches to review, warnings).

Wikipedia content is CC BY-SA 4.0. Each squad file and page links to its source article.

### Collecting the current season for other leagues

```sh
npm run collect:current -- --all                    # Serie A, La Liga, Bundesliga, Ligue 1
npm run collect:current -- --league serie-a         # one league (repeat --league for more)
npm run collect:current -- --all --dry-run          # parse and report only
npm run collect:current -- --all --force            # overwrite existing raw files
npm run wiki:resolve                                # see "Renamed Wikipedia articles" below
npm run import && npm run build
```

- Leagues are set up in `scripts/lib/leagues.mjs`. Add one there to collect it too.
- Clubs come from the "<season> <League>" article's league table (or the table template it uses).
  Promoted clubs are the ones missing from last season's article.
- Squads come from each club's main Wikipedia article ("Current squad" and "Out on loan"), which is
  the most up to date. The "<season> <Club> season" article is the fallback.
- New clubs get the id of a matching badge file in `public/badges/<country>/` if there is one
  (aliases such as `psg` and `betis` are in `leagues.mjs`), plus stadium and founded year from
  the club's infobox. Colours are placeholders.
- Reports: `data-raw/_reports/collect-<league>-<season>.md`.

### Collecting history for other leagues

`scripts/collect-history.mjs` collects every season from when fixed squad numbers began up to last
season. The start seasons, and the sources for them, are in `HISTORY` in `scripts/lib/leagues.mjs`:

| League | First season | |
| --- | --- | --- |
| Premier League | 1993–94 | `collect:pl` |
| Serie A | 1995–96 | FIGC switched Serie A and B to persistent numbers in 1995 |
| La Liga | 1995–96 | first-team numbers 1–25 from 1995–96 |
| Bundesliga | 1995–96 | fixed numbers came in with the three-points rule |
| Ligue 1 | 1996–97 | LFP: numbers assigned for a whole season from 1996–97 (then Division 1) |

```sh
npm run collect:history -- --all                     # all four leagues
npm run collect:history -- --league bundesliga       # one league (repeat --league for more)
npm run collect:history -- --league serie-a --from 2000 --to 2004
npm run collect:history -- --all --dry-run           # parse and report only
npm run collect:history -- --all --force             # overwrite existing raw files
npm run wiki:resolve && npm run import && npm run build
```

- Clubs come from each "<season> <League>" article on English Wikipedia ("French Division 1" before 2002–03).
- Older club-seasons often have no English article, so it also looks for season articles that
  Wikidata links to the club (P5138, "season of club or team") on Italian and French Wikipedia.
  Italian Wikipedia covers nearly every Serie A and Bundesliga club since the 1990s; French Wikipedia
  covers many Ligue 1 clubs. English is used when it lists 15+ numbered players, otherwise whichever
  article lists the most.
- Players in Italian and French lists are linked to their English article through Wikipedia's
  language links, so they match players already collected. Those without one are matched by name.
- Squad files from other Wikipedias say so in a `# note:` line, and `# source:` links the article.
- Reports: `data-raw/_reports/collect-<league>-history.md`, with a per-season table of sources and gaps.

### Renamed Wikipedia articles

Players are matched by their Wikipedia article, but articles get renamed: Wolves' older season pages
link "Jonny (footballer)", which now redirects to "Jonny Otto". `npm run wiki:resolve` asks Wikipedia
where every `wiki=` title leads and saves the answers in `data-raw/_wiki-titles.json` (only new titles
are looked up next time; `--refresh` checks them all again). The importer matches on the article a
title leads to and merges any duplicate players it finds. Redirects to lists, season pages or clubs
aren't followed, since different players can redirect there; see `data-raw/_reports/wiki-titles.md`.

### Players with the same name

Wikipedia squads sometimes link the wrong person, and older rows often have no link at all. The importer keeps
namesakes apart with two checks (details in `scripts/import-raw.mjs`):

- **Age.** `npm run wiki:births` saves each linked player's birth year from Wikidata in `data-raw/_wiki-births.json`.
  A link is ignored for squads where that player would have been under 14 or over 47. Birth years aren't published
  on the site. If Wikidata has one wrong, add it to `CORRECTIONS` in `scripts/resolve-wiki-births.mjs`.
- **Years apart.** A row with only a name isn't joined to a player whose nearest squad is many seasons away.

`data-raw/_reports/import.md` lists the links ignored and the long gaps that were still joined. To settle one by
hand, give the row the right `wiki=` or `id=`.

A player's position is the one they're listed under most often.

The importer also removes player records no squad uses any more, and strips footnote markers
(† ‡ * ¤) from names.

### Adding a season

1. Add the season to `seasons.json` and set `current` on the newest one only.
2. Add a `league-seasons.json` entry listing the teams, and add any new teams to `teams.json`.
3. Create `data-raw/premier-league/<season>/` with one `.txt` per team.
4. `npm run import`, then `npm run build`.

## Hosting

The site is published with GitHub Pages. `.github/workflows/deploy.yml` builds it with Astro's official action on
every push to `main` (or by hand from the Actions tab) and deploys `dist/`. One-time setup:

1. In the repo's **Settings > Pages**, set **Source** to "GitHub Actions".
2. Add the custom domain there (squadnumbers.net, which `public/CNAME` also sets), point DNS at GitHub as it
   describes, and tick **Enforce HTTPS** once the certificate is issued.

GitHub Pages limits: 1 GB per published site (the build is about 340 MB), a soft 100 GB a month of bandwidth, and
10 minutes per deployment. If traffic outgrows that, put a CDN in front or move host.

Why not Cloudflare: the build is about 20,000 files (one per player, team, season and number page), which is
at Cloudflare Workers' free limit for static assets. `wrangler.jsonc` and `npm run deploy` are left in place in
case that changes, but aren't used.

Before launch:

- Add `public/ads.txt` with your AdSense publisher line (`google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`).
- Add the AdSense and Ahrefs Web Analytics script tags to `src/layouts/BaseLayout.astro`.
- In AdSense, turn on Privacy & messaging (the consent message for the UK, EEA and Switzerland, with its
  "Privacy and cookie settings" link, and the US states message). The privacy policy relies on both.
- Confirm the contact address (`CONTACT_EMAIL` in `src/lib/site.ts`) and bump `POLICIES_UPDATED` when the
  privacy policy or terms change.

## Routes

Leagues are the hubs. Team and player pages are permanent and sit outside any league, because clubs
get promoted and relegated and players transfer.

| Route | Page |
| --- | --- |
| `/` | Home: leagues in the current season |
| `/leagues/` | All leagues, by country |
| `/[league]/` | League overview: current clubs, seasons |
| `/[league]/[season]/` | Every squad in that league season |
| `/[league]/teams/` | Current clubs + former clubs from covered seasons |
| `/[league]/players/` | League's players A–Z (latest season), with filter |
| `/[league]/numbers/`, `/[league]/numbers/[n]/` | League number grid; everyone who wore #n in that league, every season |
| `/seasons/`, `/seasons/[season]/` | Season list; leagues in a season |
| `/teams/` | Clubs grouped by current league |
| `/teams/[team]/`, `/teams/[team]/[season]/` | Club (latest squad + seasons); club in one season |
| `/players/` | Site-wide search (loads `/search/players.json` on first use; supports `?q=`) + league links |
| `/players/[slug-id]/` | Player's number history. Only for players who have worn a number and are either in a current squad or appear in 2+ seasons (`hasPlayerPage` in `src/lib/data.ts`); others are listed without a link. The text is worked out from the data in `src/lib/player-facts.ts`. Pages with under three numbered seasons are `noindex` and left out of the sitemap, unless the player is in a current squad and we know who had the shirt before |
| `/numbers/`, `/numbers/[n]/` | Current-season numbers across all leagues, grouped by league |
| `/about/`, `/contact/`, `/privacy/`, `/terms/` | Static pages (privacy and terms are drafts) |

League ids live at the site root, so a competition id can't be one of the top-level sections
(`teams`, `players`, …). The build fails with a clear error if one is.
