#!/usr/bin/env node
/**
 * Collect historical Premier League squad numbers from Wikipedia.
 *
 *   node scripts/collect-premier-league.mjs                  # 1993–94 to 2025–26
 *   node scripts/collect-premier-league.mjs --from 2010 --to 2012
 *   node scripts/collect-premier-league.mjs --force          # overwrite existing raw files
 *   node scripts/collect-premier-league.mjs --refresh        # ignore the download cache
 *   node scripts/collect-premier-league.mjs --dry-run        # parse and report, write nothing
 *
 * Squad numbers were introduced to the Premier League in 1993–94, so that's the default start.
 *
 * For each season it:
 *   1. reads the clubs from the "<season> Premier League" article's league table,
 *   2. reads each "<season> <club> season" article's squad lists,
 *   3. writes data-raw/premier-league/<season>/<team>.txt (skipping files that already exist),
 *   4. adds any new clubs to src/data/teams.json and the season to seasons.json / league-seasons.json,
 *   5. writes a report of anything it couldn't read to data-raw/_reports/.
 *
 * Then run `npm run import` to turn the raw files into site data.
 * Everything collected is marked `verified: false`. Wikipedia is a good start, not the final word.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createWikiClient, articleUrl } from './lib/wikipedia.mjs';
import { parseSquads, clean } from './lib/squad-wikitext.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const COMPETITION = 'premier-league';
const RAW_DIR = join(ROOT, 'data-raw', COMPETITION);
const DATA = join(ROOT, 'src', 'data');
const REPORT_DIR = join(ROOT, 'data-raw', '_reports');
const FIRST_SEASON = 1993; // squad numbers introduced

const { values: args } = parseArgs({
  options: {
    from: { type: 'string', default: String(FIRST_SEASON) },
    to: { type: 'string', default: '2025' },
    force: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
  },
});
const from = Number(args.from);
const to = Number(args.to);
const dry = args['dry-run'];

// ---- seasons ----------------------------------------------------------------

/** 1993 -> { id: "1993-94", label: "1993–94" }; 1999 -> { id: "1999-00", label: "1999–2000" } (Wikipedia's style). */
function season(startYear) {
  const end = startYear + 1;
  const yy = String(end).slice(2);
  return {
    id: `${startYear}-${yy}`,
    label: end % 100 === 0 ? `${startYear}–${end}` : `${startYear}–${yy}`,
    startYear,
    endYear: end,
  };
}

// ---- teams ------------------------------------------------------------------

const readJson = (f) => JSON.parse(readFileSync(join(DATA, f), 'utf8'));
const teams = readJson('teams.json');
const teamByWiki = new Map(teams.filter((t) => t.wiki).map((t) => [t.wiki, t]));
const teamById = new Map(teams.map((t) => [t.id, t]));
const newTeams = [];

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** "Swansea City A.F.C." -> "Swansea City"; "AFC Bournemouth" -> "Bournemouth". */
const clubName = (article) => article.replace(/\s*\(.*\)$/, '').replace(/^A\.?F\.?C\.?\s+/i, '').replace(/\s+(A\.?F\.?C\.?|F\.?C\.?)$/i, '').trim();

function teamFor(article, display, code) {
  const known = teamByWiki.get(article);
  if (known) return known;
  const id = slugify(clubName(article));
  const byId = teamById.get(id);
  if (byId) {
    // Same club under a variant link (e.g. "Aston Villa" vs "Aston Villa F.C."). Keep any canonical title we already have.
    byId.wiki ??= article;
    teamByWiki.set(article, byId);
    return byId;
  }
  const usedCodes = new Set(teams.map((t) => t.code));
  let c = (code || clubName(article).replace(/[^A-Za-z]/g, '').slice(0, 3)).toUpperCase().slice(0, 3);
  for (let i = 0; usedCodes.has(c); i++) c = c.slice(0, 2) + String.fromCharCode(65 + i);
  const badge = `/badges/england/${id}.svg`;
  const team = {
    id,
    name: clubName(article),
    shortName: display || clubName(article),
    code: c,
    // Placeholder colours: fill in real ones by hand (see the report).
    colors: { primary: '#1F2A44', secondary: '#FFFFFF' },
    country: 'england',
    ...(existsSync(join(ROOT, 'public', badge)) ? { badge } : {}),
    wiki: article,
  };
  teams.push(team);
  teamByWiki.set(article, team);
  teamById.set(id, team);
  newTeams.push(team);
  return team;
}

