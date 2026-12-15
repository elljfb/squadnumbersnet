/**
 * Shared by the collectors for leagues other than the Premier League (current season and history):
 * seasons, matching clubs to teams.json, reading league tables, and writing raw squad files.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clean, templates } from './squad-wikitext.mjs';
import { TEAM_ID_ALIASES } from './leagues.mjs';

// ---- seasons ----------------------------------------------------------------

/** 2026 -> { id: "2026-27", label: "2026–27", … }; 1999 -> "1999–2000" (Wikipedia's style). */
export function season(startYear) {
  const end = startYear + 1;
  const yy = String(end).slice(2);
  return { id: `${startYear}-${yy}`, label: end % 100 === 0 ? `${startYear}–${end}` : `${startYear}–${yy}`, startYear, endYear: end };
}

// ---- data files -------------------------------------------------------------

export const readJson = (dataDir, f) => JSON.parse(readFileSync(join(dataDir, f), 'utf8'));

/** One object per line, as the hand-edited files are kept. */
export const writeJsonLines = (path, list) => writeFileSync(path, '[\n' + list.map((x) => '  ' + JSON.stringify(x)).join(',\n') + '\n]\n');

/** Add or update a league season entry, keeping any hand-written notes. */
export function upsertLeagueSeason(leagueSeasons, entry) {
  const i = leagueSeasons.findIndex((l) => l.id === entry.id);
  if (i >= 0) leagueSeasons[i] = { ...leagueSeasons[i], ...entry, notes: leagueSeasons[i].notes };
  else leagueSeasons.push(entry);
}

// ---- teams ------------------------------------------------------------------

export const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase()
  .replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Words clubs wear around their name: "1. FC Köln", "SSC Napoli", "Toulouse FC", "Angers SCO". */
const CLUB_TOKENS = new Set(['fc', 'cf', 'afc', 'ac', 'as', 'ss', 'ssc', 'ssd', 'us', 'acf', 'sc', 'sco', 'sv', 'vfl', 'vfb', 'tsg', 'fsv', 'bv', 'rc', 'rcd', 'ud', 'cd', 'sd', 'ca', 'ogc', 'aj', 'club', 'calcio', 'de', 'futbol', 'football', '1', '1899', '1846', '1907', '1913', '05', '1909', '29']);

/** Ids to try for a club, best first: full slug, alias, then with club words stripped from either end. */
export function idCandidates(name) {
  const full = slugify(name);
  const words = full.split('-');
  let a = 0, b = words.length;
  while (a < b - 1 && CLUB_TOKENS.has(words[a])) a++;
  while (b > a + 1 && CLUB_TOKENS.has(words[b - 1])) b--;
  const core = words.slice(a, b).join('-');
  return [...new Set([full, TEAM_ID_ALIASES[full], core, TEAM_ID_ALIASES[core]].filter(Boolean))];
}

