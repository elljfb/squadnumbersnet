#!/usr/bin/env node
/**
 * Collect a league's squad numbers for every season since fixed squad numbers began, from Wikipedia.
 *
 *   node scripts/collect-history.mjs --all                          # Serie A, La Liga, Bundesliga, Ligue 1
 *   node scripts/collect-history.mjs --league serie-a                # one league (repeat for more)
 *   node scripts/collect-history.mjs --league bundesliga --from 2000 --to 2005
 *   node scripts/collect-history.mjs --all --dry-run                 # parse and report, write nothing
 *   node scripts/collect-history.mjs --all --force                   # overwrite existing raw files
 *   node scripts/collect-history.mjs --all --refresh                 # ignore the download cache
 *
 * Start seasons are in scripts/lib/leagues.mjs (HISTORY), with the research behind them. The default
 * end is the season before the current one (the current season comes from collect-current-season.mjs).
 * The Premier League has its own collector (collect-premier-league.mjs).
 *
 * For each season it:
 *   1. reads the clubs from the "<season> <League>" article's league table on English Wikipedia
 *      (Ligue 1 was "French Division 1" until 2001–02),
 *   2. finds each club's season article: English titles built from the club's name, plus every
 *      article Wikidata links to the club as a season of it (P5138) on English, Italian or French
 *      Wikipedia. Italian Wikipedia covers nearly every Serie A and Bundesliga club-season; French
 *      Wikipedia covers many Ligue 1 ones,
 *   3. takes the squad from English Wikipedia if it lists at least 15 numbered players, otherwise
 *      from whichever article lists the most. Player links on Italian and French Wikipedia are
 *      followed to the English article, so players match the ones already collected,
 *   4. writes data-raw/<league>/<season>/<team>.txt (skipping files that already exist),
 *   5. updates teams.json (new clubs, placeholder colours), seasons.json and league-seasons.json,
 *   6. writes data-raw/_reports/collect-<league>-history.md: what came from where, and what's missing.
 *
 * Then: npm run wiki:resolve && npm run import && npm run build
 * Everything collected is marked `verified: false`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createWikiClient, wikidataQuery, articleUrl } from './lib/wikipedia.mjs';
import { parseSquads } from './lib/squad-wikitext.mjs';
import { PARSERS } from './lib/squad-wikitext-intl.mjs';
import { LEAGUES, HISTORY } from './lib/leagues.mjs';
import {
  season, readJson as readJsonFile, writeJsonLines, upsertLeagueSeason, createTeamRegistry, badgeIndex,
  infoboxFacts, clubsOfLeague, rawFile,
} from './lib/collect-common.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'src', 'data');
const CACHE = join(ROOT, 'data-raw', '.cache', 'wikipedia');
const REPORT_DIR = join(ROOT, 'data-raw', '_reports');
const DEFAULT_LEAGUES = ['serie-a', 'la-liga', 'bundesliga', 'ligue-1'];
const MIN_SQUAD = 15;
const SCRIPT = 'scripts/collect-history.mjs';
const LANG_NAMES = { en: 'English', it: 'Italian', fr: 'French' };

const { values: args } = parseArgs({
  options: {
    league: { type: 'string', multiple: true, default: [] },
    all: { type: 'boolean', default: false },
    from: { type: 'string' },
    to: { type: 'string' },
    force: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});
const dry = args['dry-run'];
const leagueIds = args.all ? DEFAULT_LEAGUES : args.league;
if (!leagueIds.length) {
  console.error(`Pass --league <id> (one or more) or --all. Leagues: ${DEFAULT_LEAGUES.join(', ')}`);
  process.exit(1);
}
for (const id of leagueIds) {
  if (id === 'premier-league') { console.error('The Premier League has its own collector: npm run collect:pl'); process.exit(1); }
  if (!LEAGUES[id] || !HISTORY[id]) { console.error(`Unknown league "${id}". Known: ${DEFAULT_LEAGUES.join(', ')}`); process.exit(1); }
}

const readJson = (f) => readJsonFile(DATA, f);
const seasons = readJson('seasons.json');
const teams = readJson('teams.json');
const competitions = readJson('competitions.json');
const leagueSeasons = readJson('league-seasons.json');
const { teamFor, newTeams } = createTeamRegistry(teams, badgeIndex(join(ROOT, 'public', 'badges')));
const currentStart = seasons.find((s) => s.current).startYear;

const wikis = Object.fromEntries(['en', 'it', 'fr'].map((lang) => [lang, createWikiClient({ cacheDir: CACHE, refresh: args.refresh, lang })]));
const wiki = wikis.en;

/** Start year of the season a title is about: "1995–96 …", "… 1995-1996", "Saison 1999-2000 du …". */
function seasonYearOf(title) {
  for (const m of title.matchAll(/(\d{4})\s*[–\-\/]\s*(\d{4}|\d{2})(?!\d)/g)) {
    const start = Number(m[1]);
    const end = Number(m[2].length === 2 ? String(start + 1).slice(0, 2) + m[2] : m[2]);
    if (end === start + 1) return start;
  }
  return undefined;
}