/** Clubs in a season, from the league table's name_XXX=[[Article|Display]] entries. */
function clubsFromLeagueTable(wikitext) {
  const clubs = new Map();
  for (const m of wikitext.matchAll(/\|\s*name_([A-Za-z0-9]+)\s*=\s*\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    const [, code, article, display] = m;
    if (!clubs.has(article)) clubs.set(article, { code, article: article.trim(), display: clean(display ?? article) });
  }
  return [...clubs.values()];
}

// ---- raw file output --------------------------------------------------------

const field = (s) => String(s).replace(/[|\n]/g, ' ').trim();

function rawFile({ source, captain, rows }) {
  const line = (r) => [
    r.number ?? '-',
    field(r.name),
    r.position,
    field(r.nationality),
    ...(r.wiki ? [`wiki=${field(r.wiki)}`] : []),
    ...(r.loanClub ? [`club=${field(r.loanClub)}`] : []),
  ].join('|');
  const section = (name, list) => (list.length ? [`[${name}]`, ...list.map(line)] : []);
  const byNumber = (a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name);
  return [
    `# source: ${source}`,
    `# verified: false`,
    ...(captain ? [`# captain: ${captain}`] : []),
    `# collected: ${new Date().toISOString().slice(0, 10)} by scripts/collect-premier-league.mjs`,
    ...section('squad', rows.filter((r) => r.section === 'squad').sort(byNumber)),
    ...section('loaned-out', rows.filter((r) => r.section === 'loaned-out').sort(byNumber)),
    ...section('left', rows.filter((r) => r.section === 'left').sort(byNumber)),
    '',
  ].join('\n');
}

// ---- main -------------------------------------------------------------------

const wiki = createWikiClient({ cacheDir: join(ROOT, 'data-raw', '.cache', 'wikipedia'), refresh: args.refresh });
const report = { missingLeague: [], missingClubSeason: [], empty: [], thin: [], skipped: [], natUnknown: new Map(), duplicateNumbers: [], warnings: [] };
const seasonsOut = [];

const years = [];
for (let y = from; y <= to; y++) years.push(y);

console.log(`Collecting Premier League squads ${season(from).label} to ${season(to).label}…`);
console.log('Step 1: league tables');
const leagueTitles = years.flatMap((y) => [`${season(y).label} Premier League`, `${season(y).label} FA Premier League`]);
const leaguePages = await wiki.getPages(leagueTitles);

const plan = []; // { season, clubs, leagueTitle }
for (const y of years) {
  const s = season(y);
  const page = leaguePages.get(`${s.label} Premier League`) ?? leaguePages.get(`${s.label} FA Premier League`);
  if (!page) { report.missingLeague.push(s.label); continue; }
  // The same club can be linked two ways in one table ("Aston Villa" and "Aston Villa F.C."): keep one.
  const byTeam = new Map();
  for (const c of clubsFromLeagueTable(page.wikitext)) {
    const id = teamFor(c.article, c.display, c.code).id;
    if (!byTeam.has(id)) byTeam.set(id, c);
  }
  const clubs = [...byTeam.values()];
  const expected = y <= 1994 ? 22 : 20;
  if (clubs.length !== expected) report.warnings.push(`${s.label}: league table gave ${clubs.length} clubs, expected ${expected}`);
  plan.push({ season: s, clubs, leagueTitle: page.title });
}

console.log('Step 2: club season articles');
/** Title variants to try for a club's season article, best first. Clubs' suffixes changed over time (Leeds United A.F.C. → F.C.). */
function clubTitles(s, club) {
  const base = teamFor(club.article, club.display, club.code).wiki;
  const name = clubName(base);
  const variants = [base, club.article, `${name} F.C.`, `${name} A.F.C.`, `AFC ${name}`, name];
  return [...new Set(variants)].map((v) => `${s.label} ${v} season`);
}
const clubPages = await wiki.getPages(plan.flatMap((p) => p.clubs.flatMap((c) => clubTitles(p.season, c))));

console.log('Step 3: parsing squads');
let written = 0;
for (const { season: s, clubs } of plan) {
  const seasonTeams = [];
  for (const club of clubs) {
    const team = teamFor(club.article, club.display, club.code);
    seasonTeams.push(team.id);
    const titles = clubTitles(s, club);
    const page = titles.map((t) => clubPages.get(t)).find(Boolean);
    if (!page) { report.missingClubSeason.push(`${s.label} ${team.name}: no article (tried "${titles[0]}" and variants)`); continue; }

    const { rows, captain, warnings } = parseSquads(page.wikitext);
    for (const w of warnings) report.warnings.push(`${s.label} ${team.name}: ${w}`);
    const squad = rows.filter((r) => r.section === 'squad');
    if (squad.length === 0) { report.empty.push(`${s.label} ${team.name}: no squad list found in [${page.title}](${articleUrl(page.title)})`); continue; }
    if (squad.length < 15) report.thin.push(`${s.label} ${team.name}: only ${squad.length} first-team players`);
    for (const r of rows) if (!r.natOk) report.natUnknown.set(r.nationality, (report.natUnknown.get(r.nationality) ?? 0) + 1);
    const nums = squad.map((r) => r.number).filter((n) => n !== null);
    const dups = [...new Set(nums.filter((n, i) => nums.indexOf(n) !== i))];
    if (dups.length) report.duplicateNumbers.push(`${s.label} ${team.name}: #${dups.join(', #')}`);

    const out = join(RAW_DIR, s.id, `${team.id}.txt`);
    if (existsSync(out) && !args.force) { report.skipped.push(`${s.id}/${team.id}.txt`); continue; }
    if (!dry) {
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, rawFile({ source: articleUrl(page.title), captain, rows }));
    }
    written++;
  }
  seasonsOut.push({ season: s, teams: seasonTeams });
}

