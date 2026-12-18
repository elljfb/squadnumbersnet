#!/usr/bin/env node
/**
 * Import raw squad lists into the site's JSON data.
 *
 *   data-raw/<competition>/<season>/<team>.txt
 *     -> src/data/players.json                         (registry of every player, one stable id each)
 *     -> src/data/squads/<season>/<competition>/<team>.json
 *
 * Raw file format:
 *
 *   # asOf: 2026-09-03                 (date the list was correct)
 *   # source: https://...              (where it came from)
 *   # verified: true|false             (checked line-by-line against the source?)
 *   # captain: Martin Ødegaard         (must match a name below)
 *   [squad]
 *   7|Bukayo Saka|FW|England
 *   12|Promise David|FW|Canada|loan=Union Saint-Gilloise    (on loan IN from that club)
 *   [loaned-out]
 *   22|Ethan Nwaneri|FW|England|loan=Borussia Dortmund       (on loan OUT to that club)
 *   -|Some Player|DF|Spain                                   ("-" = no number)
 *   [left]
 *   15|Anders Limpar|MF|Sweden|club=Everton                  (left during the season, moved to that club)
 *
 * Optional extra fields:
 *   id=xxxxxx    pin the row to an existing player id (two people share a name, or a name is spelled differently)
 *   wiki=Title   the player's English Wikipedia article. Matched first, so same-named players stay apart.
 *   club=Name    the other club (same as loan=): loaned from, loaned to, or moved to, depending on the section.
 *
 * Player ids are random, 6 characters, and never change once issued. Matching order:
 * id= override, then wiki=, then name (only to a player whose wiki is unset or the same, whose
 * nationality agrees, and who could be the same person: see "Telling namesakes apart" below).
 * Every name-only match onto a player from another source is logged for review.
 *
 * A player's position is the one they're listed under most often. Nationality is the newest one.
 */
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join, basename, dirname, relative } from 'node:path';
import { randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { nationalityFrom } from './lib/nationalities.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
const DATA = join(ROOT, 'src', 'data');
const PLAYERS_FILE = join(DATA, 'players.json');

// No 0/o, 1/i/l, u: unambiguous when read aloud or typed from a URL.
const ID_ALPHABET = '23456789abcdefghjkmnpqrstvwxyz';
const ID_LENGTH = 6;

const POSITIONS = new Set(['GK', 'DF', 'MF', 'FW']);

const normaliseName = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ø/gi, 'o').replace(/đ/gi, 'd')
    .replace(/ł/gi, 'l').replace(/ß/g, 'ss').replace(/ı/g, 'i').toLowerCase().trim();

const slugify = (s) => normaliseName(s).replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function newId(taken) {
  for (;;) {
    let id = '';
    for (let i = 0; i < ID_LENGTH; i++) id += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
    if (!taken.has(id)) { taken.add(id); return id; }
  }
}