/** Numbered first-team players: the measure used to pick between sources. */
const numbered = (rows) => rows.filter((r) => r.section === 'squad' && r.number !== null).length;

const summary = [];

for (const leagueId of leagueIds) {
  const league = LEAGUES[leagueId];
  const history = HISTORY[leagueId];
  const from = Math.max(Number(args.from ?? history.firstSeason), history.firstSeason);
  const to = Number(args.to ?? currentStart - 1);
  const years = [];
  for (let y = to; y >= from; y--) years.push(y); // newest first, so new teams get their modern names
  console.log(`\n== ${league.name} ${season(from).label} to ${season(to).label} ==`);

  const report = { warnings: [], noLeague: [], missing: [], empty: [], thin: [], dups: [], nat: new Map(), skipped: [], unlinked: 0, linked: 0 };
  const teamsBefore = newTeams.length;

  // ---- 1. league tables (plus the season before the first, to work out who was promoted) ----
  const leagueTitles = [...years, from - 1].flatMap((y) => history.articles(season(y).label));
  const leaguePages = await wiki.getPages(leagueTitles);
  const plan = []; // { season, clubs: [{ article, display, code }] }
  let clubsBefore = null;
  for (const y of [...years, from - 1]) {
    const s = season(y);
    const page = history.articles(s.label).map((t) => leaguePages.get(t)).find(Boolean);
    if (!page) { if (y >= from) report.noLeague.push(s.label); continue; }
    const { clubs, from: where } = await clubsOfLeague(wiki, page.wikitext);
    if (y < from) { clubsBefore = clubs; continue; }
    if (clubs.length !== history.clubsIn(y)) report.warnings.push(`${s.label}: the ${where} gave ${clubs.length} clubs, expected ${history.clubsIn(y)}`);
    plan.push({ season: s, clubs, leagueTitle: page.title });
  }

  // ---- 2. clubs: canonical article (following redirects), team, Wikidata id ----
  const clubArticles = [...new Set([...plan.flatMap((p) => p.clubs), ...(clubsBefore ?? [])].map((c) => c.article))];
  const clubPages = await wiki.getPages(clubArticles);
  const canonical = (article) => clubPages.get(article)?.title ?? article;
  for (const { clubs } of plan) {
    for (const c of clubs) {
      const team = teamFor(canonical(c.article), c.display, c.code, league);
      c.team = team;
      const main = clubPages.get(c.article);
      if (newTeams.includes(team) && main && !team.founded && !team.stadium) {
        Object.assign(team, Object.fromEntries(Object.entries(infoboxFacts(main.wikitext)).filter(([, v]) => v)));
      }
    }
  }
  const qids = await wiki.wikidataIds([...new Set(clubArticles.map(canonical))]);

  // ---- 3. season articles that Wikidata links to each club (P5138 "season of club or team") ----
  const qidList = [...new Set([...qids.values()].filter(Boolean))];
  const seasonArticles = new Map(); // `${qid}|${year}` -> [{ lang, title }]
  if (qidList.length) {
    const rows = await wikidataQuery(`SELECT ?club ?lang ?title WHERE {
      VALUES ?club { ${qidList.map((q) => `wd:${q}`).join(' ')} }
      ?item wdt:P5138 ?club .
      ?a schema:about ?item ; schema:inLanguage ?lang ; schema:name ?title ; schema:isPartOf ?site .
      VALUES ?site { <https://en.wikipedia.org/> <https://it.wikipedia.org/> <https://fr.wikipedia.org/> }
    }`, { cacheDir: CACHE, refresh: args.refresh });
    for (const r of rows) {
      const y = seasonYearOf(r.title);
      if (y === undefined || y < from || y > to) continue;
      const key = `${r.club.replace(/^.*\//, '')}|${y}`;
      if (!seasonArticles.has(key)) seasonArticles.set(key, []);
      seasonArticles.get(key).push({ lang: r.lang, title: r.title });
    }
  }

  /** Every article to try for a club in a season, by language. */
  function candidatesFor(s, club) {
    const canon = canonical(club.article);
    const out = { en: new Set([...(club.seasonArticle ? [club.seasonArticle] : []), ...[canon, club.article, club.display].map((n) => `${s.label} ${n} season`)]), it: new Set(), fr: new Set() };
    for (const { lang, title } of seasonArticles.get(`${qids.get(canon)}|${s.startYear}`) ?? []) out[lang]?.add(title);
    return out;
  }
  const wanted = { en: new Set(), it: new Set(), fr: new Set() };
  for (const { season: s, clubs } of plan) for (const c of clubs) for (const [lang, titles] of Object.entries(candidatesFor(s, c))) titles.forEach((t) => wanted[lang].add(t));
  const pages = {};
  for (const lang of Object.keys(wanted)) pages[lang] = await wikis[lang].getPages([...wanted[lang]]);

  // ---- 4. parse every candidate and pick a source for each club-season ----
  const chosen = []; // { season, club, team, lang, page, parsed, n, tried }
  for (const { season: s, clubs } of plan) {
    for (const club of clubs) {
      const options = [];
      const tried = [];
      for (const [lang, titles] of Object.entries(candidatesFor(s, club))) {
        for (const t of titles) {
          const page = pages[lang].get(t);
          if (!page) continue;
          // A guessed title can redirect to the club's main article: only accept pages about this season.
          if (seasonYearOf(page.title) !== s.startYear) continue;
          if (options.some((o) => o.lang === lang && o.page.title === page.title)) continue;
          const parsed = lang === 'en' ? parseSquads(page.wikitext) : PARSERS[lang](page.wikitext);
          options.push({ lang, page, parsed, n: numbered(parsed.rows) });
          tried.push(`${lang}: ${page.title} (${numbered(parsed.rows)} numbered)`);
        }
      }
      const rank = { en: 0, it: 1, fr: 2 };
      const en = options.filter((o) => o.lang === 'en' && o.n >= MIN_SQUAD).sort((a, b) => b.n - a.n)[0];
      const best = en ?? options.sort((a, b) => b.n - a.n || rank[a.lang] - rank[b.lang])[0];
      chosen.push({ season: s, club, team: club.team, tried, ...(best ?? {}) });
    }
  }

  // ---- 5. follow Italian and French player links to English Wikipedia ----
  const toEnglish = {};
  for (const lang of ['it', 'fr']) {
    const titles = chosen.filter((c) => c.lang === lang).flatMap((c) => c.parsed.rows.map((r) => r.wiki).filter(Boolean));
    toEnglish[lang] = titles.length ? await wikis[lang].langLinks(titles, 'en') : new Map();
  }

  // ---- 6. write raw files ----
  const bySeason = new Map(); // season id -> { teams, written, sources: { en, it, fr }, missing }
  for (const c of chosen) {
    const { season: s, team } = c;
    if (!bySeason.has(s.id)) bySeason.set(s.id, { season: s, teams: [], written: 0, sources: { en: 0, it: 0, fr: 0 }, missing: 0 });
    const tally = bySeason.get(s.id);
    tally.teams.push(team.id);
    const label = `${s.label} ${team.name}`;
    if (!c.page) { report.missing.push(`${label}: no season article (tried "${[...candidatesFor(s, c.club).en][0]}" and Wikidata)`); tally.missing++; continue; }
    if (c.n === 0) {
      report.empty.push(`${label}: no numbered squad in ${c.tried.length} article(s): ${c.tried.map((t) => t.replace(/ \(0 numbered\)$/, '')).join('; ')}`);
      tally.missing++;
      continue;
    }
    let rows = c.parsed.rows;
    if (c.lang !== 'en') {
      rows = rows.map((r) => {
        const enTitle = r.wiki ? toEnglish[c.lang].get(r.wiki) : undefined;
        if (r.wiki) enTitle ? report.linked++ : report.unlinked++;
        return { ...r, wiki: enTitle ?? undefined };
      });
    }
    const src = `[${c.page.title}](${articleUrl(c.page.title, c.lang)})${c.lang === 'en' ? '' : ` (${LANG_NAMES[c.lang]})`}`;
    for (const w of c.parsed.warnings) report.warnings.push(`${label}: ${w}`);
    if (c.n < MIN_SQUAD) report.thin.push(`${label}: only ${c.n} numbered players in ${src}`);
    for (const r of rows) if (!r.natOk) report.nat.set(r.nationality, (report.nat.get(r.nationality) ?? 0) + 1);
    const nums = rows.filter((r) => r.section === 'squad').map((r) => r.number).filter((x) => x !== null);
    const dups = [...new Set(nums.filter((x, i) => nums.indexOf(x) !== i))];
    if (dups.length) report.dups.push(`${label}: #${dups.join(', #')}`);
    tally.sources[c.lang]++;

    const out = join(ROOT, 'data-raw', league.id, s.id, `${team.id}.txt`);
    if (existsSync(out) && !args.force) { report.skipped.push(`${s.id}/${team.id}.txt`); continue; }
    if (!dry) {
      mkdirSync(dirname(out), { recursive: true });
      const notes = c.lang === 'en' ? [] : [`from ${LANG_NAMES[c.lang]} Wikipedia; wiki= links are the English articles it links to`];
      writeFileSync(out, rawFile({ source: articleUrl(c.page.title, c.lang), captain: c.parsed.captain, rows, script: SCRIPT, notes }));
    }
    tally.written++;
  }

  // ---- 7. seasons, league seasons, competitions ----
  const teamsIn = new Map(leagueSeasons.filter((l) => l.competition === league.id).map((l) => [l.season, l.teams]));
  for (const { season: s, teams: t } of bySeason.values()) teamsIn.set(s.id, t);
  // The season before the first one we collect: compare by article, without adding those clubs as teams.
  const beforeArticles = clubsBefore && new Set(clubsBefore.map((c) => canonical(c.article)));
  const firstPlan = plan.find((p) => p.season.startYear === from);
  const beforeIds = beforeArticles && firstPlan?.clubs.filter((c) => beforeArticles.has(canonical(c.article))).map((c) => c.team.id);
  for (const { season: s, teams: t } of bySeason.values()) {
    const prev = teamsIn.get(season(s.startYear - 1).id) ?? (s.startYear === from ? beforeIds : undefined);
    upsertLeagueSeason(leagueSeasons, {
      id: `${league.id}-${s.id}`, competition: league.id, season: s.id,
      teams: [...t].sort(), promoted: prev ? t.filter((x) => !prev.includes(x)).sort() : [],
    });
    if (!seasons.some((x) => x.id === s.id)) seasons.push({ ...s, current: false });
  }
  if (!competitions.some((c) => c.id === league.id)) {
    competitions.push({ id: league.id, name: league.name, shortName: league.shortName, country: league.country, tier: 1 });
  }

  // ---- 8. report ----
  const added = newTeams.slice(teamsBefore);
  const tallies = [...bySeason.values()].sort((a, b) => a.season.startYear - b.season.startYear);
  const total = tallies.reduce((a, t) => a + t.teams.length, 0);
  const got = tallies.reduce((a, t) => a + t.teams.length - t.missing, 0);
  const list = (title, items) => (items.length ? [`## ${title} (${items.length})`, '', ...items.map((x) => `- ${x}`), ''] : []);
  const md = [
    `# ${league.name} history collection report`,
    '',
    `Run ${new Date().toISOString()} for ${season(from).label} to ${season(to).label}${dry ? ' (dry run, nothing written)' : ''}.`,
    `Squads found for ${got} of ${total} club-seasons. ${added.length} new club(s) added to teams.json.`,
    `Player links from Italian/French Wikipedia: ${report.linked} matched to an English article, ${report.unlinked} with no English article (matched by name on import).`,
    '',
    '| Season | Clubs | Found | English | Italian | French | Missing | Written |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...tallies.map((t) => `| ${t.season.label} | ${t.teams.length} | ${t.teams.length - t.missing} | ${t.sources.en} | ${t.sources.it} | ${t.sources.fr} | ${t.missing} | ${t.written} |`),
    '',
    ...list('New clubs: set real colours and check name, short name, code, stadium, city and founded', added.map((t) => `\`${t.id}\` ${t.name} (${t.code})${t.badge ? '' : ' (no badge file)'}`)),
    ...list('League article not found', report.noLeague),
    ...list('No season article anywhere (fill in by hand)', report.missing),
    ...list('Season article(s) found but no numbered squad (fill in by hand)', report.empty),
    ...list('Short squads (check)', report.thin),
    ...list('Duplicate numbers in a first-team list (often a mid-season change; check)', report.dups),
    ...list('Unrecognised nationalities (add to scripts/lib/nationalities.mjs)', [...report.nat].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${v})`)),
    ...list('Existing files left alone (use --force to overwrite)', report.skipped),
    ...list('Other warnings', report.warnings),
  ].join('\n');
  mkdirSync(REPORT_DIR, { recursive: true });
  const reportPath = join(REPORT_DIR, `collect-${league.id}-history${dry ? '-dry-run' : ''}.md`);
  writeFileSync(reportPath, md);
  summary.push(`${league.name}: squads for ${got}/${total} club-seasons, ${added.length} new clubs. Report: ${reportPath}`);
  console.log(`  squads for ${got}/${total} club-seasons`);
}

if (!dry) {
  seasons.sort((a, b) => b.startYear - a.startYear);
  writeFileSync(join(DATA, 'seasons.json'), JSON.stringify(seasons, null, 2) + '\n');
  leagueSeasons.sort((a, b) => a.competition.localeCompare(b.competition) || b.season.localeCompare(a.season));
  writeFileSync(join(DATA, 'league-seasons.json'), JSON.stringify(leagueSeasons, null, 2) + '\n');
  writeJsonLines(join(DATA, 'competitions.json'), competitions);
  teams.sort((a, b) => a.name.localeCompare(b.name));
  writeJsonLines(join(DATA, 'teams.json'), teams);
}

console.log('\n' + summary.join('\n'));
if (!dry) console.log('Next: npm run wiki:resolve && npm run import && npm run build');