// ---- seasons, league seasons, teams -----------------------------------------

if (!dry) {
  const seasons = readJson('seasons.json');
  for (const { season: s } of seasonsOut) {
    if (!seasons.some((x) => x.id === s.id)) seasons.push({ ...s, current: false });
  }
  seasons.sort((a, b) => b.startYear - a.startYear);
  writeFileSync(join(DATA, 'seasons.json'), JSON.stringify(seasons, null, 2) + '\n');

  const leagueSeasons = readJson('league-seasons.json');
  const teamsIn = new Map(leagueSeasons.filter((l) => l.competition === COMPETITION).map((l) => [l.season, l.teams]));
  for (const { season: s, teams: t } of seasonsOut) teamsIn.set(s.id, t);
  for (const { season: s, teams: t } of seasonsOut) {
    const id = `${COMPETITION}-${s.id}`;
    const prev = teamsIn.get(season(s.startYear - 1).id);
    const entry = {
      id,
      competition: COMPETITION,
      season: s.id,
      teams: [...t].sort(),
      promoted: prev ? t.filter((x) => !prev.includes(x)).sort() : [],
    };
    const i = leagueSeasons.findIndex((l) => l.id === id);
    if (i >= 0) leagueSeasons[i] = { ...leagueSeasons[i], ...entry, notes: leagueSeasons[i].notes };
    else leagueSeasons.push(entry);
  }
  leagueSeasons.sort((a, b) => a.competition.localeCompare(b.competition) || b.season.localeCompare(a.season));
  writeFileSync(join(DATA, 'league-seasons.json'), JSON.stringify(leagueSeasons, null, 2) + '\n');

  teams.sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(join(DATA, 'teams.json'), '[\n' + teams.map((t) => '  ' + JSON.stringify(t)).join(',\n') + '\n]\n');
}

// ---- report -----------------------------------------------------------------

const list = (title, items) => (items.length ? [`## ${title} (${items.length})`, '', ...items.map((i) => `- ${i}`), ''] : []);
const md = [
  `# Premier League collection report`,
  '',
  `Run ${new Date().toISOString()} for ${season(from).label} to ${season(to).label}${dry ? ' (dry run, nothing written)' : ''}.`,
  `Wrote ${written} squad file(s). ${newTeams.length} new club(s) added to teams.json.`,
  '',
  ...list('New clubs: set real colours, code, stadium, city, founded and badge', newTeams.map((t) => `\`${t.id}\` ${t.name}${t.badge ? '' : ' (no badge file)'}`)),
  ...list('League table not found', report.missingLeague),
  ...list('No club season article (fill in by hand)', report.missingClubSeason),
  ...list('Article found but no squad list parsed (fill in by hand)', report.empty),
  ...list('Suspiciously short squads (check)', report.thin),
  ...list('Duplicate numbers in a first-team list (check)', report.duplicateNumbers),
  ...list('Unrecognised nationalities (add to scripts/lib/nationalities.mjs)', [...report.natUnknown].map(([n, c]) => `${n} (${c})`)),
  ...list('Existing files left alone (use --force to overwrite)', report.skipped),
  ...list('Other warnings', report.warnings),
].join('\n');
mkdirSync(REPORT_DIR, { recursive: true });
const reportPath = join(REPORT_DIR, `collect-${COMPETITION}${dry ? '-dry-run' : ''}.md`);
writeFileSync(reportPath, md);

console.log(`\nDone. ${written} squad file(s)${dry ? ' parsed' : ' written'}, ${newTeams.length} new club(s).`);
console.log(`Missing: ${report.missingClubSeason.length} articles, ${report.empty.length} unparsed. Report: ${reportPath}`);
if (!dry) console.log('Next: npm run wiki:resolve && npm run import && npm run build');
