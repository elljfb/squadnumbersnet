#!/usr/bin/env node
/**
 * Look up the birth year of every linked player (wiki=) on Wikidata, so the importer can tell when a
 * link or a name match points at the wrong person: a player "born 1992" can't be in a 2000-01 squad.
 *
 *   node scripts/resolve-wiki-births.mjs            # look up articles not checked yet
 *   node scripts/resolve-wiki-births.mjs --refresh  # look them all up again
 *
 * Writes data-raw/_wiki-births.json: { "<article>": 1992 }, or null where Wikidata has no birth date.
 * Birth years are only used for checking. They aren't published on the site.
 * Run npm run wiki:resolve first, so redirects are already followed.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { wikidataQuery } from './lib/wikipedia.mjs';

const RAW = join(dirname(fileURLToPath(import.meta.url)), '..', 'data-raw');
const BIRTHS_FILE = join(RAW, '_wiki-births.json');
/** Birth years that are wrong on Wikidata. */
const CORRECTIONS = { 'Dominic Solanke': 1997 };
const BATCH = 400;
const PARALLEL = 3; // the query service allows five per client

const { values: args } = parseArgs({ options: { refresh: { type: 'boolean', default: false } } });
const readJson = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {});
const redirects = readJson(join(RAW, '_wiki-titles.json'));
const births = args.refresh ? {} : readJson(BIRTHS_FILE);

const titles = new Set();
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    if (f.startsWith('.') || f.startsWith('_')) continue;
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith('.txt')) for (const m of readFileSync(p, 'utf8').matchAll(/\|wiki=([^|\r\n]+)/g)) { const t = m[1].trim(); titles.add(redirects[t] ?? t); }
  }
};
walk(RAW);

const todo = [...titles].filter((t) => !(t in births)).sort();
console.log(`${titles.size} articles, ${todo.length} to look up.`);
const batches = [];
for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH));

let done = 0;
async function worker() {
  for (let batch; (batch = batches.shift()); ) {
    const values = batch.map((t) => `${JSON.stringify(t)}@en`).join(' ');
    const rows = await wikidataQuery(
      `SELECT ?title (YEAR(MIN(?dob)) AS ?year) WHERE { VALUES ?title { ${values} } ?a schema:name ?title ; schema:isPartOf <https://en.wikipedia.org/> ; schema:about ?item . ?item wdt:P569 ?dob . } GROUP BY ?title`,
      { cacheDir: join(RAW, '.cache', 'wikipedia'), refresh: args.refresh, log: () => {} },
    );
    for (const t of batch) births[t] = null;
    for (const r of rows) if (r.year) births[r.title] = Number(r.year);
    done += batch.length;
    console.log(`  ${done}/${todo.length}`);
  }
}
await Promise.all(Array.from({ length: PARALLEL }, worker));

for (const [t, y] of Object.entries(CORRECTIONS)) if (titles.has(t)) births[t] = y;

const sorted = Object.fromEntries(Object.keys(births).filter((t) => titles.has(t)).sort().map((k) => [k, births[k]]));
writeFileSync(BIRTHS_FILE, JSON.stringify(sorted, null, 1) + '\n');
console.log(`${Object.values(sorted).filter(Boolean).length} of ${titles.size} have a birth year. Saved ${BIRTHS_FILE}`);
