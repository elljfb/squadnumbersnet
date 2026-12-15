#!/usr/bin/env node
/**
 * Find where each player's Wikipedia title (wiki=) redirects to, so the importer can tell that
 * "Jonny (footballer)" in a 2018 squad and "Jonny Otto" in a 2026 squad are the same person.
 *
 *   node scripts/resolve-wiki-titles.mjs            # look up titles not checked yet
 *   node scripts/resolve-wiki-titles.mjs --refresh  # look them all up again (articles get renamed)
 *
 * Writes data-raw/_wiki-titles.json: { "<title as written>": "<article it leads to>" } for every title
 * that leads somewhere else, and null for titles checked and found to be the article itself.
 * Keep this file: it's small, and the importer reads it on every run without touching the network.
 *
 * A redirect is followed when it leads to a person's article, including nicknames ("Savinho" ->
 * "Sávio (footballer, born 2004)"). Redirects to a section, a list, a season or a club page are not:
 * several different players can redirect there, and merging on them would join different people.
 * Those are listed in the report.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createWikiClient } from './lib/wikipedia.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const RAW = join(ROOT, 'data-raw');
const MAP_FILE = join(RAW, '_wiki-titles.json');
const PLAYERS_FILE = join(ROOT, 'src', 'data', 'players.json');
const REPORT = join(RAW, '_reports', 'wiki-titles.md');

const { values: args } = parseArgs({ options: { refresh: { type: 'boolean', default: false } } });

// Every wiki= title in the raw files, plus those already on players.
const titles = new Set();
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    if (f.startsWith('.') || f.startsWith('_')) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.txt')) for (const m of readFileSync(p, 'utf8').matchAll(/\|wiki=([^|\r\n]+)/g)) titles.add(m[1].trim());
  }
};
walk(RAW);
if (existsSync(PLAYERS_FILE)) for (const p of JSON.parse(readFileSync(PLAYERS_FILE, 'utf8'))) if (p.wiki) titles.add(p.wiki);

const map = existsSync(MAP_FILE) && !args.refresh ? JSON.parse(readFileSync(MAP_FILE, 'utf8')) : {};
const todo = [...titles].filter((t) => !(t in map));
console.log(`${titles.size} titles, ${todo.length} to look up.`);

/** Pages several different players can redirect to: lists, seasons, clubs, squads. */
const NOT_A_PERSON = /^(list of|\d{4})|\bseason$|\b(F\.?C\.?|A\.F\.C\.|S\.C\.|academy|reserves|national .*team|football club|squad)\b/i;
const rejected = [];
if (todo.length) {
  const wiki = createWikiClient({ cacheDir: join(RAW, '.cache', 'wikipedia') });
  const res = await wiki.resolveTitles(todo);
  for (const [t, r] of res) {
    if (r.to === t || r.missing) { map[t] = null; continue; }
    if (r.fragment) { map[t] = null; rejected.push(`"${t}" → "${r.to}#${r.fragment}" (points at a section, not an article)`); continue; }
    if (NOT_A_PERSON.test(r.to)) { map[t] = null; rejected.push(`"${t}" → "${r.to}" (not a player's article)`); continue; }
    map[t] = r.to;
  }
}

const sorted = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
writeFileSync(MAP_FILE, JSON.stringify(sorted, null, 1) + '\n');
const redirects = Object.entries(sorted).filter(([, v]) => v);
console.log(`${redirects.length} titles redirect to another article. Saved ${MAP_FILE}`);
mkdirSync(dirname(REPORT), { recursive: true });
writeFileSync(REPORT, [
  '# Wikipedia title redirects', '',
  `${new Date().toISOString()}: ${titles.size} titles, ${redirects.length} redirect to another article.`, '',
  ...(rejected.length ? [`## Redirects not used (${rejected.length})`, '', 'Checked this run but not followed. If one is the same player, pin the rows with id=.', '', ...rejected.map((r) => `- ${r}`), ''] : []),
].join('\n'));
if (rejected.length) console.log(`${rejected.length} redirect(s) not followed: see ${REPORT}`);
console.log('Next: npm run import');
