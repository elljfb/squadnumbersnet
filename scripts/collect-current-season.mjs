#!/usr/bin/env node
/**
 * Collect the current season's squad numbers for a league from Wikipedia.
 *
 *   node scripts/collect-current-season.mjs --league serie-a
 *   node scripts/collect-current-season.mjs --league la-liga --league bundesliga --league ligue-1
 *   node scripts/collect-current-season.mjs --all              # Serie A, La Liga, Bundesliga, Ligue 1
 *   node scripts/collect-current-season.mjs --all --dry-run    # parse and report, write nothing
 *   node scripts/collect-current-season.mjs --all --force      # overwrite existing raw files
 *   node scripts/collect-current-season.mjs --all --refresh    # ignore the download cache
 *   node scripts/collect-current-season.mjs --league serie-a --season 2025   # another season
 *
 * Leagues are configured in scripts/lib/leagues.mjs. For each league it:
 *   1. reads the clubs from the "<season> <League>" article's league table (falling back to its
 *      clubs/stadiums table early in a season), and last season's article to work out who was promoted,
 *   2. reads each club's squad from its main Wikipedia article ("Current squad" / "Out on loan"),
 *      which is kept most up to date, or from "<season> <Club> season" if that has no usable squad,
 *   3. writes data-raw/<league>/<season>/<team>.txt (skipping files that already exist),
 *   4. adds the league to competitions.json, new clubs to teams.json (with badge, stadium and
 *      founded year where it can find them), and the league season to league-seasons.json,
 *   5. writes a report of anything it couldn't read to data-raw/_reports/.
 *
 * Then run `npm run import` to turn the raw files into site data.
 * Everything collected is marked `verified: false`.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createWikiClient, articleUrl } from './lib/wikipedia.mjs';
import { parseSquads } from './lib/squad-wikitext.mjs';
import { LEAGUES } from './lib/leagues.mjs';
import {
  season, readJson as readJsonFile, writeJsonLines, upsertLeagueSeason, createTeamRegistry, badgeIndex,
  infoboxFacts, clubsOfLeague as clubsOfLeagueIn, rawFile as rawFileOf,
} from './lib/collect-common.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'src', 'data');
const BADGES = join(ROOT, 'public', 'badges');
const REPORT_DIR = join(ROOT, 'data-raw', '_reports');
const DEFAULT_LEAGUES = ['serie-a', 'la-liga', 'bundesliga', 'ligue-1'];
const MIN_SQUAD = 15;

const { values: args } = parseArgs({
  options: {
    league: { type: 'string', multiple: true, default: [] },
    all: { type: 'boolean', default: false },
    season: { type: 'string' },
    force: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});
const dry = args['dry-run'];
const leagueIds = args.all ? DEFAULT_LEAGUES : args.league;
if (!leagueIds.length) {
  console.error(`Pass --league <id> (one or more) or --all. Leagues: ${Object.keys(LEAGUES).join(', ')}`);
  process.exit(1);
}
for (const id of leagueIds) if (!LEAGUES[id]) { console.error(`Unknown league "${id}". Known: ${Object.keys(LEAGUES).join(', ')}`); process.exit(1); }

// ---- seasons and teams ------------------------------------------------------

const readJson = (f) => readJsonFile(DATA, f);
const seasons = readJson('seasons.json');
const current = seasons.find((s) => s.current);
const target = season(args.season ? Number(args.season) : current.startYear);
const previous = season(target.startYear - 1);

const teams = readJson('teams.json');
const { teamFor, newTeams } = createTeamRegistry(teams, badgeIndex(BADGES));
const clubsOfLeague = (wikitext) => clubsOfLeagueIn(wiki, wikitext);
const rawFile = (o) => rawFileOf({ ...o, script: 'scripts/collect-current-season.mjs' });

// ---- main -------------------------------------------------------------------

const wiki = createWikiClient({ cacheDir: join(ROOT, 'data-raw', '.cache', 'wikipedia'), refresh: args.refresh });
const competitions = readJson('competitions.json');
const leagueSeasons = readJson('league-seasons.json');
const summary = [];

for (const leagueId of leagueIds) {
  const league = LEAGUES[leagueId];
  const report = { warnings: [], missing: [], empty: [], thin: [], dups: [], nat: new Map(), skipped: [], sources: [] };
  const teamsBefore = newTeams.length;
  console.log(`\n== ${league.name} ${target.label} ==`);

  const pages = await wiki.getPages([league.article(target.label), league.article(previous.label)]);
  const page = pages.get(league.article(target.label));
  if (!page) { console.log(`  No article "${league.article(target.label)}". Skipped.`); summary.push(`${league.name}: no league article`); continue; }
  const { clubs, from } = await clubsOfLeague(page.wikitext);
  console.log(`  ${clubs.length} clubs (from the ${from})`);
  if (clubs.length !== league.clubs) report.warnings.push(`League article gave ${clubs.length} clubs (from the ${from}), expected ${league.clubs}. Check the list below.`);

  const prevPage = pages.get(league.article(previous.label));
  // Last season's clubs, by final article title (the two articles may link a club via different redirects).
  const prevClubs = prevPage ? (await clubsOfLeague(prevPage.wikitext)).clubs : [];
  const prevResolved = await wiki.getPages(prevClubs.map((c) => c.article));
  const prevArticles = new Set(prevClubs.flatMap((c) => [c.article, prevResolved.get(c.article)?.title].filter(Boolean)));

  // Main club articles first, then "<season> <club> season" articles as a fallback.
  const clubPages = await wiki.getPages(clubs.map((c) => c.article));
  const seasonTitle = (c) => `${target.label} ${clubPages.get(c.article)?.title ?? c.article} season`;
  const seasonPages = await wiki.getPages(clubs.map(seasonTitle));

  const seasonTeams = [];
  const promoted = [];
  let written = 0;
  for (const club of clubs) {
    const main = clubPages.get(club.article);
    const article = main?.title ?? club.article; // follow redirects to the canonical title
    const team = teamFor(article, club.display, club.code, league);
    if (newTeams.includes(team) && main) Object.assign(team, Object.fromEntries(Object.entries(infoboxFacts(main.wikitext)).filter(([, v]) => v)));
    seasonTeams.push(team.id);
    if (prevPage && !prevArticles.has(club.article) && !prevArticles.has(article)) promoted.push(team.id);

    // Pick the source with a usable first-team list: the club article (current), else the season article.
    const candidates = [main, seasonPages.get(seasonTitle(club))].filter(Boolean);
    let chosen;
    for (const p of candidates) {
      const parsed = parseSquads(p.wikitext);
      const n = parsed.rows.filter((r) => r.section === 'squad').length;
      if (!chosen || n > chosen.n) chosen = { page: p, parsed, n };
      if (n >= MIN_SQUAD) break;
    }
    if (!chosen) { report.missing.push(`${team.name}: no article "${club.article}"`); continue; }
    const { page: src, parsed: { rows, captain, warnings }, n } = chosen;
    for (const w of warnings) report.warnings.push(`${team.name}: ${w}`);
    if (n === 0) { report.empty.push(`${team.name}: no squad list found in [${src.title}](${articleUrl(src.title)})`); continue; }
    if (n < MIN_SQUAD) report.thin.push(`${team.name}: only ${n} first-team players in [${src.title}](${articleUrl(src.title)})`);
    report.sources.push(`${team.name}: [${src.title}](${articleUrl(src.title)}), ${n} players`);
    for (const r of rows) if (!r.natOk) report.nat.set(r.nationality, (report.nat.get(r.nationality) ?? 0) + 1);
    const nums = rows.filter((r) => r.section === 'squad').map((r) => r.number).filter((x) => x !== null);
    const dups = [...new Set(nums.filter((x, i) => nums.indexOf(x) !== i))];
    if (dups.length) report.dups.push(`${team.name}: #${dups.join(', #')}`);
    const unnumbered = rows.filter((r) => r.section === 'squad' && r.number === null).length;
    if (unnumbered > 3) report.warnings.push(`${team.name}: ${unnumbered} first-team players without a number (the source may not list numbers)`);

    const out = join(ROOT, 'data-raw', league.id, target.id, `${team.id}.txt`);
    if (existsSync(out) && !args.force) { report.skipped.push(`${target.id}/${team.id}.txt`); continue; }
    if (!dry) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, rawFile({ source: articleUrl(src.title), captain, rows }));
    }
    written++;
    console.log(`  ${team.name.padEnd(28)} ${String(n).padStart(2)} players  (${src.title === article ? 'club article' : 'season article'})`);
  }

  // competitions.json and league-seasons.json
  if (!competitions.some((c) => c.id === league.id)) {
    competitions.push({ id: league.id, name: league.name, shortName: league.shortName, country: league.country, tier: 1 });
  }
  const lsId = `${league.id}-${target.id}`;
  const entry = { id: lsId, competition: league.id, season: target.id, teams: [...seasonTeams].sort(), promoted: prevPage ? promoted.sort() : [] };
  upsertLeagueSeason(leagueSeasons, entry);
  if (!prevPage) report.warnings.push(`No "${league.article(previous.label)}" article, so promoted clubs weren't worked out.`);

  // Report for this league
  const added = newTeams.slice(teamsBefore);
  const list = (title, items) => (items.length ? [`## ${title} (${items.length})`, '', ...items.map((x) => `- ${x}`), ''] : []);
  const md = [
    `# ${league.name} ${target.label} collection report`,
    '',
    `Run ${new Date().toISOString()}${dry ? ' (dry run, nothing written)' : ''}. Clubs from the ${from}.`,
    `Wrote ${written} squad file(s). ${added.length} new club(s) added to teams.json.`,
    '',
    ...list('New clubs: set real colours and check name, short name, code, stadium, city and founded', added.map((t) => `\`${t.id}\` ${t.name} (${t.code})${t.badge ? '' : ' (no badge file)'}`)),
    ...list('Promoted (not in last season\'s article)', promoted),
    ...list('No article (fill in by hand)', report.missing),
    ...list('Article found but no squad list parsed (fill in by hand)', report.empty),
    ...list('Suspiciously short squads (check)', report.thin),
    ...list('Duplicate numbers in a first-team list (check)', report.dups),
    ...list('Unrecognised nationalities (add to scripts/lib/nationalities.mjs)', [...report.nat].map(([k, v]) => `${k} (${v})`)),
    ...list('Existing files left alone (use --force to overwrite)', report.skipped),
    ...list('Other warnings', report.warnings),
    ...list('Sources', report.sources),
  ].join('\n');
  mkdirSync(REPORT_DIR, { recursive: true });
  const reportPath = join(REPORT_DIR, `collect-${league.id}-${target.id}${dry ? '-dry-run' : ''}.md`);
  writeFileSync(reportPath, md);
  summary.push(`${league.name}: ${written}/${clubs.length} squads, ${added.length} new clubs, ${report.empty.length + report.missing.length} unparsed. Report: ${reportPath}`);
}

if (!dry) {
  writeJsonLines(join(DATA, 'competitions.json'), competitions);
  leagueSeasons.sort((a, b) => a.competition.localeCompare(b.competition) || b.season.localeCompare(a.season));
  writeFileSync(join(DATA, 'league-seasons.json'), JSON.stringify(leagueSeasons, null, 2) + '\n');
  teams.sort((a, b) => a.name.localeCompare(b.name));
  writeJsonLines(join(DATA, 'teams.json'), teams);
}

console.log('\n' + summary.join('\n'));
if (!dry) console.log('Next: npm run wiki:resolve && npm run import && npm run build');