/** Footnote markers that sources put next to names ("Jonny ‡", "Smith*"). */
const cleanName = (s) => s
  .replace(/[†‡§¶*^#~¤°♦★]+/g, '')
  .replace(/\s*\([^()]*\)\s*$/, '') // "(calciatore)", "(II)"
  .replace(/\s+U-?\d{2}$/, '')
  .replace(/\s+/g, ' ').trim();

/**
 * Wikipedia titles that redirect to another article (data-raw/_wiki-titles.json, made by
 * scripts/resolve-wiki-titles.mjs). Players are matched on the article a title leads to, so
 * "Jonny (footballer)" and "Jonny Otto" are one person.
 */
const WIKI_TITLES_FILE = join(RAW, '_wiki-titles.json');
const wikiTitles = existsSync(WIKI_TITLES_FILE) ? JSON.parse(readFileSync(WIKI_TITLES_FILE, 'utf8')) : {};
const redirectTargets = new Set(Object.values(wikiTitles).filter(Boolean));
/** Article -> birth year (data-raw/_wiki-births.json, made by scripts/resolve-wiki-births.mjs). Only used for checks. */
const WIKI_BIRTHS_FILE = join(RAW, '_wiki-births.json');
const births = existsSync(WIKI_BIRTHS_FILE) ? JSON.parse(readFileSync(WIKI_BIRTHS_FILE, 'utf8')) : {};
const uncheckedTitles = new Set();
function canonicalWiki(t) {
  if (!(t in wikiTitles) && !redirectTargets.has(t)) uncheckedTitles.add(t);
  return wikiTitles[t] ?? t;
}

function parseRaw(path) {
  const meta = {};
  const rows = [];
  let section = null;
  readFileSync(path, 'utf8').split(/\r?\n/).forEach((line, i) => {
    const where = `${relative(RAW, path).replace(/\\/g, '/')}:${i + 1}`;
    line = line.trim();
    if (!line) return;
    if (line.startsWith('#')) {
      const m = line.match(/^#\s*([\w-]+)\s*:\s*(.*)$/);
      if (m) meta[m[1]] = m[2].trim();
      return;
    }
    if (line === '[squad]' || line === '[loaned-out]' || line === '[left]') { section = line.slice(1, -1); return; }
    if (!section) throw new Error(`${where}: row before [squad] / [loaned-out] / [left]`);
    const [num, name, pos, nat, ...extra] = line.split('|').map((s) => s.trim());
    if (!name || !pos || !nat) throw new Error(`${where}: expected number|name|position|nationality`);
    if (!cleanName(name) || /^\(?(c|captain|\d+px)\)?$/i.test(name)) throw new Error(`${where}: "${name}" isn't a player's name`);
    if (!POSITIONS.has(pos)) throw new Error(`${where}: unknown position "${pos}"`);
    const number = num === '-' || num === '—' || num === '' ? null : Number(num);
    if (number !== null && (!Number.isInteger(number) || number < 1 || number > 99)) throw new Error(`${where}: bad number "${num}"`);
    const opts = Object.fromEntries(extra.map((kv) => {
      const eq = kv.indexOf('=');
      return eq < 0 ? [kv, ''] : [kv.slice(0, eq).trim(), kv.slice(eq + 1).trim()];
    }));
    opts.club ??= opts.loan;
    if (opts.wiki) opts.wiki = canonicalWiki(opts.wiki);
    rows.push({ section, number, name: cleanName(name), position: pos, nationality: nationalityFrom(nat)[0], opts, where });
  });
  return { meta, rows };
}

// ---- load existing registry -------------------------------------------------
const loaded = existsSync(PLAYERS_FILE) ? JSON.parse(readFileSync(PLAYERS_FILE, 'utf8')) : [];
/** Players that turned out to be the same person (their wiki titles lead to one article): old id -> kept player. */
const mergedAway = new Map();
const dupMerges = [];
const players = [];
const byId = new Map();
const byWiki = new Map();
{
  const groups = new Map();
  for (const p of loaded) {
    p.name = cleanName(p.name);
    p.nationality = nationalityFrom(p.nationality)[0];
    if (p.wiki) p.wiki = canonicalWiki(p.wiki);
    const key = p.wiki ?? `id:${p.id}`;
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  for (const [key, group] of groups) {
    // Keep the record whose URL slug fits the article name best ("jonny-otto" over "jonny"), else the first.
    const want = key.startsWith('id:') ? '' : slugify(key.replace(/\s*\(.*\)$/, ''));
    const keep = group.find((p) => p.slug === want) ?? group[0];
    players.push(keep);
    byId.set(keep.id, keep);
    if (keep.wiki) byWiki.set(keep.wiki, keep);
    for (const p of group) if (p !== keep) {
      mergedAway.set(p.id, keep);
      byId.set(p.id, keep); // id= pins to the old id still work
      dupMerges.push(`${p.id} "${p.name}" merged into ${keep.id} "${keep.name}" (both lead to [[${key}]])`);
    }
  }
}
/** Name -> players. A player is indexed under their display name and their Wikipedia title without "(…)". */
const byName = new Map();
const nameKeys = (name, wiki) => [...new Set([normaliseName(name), ...(wiki ? [normaliseName(wiki.replace(/\s*\(.*\)$/, ''))] : [])])];
const indexName = (p) => { for (const k of nameKeys(p.name, p.wiki)) byName.set(k, [...new Set([...(byName.get(k) ?? []), p])]); };
players.forEach(indexName);
for (const [old, keep] of mergedAway) {
  const p = loaded.find((x) => x.id === old);
  for (const k of nameKeys(p.name, p.wiki)) byName.set(k, [...new Set([...(byName.get(k) ?? []), keep])]);
}
const takenIds = new Set([...byId.keys(), ...loaded.map((p) => p.id)]);
const teams = JSON.parse(readFileSync(join(DATA, 'teams.json'), 'utf8'));
const teamByName = new Map(teams.flatMap((t) => [[t.name.toLowerCase(), t.id], [t.shortName.toLowerCase(), t.id]]));
const teamIds = new Set(teams.map((t) => t.id));

let created = 0;
const warnings = [];
const merges = [];
/** Newest season each player has been seen in during this run: decides which position/nationality wins. */
const lastSeen = new Map();

const UNKNOWN = 'Unknown';
const natCompatible = (a, b) => a === b || a === UNKNOWN || b === UNKNOWN;

/**
 * Telling namesakes apart
 *
 * Wikipedia squads sometimes link the wrong person ("Djibril Sidibé (born 1992)" in a 2000-01 squad), and
 * unlinked rows only have a name. Two checks keep different people separate:
 * - Age. Nobody is in a first-team squad before MIN_AGE or after MAX_AGE.
 * - Years apart. A name on its own isn't enough to join squads more than MAX_GAP seasons apart. For a full name
 *   in the same position it's FULL_NAME_GAP, or LONG_GAP if their birth year makes them 16 to 33 at the time
 *   (players do come back after ten years away). Those are listed in the report.
 */
const MIN_AGE = 14;
const MAX_AGE = 47;
const MAX_GAP = 6;
const FULL_NAME_GAP = 9;
const LONG_GAP = 16;
const yearOf = (season) => Number(season.slice(0, 4));
const ageFits = (wiki, season) => {
  const born = births[wiki];
  return !born || (yearOf(season) - born >= MIN_AGE && yearOf(season) - born <= MAX_AGE);
};
/** Start years each player is known to have been in a squad, and the raw files they were in last time. */
const yearsOf = new Map();
const addYear = (p, season) => { if (!yearsOf.has(p.id)) yearsOf.set(p.id, new Set()); yearsOf.get(p.id).add(yearOf(season)); };
/** "team|year" of each player's squads: the same name at the same club a season or two apart is one person. */
const clubsOf = new Map();
const addClub = (p, team, season) => { if (!clubsOf.has(p.id)) clubsOf.set(p.id, new Set()); clubsOf.get(p.id).add(`${team}|${yearOf(season)}`); };
const recentlyAt = (p, team, season) => [-2, -1, 1, 2].some((d) => clubsOf.get(p.id)?.has(`${team}|${yearOf(season) + d}`));
const gapTo = (p, season) => {
  const years = yearsOf.get(p.id);
  return years ? Math.min(...[...years].map((y) => Math.abs(y - yearOf(season)))) : 0;
};
const nearEnough = (p, row, season) => {
  const gap = gapTo(p, season);
  if (gap <= MAX_GAP) return true;
  if (gap > LONG_GAP || !/\S\s+\S/.test(row.name) || p.position !== row.position) return false;
  const age = births[p.wiki] && !ignoredBirths.has(p.wiki) ? yearOf(season) - births[p.wiki] : null;
  return age === null ? gap <= FULL_NAME_GAP : age >= 16 && age <= 33;
};
const previousSquad = (team, season, competition) => {
  const f = join(DATA, 'squads', season, competition, `${team}.json`);
  return existsSync(f) ? new Set(JSON.parse(readFileSync(f, 'utf8')).entries.map((e) => byId.get(e.player)?.id)) : new Set();
};
const badLinks = [];
const longGaps = [];
/** Every position a player is listed under: how often, and when last. */
const positionsOf = new Map();

/** Players an unlinked row could be, by name. */
const candidatesFor = (row, team, season) => [...new Set(nameKeys(row.name, row.opts.wiki ?? row.badWiki).flatMap((k) => byName.get(k) ?? []))]
  .filter((c) => !c.wiki || !row.opts.wiki || c.wiki === row.opts.wiki)
  // Listed nationality can change (France, then Senegal); at the same club it's still the same player.
  .filter((c) => natCompatible(c.nationality, row.nationality) || ((c.position === 'GK') === (row.position === 'GK') && recentlyAt(c, team, season)))
  .filter((c) => !(row.badWiki && c.wiki === row.badWiki) && (!c.wiki || ignoredBirths.has(c.wiki) || ageFits(c.wiki, season)))
  .filter((c) => nearEnough(c, row, season));

function resolvePlayer(row, team, season, before) {
  let p;
  if (row.opts.id) {
    p = byId.get(row.opts.id);
    if (!p) throw new Error(`${row.where}: id=${row.opts.id} is not in players.json`);
  } else if (row.opts.wiki && byWiki.has(row.opts.wiki)) {
    p = byWiki.get(row.opts.wiki);
  } else {
    // Same name, no conflicting wiki title, nationality agrees, and near enough in time. Several candidates:
    // whoever was in this squad at the last import (so ids stay put), then the closest in time.
    p = candidatesFor(row, team, season).sort((a, b) => before.has(b.id) - before.has(a.id) || gapTo(a, season) - gapTo(b, season))[0];
    if (p && gapTo(p, season) > MAX_GAP) longGaps.push(`${row.where}: "${row.name}" joined to ${p.id} [[${p.wiki}]], ${gapTo(p, season)} seasons from their nearest squad`);
    if (p && row.opts.wiki && !p.wiki) {
      merges.push(`${row.where}: "${row.name}" (${row.opts.wiki}) merged into existing ${p.id} "${p.name}" by name + nationality`);
      p.wiki = row.opts.wiki;
      byWiki.set(p.wiki, p);
      indexName(p);
    }
  }

  if (!p) {
    p = { id: newId(takenIds), name: row.name, slug: slugify(row.name), nationality: row.nationality, position: row.position };
    if (row.opts.wiki) { p.wiki = row.opts.wiki; byWiki.set(p.wiki, p); }
    players.push(p);
    byId.set(p.id, p);
    indexName(p);
    created++;
  } else if (!natCompatible(p.nationality, row.nationality)) {
    warnings.push(`${row.where}: "${row.name}" matched ${p.id} but nationality differs (${p.nationality} vs ${row.nationality}). Same person? Pin with id= if not.`);
  }

  addYear(p, season);
  addClub(p, team, season);
  if (!positionsOf.has(p.id)) positionsOf.set(p.id, {});
  const seenAs = (positionsOf.get(p.id)[row.position] ??= { count: 0, last: '' });
  seenAs.count++;
  if (season > seenAs.last) seenAs.last = season;

  // The newest season's name and nationality win (old sources lack nationality). Slug never changes.
  if (season >= (lastSeen.get(p.id) ?? '')) {
    lastSeen.set(p.id, season);
    if (row.nationality !== UNKNOWN) p.nationality = row.nationality;
    if (p.name !== row.name) { p.name = row.name; indexName(p); }
  } else if (p.nationality === UNKNOWN && row.nationality !== UNKNOWN) {
    p.nationality = row.nationality;
  }
  return p;
}

// ---- read every raw file ----------------------------------------------------
const visible = (dir) => readdirSync(dir).filter((f) => !f.startsWith('_') && !f.startsWith('.'));
const parsed = new Map();
for (const competition of visible(RAW)) {
  const compDir = join(RAW, competition);
  if (!statSync(compDir).isDirectory()) continue;
  for (const season of visible(compDir)) {
    const seasonDir = join(compDir, season);
    if (!statSync(seasonDir).isDirectory()) continue;
    for (const file of readdirSync(seasonDir).filter((f) => f.endsWith('.txt'))) parsed.set(join(seasonDir, file), parseRaw(join(seasonDir, file)));
  }
}

// Links that can't be right. If an article's birth year rules out some of its rows but not others, those rows
// are someone else with the same name. If it rules out all of them, they're still one person, so leave them
// together and ignore the year (it's wrong on Wikidata, or the article is about a namesake).
const ignoredBirths = new Set();
{
  const byTitle = new Map();
  for (const [path, { rows }] of parsed) {
    const season = basename(dirname(path));
    for (const row of rows) if (row.opts.wiki) byTitle.set(row.opts.wiki, [...(byTitle.get(row.opts.wiki) ?? []), { row, season, team: basename(path, '.txt') }]);
  }
  for (const [title, uses] of byTitle) {
    const wrong = uses.filter((u) => !ageFits(title, u.season));
    if (!wrong.length) continue;
    if (wrong.length === uses.length) { ignoredBirths.add(title); continue; }
    for (const { row } of wrong) {
      row.badWiki = title;
      delete row.opts.wiki;
      badLinks.push(`${row.where}: "${row.name}" links [[${title}]], born ${births[title]}`);
    }
  }
  for (const [title, uses] of byTitle) {
    const p = byWiki.get(title);
    if (p) for (const { row, season, team } of uses) if (row.opts.wiki) { addYear(p, season); addClub(p, team, season); }
  }
}

// Every name a linked player appears under anywhere ("Jonny" in 2020, "Jonny Otto" in 2026), so an
// unlinked row in an older file ("Jonny", no wiki=) still finds them by name.
for (const { rows } of parsed.values()) {
  for (const r of rows) {
    const p = r.opts.wiki && byWiki.get(r.opts.wiki);
    if (p) for (const k of nameKeys(r.name)) byName.set(k, [...new Set([...(byName.get(k) ?? []), p])]);
  }
}

// Unlinked rows near a linked player's seasons extend their known years, one step at a time: linked in 2008
// and unlinked every season from 2001 to 2007 is one career, not a seven-year gap.
{
  const open = new Map(); // same name, season and club only needs looking at once
  for (const [path, { rows }] of parsed) {
    const season = basename(dirname(path)), team = basename(path, '.txt');
    for (const row of rows) if (!row.opts.wiki && !row.opts.id && byName.has(normaliseName(row.name))) open.set(row, { season, team });
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (const [row, { season, team }] of open) {
      const [p] = candidatesFor(row, team, season).filter((c) => c.wiki && yearsOf.has(c.id)).sort((a, b) => gapTo(a, season) - gapTo(b, season));
      if (!p || gapTo(p, season) > MAX_GAP) continue;
      addYear(p, season); addClub(p, team, season);
      open.delete(row);
      changed = true;
    }
  }
}

// ---- import every raw file --------------------------------------------------
let files = 0;
const written = [];
// Oldest season first across every league, so the newest details are applied last.
const squadFiles = [...parsed.keys()]
  .map((path) => ({ path, file: basename(path), season: basename(dirname(path)), competition: basename(dirname(dirname(path))) }))
  .sort((a, b) => a.season.localeCompare(b.season) || a.competition.localeCompare(b.competition) || a.file.localeCompare(b.file));
for (const { path, file, season, competition } of squadFiles) {
  const outDir = join(DATA, 'squads', season, competition);
  mkdirSync(outDir, { recursive: true });
  const team = basename(file, '.txt');
  if (!teamIds.has(team)) throw new Error(`${file}: "${team}" is not a team id in teams.json`);
  const { meta, rows } = parsed.get(path);

  const before = previousSquad(team, season, competition);
  const resolved = rows.map((row) => ({ row, p: resolvePlayer(row, team, season, before) }));
  const entries = resolved.map(({ row, p }) => {
    const entry = { number: row.number, player: p.id, status: row.section };
    if (row.opts.club) {
      entry.otherClub = row.opts.club;
      const otherTeam = teamByName.get(row.opts.club.toLowerCase());
      if (otherTeam) entry.otherTeam = otherTeam;
    }
    return entry;
  });

  // The same player twice in one file (e.g. listed under two headings): keep the first.
  const unique = entries.filter((e, i) => entries.findIndex((x) => x.player === e.player) === i);

  const seen = new Map();
  for (const e of unique.filter((e) => e.status === 'squad' && e.number !== null)) {
    if (seen.has(e.number)) warnings.push(`${season}/${file}: #${e.number} used twice in squad (often a mid-season change)`);
    seen.set(e.number, e.player);
  }

  let captain;
  if (meta.captain) {
    captain = resolved.find(({ row }) => normaliseName(row.name) === normaliseName(meta.captain))?.p.id;
    if (!captain) warnings.push(`${season}/${file}: captain "${meta.captain}" not found in this squad`);
  }

  const out = {
    season,
    competition,
    team,
    ...(meta.asOf ? { asOf: meta.asOf } : {}),
    ...(meta.source ? { source: meta.source } : {}),
    verified: meta.verified === 'true',
    ...(captain ? { captain } : {}),
    entries: unique,
  };
  writeFileSync(join(outDir, `${team}.json`), JSON.stringify(out, null, 2) + '\n');
  written.push(out);
  files++;
}

// The position each player is listed under most often; the most recent one if it's a tie.
for (const p of players) {
  const seen = Object.entries(positionsOf.get(p.id) ?? {});
  if (seen.length) p.position = seen.sort(([, a], [, b]) => b.count - a.count || b.last.localeCompare(a.last))[0][0];
}

// Players no squad refers to any more (merged, or their source row was fixed): drop them.
const referenced = new Set();
for (const s of written) for (const e of s.entries) referenced.add(e.player);
const unused = players.filter((p) => !referenced.has(p.id));
const kept = players.filter((p) => referenced.has(p.id));
kept.sort((a, b) => a.name.localeCompare(b.name, 'en'));
writeFileSync(PLAYERS_FILE, JSON.stringify(kept, null, 2) + '\n');

console.log(`Imported ${files} squad files. ${kept.length} players (${created} new, ${dupMerges.length} duplicates merged, ${unused.length} unused removed).`);
if (uncheckedTitles.size) console.log(`${uncheckedTitles.size} Wikipedia titles haven't been checked for redirects: run npm run wiki:resolve, then import again.`);
const reportDir = join(ROOT, 'data-raw', '_reports');
mkdirSync(reportDir, { recursive: true });
writeFileSync(join(reportDir, 'import.md'), [
  '# Import report', '', `${new Date().toISOString()}: ${files} squad files, ${kept.length} players (${created} new).`, '',
  ...(uncheckedTitles.size ? [`${uncheckedTitles.size} Wikipedia titles not checked for redirects yet: run \`npm run wiki:resolve\`.`, ''] : []),
  `## Duplicates merged (${dupMerges.length})`, '', 'Their Wikipedia titles lead to the same article. The first id is retired; its page now belongs to the second.', '', ...dupMerges.map((m) => `- ${m}`), '',
  `## Unused players removed (${unused.length})`, '', ...unused.map((p) => `- ${p.id} ${p.name}`), '',
  `## Name-only merges to review (${merges.length})`, '', 'A player from one source was matched to an existing player by name and nationality alone. Check these are the same person; if not, pin the row with id= or fix the wiki=.', '', ...merges.map((m) => `- ${m}`), '',
  `## Links to the wrong person (${badLinks.length})`, '', "The article's birth year rules these squads out, so the link was ignored. Put the right article in wiki=, or pin with id=.", '', ...badLinks.map((m) => `- ${m}`), '',
  `## Same name, long gap (${longGaps.length})`, '', 'Joined by name although the seasons are far apart. If it is someone else, give the row its own wiki= or id=.', '', ...longGaps.map((m) => `- ${m}`), '',
  `## Warnings (${warnings.length})`, '', ...warnings.map((w) => `- ${w}`), '',
].join('\n'));
console.log(`${merges.length} name-only merges and ${warnings.length} warnings: see data-raw/_reports/import.md`);