/** All badge files, by file name without .svg -> { path: "/badges/<folder>/<name>.svg", folder }. */
export function badgeIndex(badgesDir) {
  const files = new Map();
  for (const folder of readdirSync(badgesDir, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    for (const f of readdirSync(join(badgesDir, folder.name)).filter((f) => f.endsWith('.svg'))) {
      const key = f.replace(/\.svg$/, '');
      if (!files.has(key) || folder.name === 'england') files.set(key, { path: `/badges/${folder.name}/${f}`, folder: folder.name });
    }
  }
  return files;
}

/**
 * Matches clubs (by their canonical English Wikipedia article) to teams.json, adding new teams with
 * placeholder colours. `teams` is mutated; `newTeams` lists what was added.
 */
export function createTeamRegistry(teams, badgeFiles) {
  const teamByWiki = new Map(teams.filter((t) => t.wiki).map((t) => [t.wiki, t]));
  const teamById = new Map(teams.map((t) => [t.id, t]));
  const newTeams = [];

  function teamFor(article, display, code, league) {
    const known = teamByWiki.get(article);
    if (known) return known;
    const candidates = [...idCandidates(display), ...idCandidates(article.replace(/\s*\(.*\)$/, ''))];
    // An existing team with one of these ids and no conflicting wiki title is the same club.
    for (const c of candidates) {
      const t = teamById.get(c);
      if (t && (!t.wiki || t.wiki === article) && t.country !== 'england') { t.wiki ??= article; teamByWiki.set(article, t); return t; }
    }
    // Prefer the id of a badge file the user has already named; otherwise the shortest readable id.
    const withBadge = candidates.find((c) => badgeFiles.get(c)?.folder === league.badgeFolder) ?? candidates.find((c) => badgeFiles.has(c));
    // No badge yet: the common name without club words ("SC Paderborn" -> paderborn, "Racing Santander" -> racing-santander).
    let id = withBadge ?? idCandidates(display).at(-1);
    if (teamById.has(id)) id = `${id}-${league.badgeFolder}`; // a different club already has this id (e.g. an English namesake)
    for (let i = 2; teamById.has(id); i++) id = `${id.replace(/-\d+$/, '')}-${i}`;
    const badge = badgeFiles.get(id);
    // The league table's own abbreviation (not shown on the site yet, so it needn't be unique).
    const c = (code?.length === 3 ? code : display.normalize('NFD').replace(/[^A-Za-z]/g, '')).toUpperCase().slice(0, 3);
    const team = {
      id,
      name: display,
      shortName: display,
      code: c,
      colors: { primary: '#1F2A44', secondary: '#FFFFFF' }, // placeholders: set real ones by hand (see report)
      country: badge?.folder ?? league.badgeFolder,
      ...(badge ? { badge: badge.path } : {}),
      wiki: article,
    };
    teams.push(team);
    teamByWiki.set(article, team);
    teamById.set(id, team);
    newTeams.push(team);
    return team;
  }

  return { teamFor, newTeams };
}

/** Stadium and founded year from a club article's infobox, for new teams. */
export function infoboxFacts(wikitext) {
  const field = (name) => wikitext.match(new RegExp(`^\\s*\\|\\s*${name}\\s*=\\s*(.+)$`, 'mi'))?.[1];
  const ground = field('ground') ?? field('stadium');
  const founded = field('founded') ?? field('established');
  const stadium = ground ? clean(ground.replace(/<br\s*\/?>.*/i, '')).replace(/\s*\(.*$/, '').trim() : undefined;
  const year = founded ? Number(clean(founded).match(/\b(1[89]\d\d|20[0-2]\d)\b/)?.[1]) : undefined;
  return { stadium: stadium || undefined, founded: year || undefined };
}

// ---- league articles --------------------------------------------------------

/** name_XXX=[[Article|Display]] entries of a league table (Module:Sports table). */
export function clubsFromTableEntries(wikitext) {
  // Only the first standings table: articles also have play-off tables and results grids with their own codes.
  for (const t of templates(wikitext)) {
    if (/^#invoke:\s*sports table\s*\|/i.test(t.body.trim())) {
      const clubs = clubsFromNameEntries(t.body);
      if (clubs.length >= 10) return clubs;
    }
  }
  return clubsFromNameEntries(wikitext);
}

function clubsFromNameEntries(wikitext) {
  // Keyed by the table's own code: a club can appear twice under different links (standings and
  // results grid: "A.C. Milan" and "AC Milan"). The first entry, the standings, wins.
  const clubs = new Map();
  for (const m of wikitext.matchAll(/\|\s*name_([^\s=|]+)\s*=\s*(?:\{\{\s*(?:nobr|nowrap|small)\s*\|\s*)?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    const [, rawCode, link, display] = m;
    // Some tables link the club's season article ("1996–97 Atalanta BC season"): keep it, and use the club.
    const seasonLink = link.trim().match(/^\d{4}[–-]\d{2,4} (.+) season$/);
    const article = seasonLink ? seasonLink[1] : link.trim();
    const key = rawCode.trim() || article;
    if (!clubs.has(key)) clubs.set(key, { code: rawCode.normalize('NFD').replace(/[^A-Za-z0-9]/g, ''), article, display: clean(display ?? article), ...(seasonLink ? { seasonArticle: link.trim() } : {}) });
  }
  return [...clubs.values()];
}

/** The "Stadiums and locations" table: the first link in each row's first cell. */
export function clubsFromStadiumTable(wikitext) {
  const heads = [...wikitext.matchAll(/^(={2,4})\s*(.*?)\s*\1\s*$/gm)];
  const start = heads.find((h) => /stadi|venues|locations/i.test(clean(h[2])));
  const table = start && wikitext.slice(start.index).match(/^\{\|[^\n]*\n([\s\S]*?)^\|\}/m);
  if (!table) return [];
  const clubs = new Map();
  for (const row of table[1].split(/^\|-.*$/m)) {
    const first = row.split('\n').find((l) => /^\|(?!\+)/.test(l));
    const m = first?.split('||')[0].match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
    if (m && !/^(file|image):/i.test(m[1]) && !clubs.has(m[1].trim())) clubs.set(m[1].trim(), { code: '', article: m[1].trim(), display: clean(m[2] ?? m[1]) });
  }
  return [...clubs.values()];
}

/**
 * Clubs in a league season: the league table in the article, or in the "{{<season> <League> table}}"
 * template it transcludes, else the stadiums table (early in a season, before a table exists).
 */
export async function clubsOfLeague(wiki, wikitext) {
  let clubs = clubsFromTableEntries(wikitext);
  if (clubs.length) return { clubs, from: 'league table' };
  const tpl = wikitext.match(/\{\{\s*(\d{4}[–-]\d{2,4} [^{}|]+? table)\s*\}\}/)?.[1];
  if (tpl) {
    const page = (await wiki.getPages([`Template:${tpl}`])).get(`Template:${tpl}`);
    clubs = page ? clubsFromTableEntries(page.wikitext) : [];
    if (clubs.length) return { clubs, from: `league table (Template:${tpl})` };
  }
  clubs = clubsFromStadiumTable(wikitext);
  return { clubs, from: clubs.length ? 'stadiums table' : 'nothing' };
}

// ---- raw file output --------------------------------------------------------

const fieldOut = (s) => String(s).replace(/[|\n]/g, ' ').trim();

/** A data-raw squad file. `script` names the collector in the header. */
export function rawFile({ source, captain, rows, script, notes = [] }) {
  const line = (r) => [
    r.number ?? '-', fieldOut(r.name), r.position, fieldOut(r.nationality),
    ...(r.wiki ? [`wiki=${fieldOut(r.wiki)}`] : []),
    ...(r.loanClub ? [`club=${fieldOut(r.loanClub)}`] : []),
  ].join('|');
  const section = (name, list) => (list.length ? [`[${name}]`, ...list.map(line)] : []);
  const byNumber = (a, b) => (a.number ?? 999) - (b.number ?? 999) || a.name.localeCompare(b.name);
  return [
    `# source: ${source}`,
    `# verified: false`,
    ...(captain ? [`# captain: ${captain}`] : []),
    `# collected: ${new Date().toISOString().slice(0, 10)} by ${script}`,
    ...notes.map((n) => `# note: ${n}`),
    ...section('squad', rows.filter((r) => r.section === 'squad').sort(byNumber)),
    ...section('loaned-out', rows.filter((r) => r.section === 'loaned-out').sort(byNumber)),
    ...section('left', rows.filter((r) => r.section === 'left').sort(byNumber)),
    '',
  ].join('\n');
}
