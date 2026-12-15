#!/usr/bin/env node
/**
 * Download SVG badges from footylogos.com for teams that don't have one yet.
 *
 *   node scripts/fetch-badges-footylogos.mjs --list        # show which teams are missing a badge (no network)
 *   node scripts/fetch-badges-footylogos.mjs --dry-run     # find badges, download nothing
 *   node scripts/fetch-badges-footylogos.mjs               # download and wire into teams.json
 *   node scripts/fetch-badges-footylogos.mjs --team wimbledon --team oldham-athletic
 *   node scripts/fetch-badges-footylogos.mjs --force       # also replace badges that already exist
 *
 * How a badge is found, for each team:
 *   1. Try footylogos' asset address for likely slugs:
 *        https://assets.footylogos.com/logos/<slug>/<slug>-logo-footylogos.svg
 *      where <slug> is the team id, its name, its short name, and common variants (…-fc, afc-…).
 *   2. Otherwise look the team up in footylogos' sitemap (/logos/<slug> pages), open the best match
 *      and take the first SVG on that page.
 *
 * Each file must be a real SVG. Scripts, event handlers and external references are stripped
 * before it's saved to public/badges/<country>/<team-id>.svg.
 *
 * Be polite: one request at a time with a pause between them, and an identifying User-Agent.
 * footylogos.com's robots.txt allows general crawling. Check their terms for reuse of their files
 * before publishing them.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEAMS_FILE = join(ROOT, 'src', 'data', 'teams.json');
const PUBLIC = join(ROOT, 'public');
const SITE = 'https://www.footylogos.com';
const ASSETS = 'https://assets.footylogos.com/logos';
const USER_AGENT = 'squadnumbers-badges/0.1 (https://squadnumbers.net; one-off badge download)';
const DELAY_MS = 1500;
const MAX_SVG_BYTES = 2_000_000;

const { values: args } = parseArgs({
  options: {
    list: { type: 'boolean', default: false },
    'dry-run': { type: 'boolean', default: false },
    force: { type: 'boolean', default: false },
    team: { type: 'string', multiple: true, default: [] },
  },
});

// ---- which teams need a badge -----------------------------------------------

const teams = JSON.parse(readFileSync(TEAMS_FILE, 'utf8'));
const hasBadge = (t) => t.badge && existsSync(join(PUBLIC, t.badge));
const todo = teams.filter((t) =>
  (args.team.length ? args.team.includes(t.id) : true) && (args.force || !hasBadge(t)));

if (args.team.length) {
  const unknown = args.team.filter((id) => !teams.some((t) => t.id === id));
  if (unknown.length) { console.error(`Unknown team id(s): ${unknown.join(', ')}`); process.exit(1); }
}

console.log(`${todo.length} team(s) ${args.force ? 'selected' : 'without a badge'}:`);
for (const t of todo) console.log(`  ${t.id.padEnd(28)} ${t.name}`);
if (args.list || todo.length === 0) process.exit(0);

// ---- HTTP -------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function get(url) {
  const wait = last + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  last = Date.now();
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: '*/*' }, redirect: 'follow' });
  if (res.status === 429 || res.status === 503) {
    const retry = Number(res.headers.get('retry-after')) || 30;
    console.log(`    rate limited, waiting ${retry}s…`);
    await sleep(retry * 1000);
    return get(url);
  }
  return res;
}

// ---- SVG checks -------------------------------------------------------------

/** Returns a cleaned SVG string, or null if this isn't a usable SVG. */
function cleanSvg(text) {
  if (text.length > MAX_SVG_BYTES) return null;
  const start = text.search(/<svg[\s>]/i);
  if (start < 0 || !/<\/svg>\s*$/i.test(text.trim())) return null;
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    // Only allow internal (#id) and data: references; drop anything pointing elsewhere.
    .replace(/\s(?:xlink:)?href\s*=\s*("|')(?!#|data:image\/)[^"']*\1/gi, '')
    .trim() + '\n';
}

async function tryAsset(url) {
  const res = await get(url);
  if (!res.ok) return null;
  const type = res.headers.get('content-type') ?? '';
  if (!/svg|xml|text\/plain|octet-stream/i.test(type)) return null;
  return cleanSvg(await res.text());
}

// ---- matching ---------------------------------------------------------------

const slugify = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' and ').replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function candidateSlugs(team) {
  const bases = [team.id, slugify(team.name), slugify(team.shortName)];
  const out = [];
  for (const b of bases) out.push(b, `${b}-fc`, `afc-${b}`, `${b}-afc`);
  return [...new Set(out)];
}

/** footylogos' /logos/<slug> pages, from its sitemap(s). Loaded once, only if needed. */
let sitemapSlugs;
async function loadSitemapSlugs() {
  if (sitemapSlugs) return sitemapSlugs;
  sitemapSlugs = new Set();
  const queue = [`${SITE}/sitemap.xml`];
  const seen = new Set();
  while (queue.length && seen.size < 20) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const res = await get(url);
    if (!res.ok) continue;
    const xml = await res.text();
    for (const [, loc] of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
      if (/\.xml(\?|$)/.test(loc)) queue.push(loc); // sitemap index -> child sitemaps
      const m = loc.match(/\/logos\/([a-z0-9-]+)\/?$/);
      if (m) sitemapSlugs.add(m[1]);
    }
  }
  console.log(`  (sitemap: ${sitemapSlugs.size} logo pages)`);
  return sitemapSlugs;
}

/** Best sitemap slug for a team: exact candidate, else one containing every word of the name. */
async function sitemapMatch(team) {
  const slugs = await loadSitemapSlugs();
  for (const c of candidateSlugs(team)) if (slugs.has(c)) return c;
  const words = slugify(team.name).split('-').filter((w) => w.length > 2 && !['fc', 'afc', 'the'].includes(w));
  const hits = [...slugs].filter((s) => words.every((w) => s.split('-').includes(w)))
    .filter((s) => !/women|ladies|u2\d|u1\d|national-team/.test(s))
    .sort((a, b) => a.length - b.length);
  return hits[0];
}

async function svgFromLogoPage(slug) {
  const res = await get(`${SITE}/logos/${slug}`);
  if (!res.ok) return null;
  const html = await res.text();
  const urls = [...html.matchAll(/https:\/\/assets\.footylogos\.com\/logos\/[^"'\s)]+\.svg/g)].map((m) => m[0]);
  // Prefer the main logo of this club over variants (black/white/old versions).
  const ranked = [...new Set(urls)]
    .filter((u) => u.includes(slug))
    .sort((a, b) => Number(/black|white|mono|old|\d{4}/.test(a)) - Number(/black|white|mono|old|\d{4}/.test(b)) || a.length - b.length);
  for (const u of ranked) {
    const svg = await tryAsset(u);
    if (svg) return { svg, url: u };
  }
  return null;
}

// ---- main -------------------------------------------------------------------

const found = [];
const missing = [];
for (const team of todo) {
  console.log(`\n${team.name}`);
  let hit = null;
  for (const slug of candidateSlugs(team)) {
    const url = `${ASSETS}/${slug}/${slug}-logo-footylogos.svg`;
    const svg = await tryAsset(url);
    if (svg) { hit = { svg, url }; break; }
  }
  if (!hit) {
    const slug = await sitemapMatch(team);
    if (slug) {
      console.log(`  sitemap match: /logos/${slug}`);
      hit = await svgFromLogoPage(slug);
    }
  }
  if (!hit) { console.log('  not found'); missing.push(team); continue; }

  const badge = `/badges/${team.country ?? 'england'}/${team.id}.svg`;
  console.log(`  ✓ ${hit.url}\n    -> public${badge} (${(hit.svg.length / 1024).toFixed(1)} KB)`);
  if (!args['dry-run']) {
    mkdirSync(dirname(join(PUBLIC, badge)), { recursive: true });
    writeFileSync(join(PUBLIC, badge), hit.svg);
    team.badge = badge;
  }
  found.push({ team, url: hit.url });
}

if (!args['dry-run'] && found.length) {
  writeFileSync(TEAMS_FILE, '[\n' + teams.map((t) => '  ' + JSON.stringify(t)).join(',\n') + '\n]\n');
}

console.log(`\n${found.length} badge(s) ${args['dry-run'] ? 'found' : 'saved'}, ${missing.length} not found.`);
if (missing.length) {
  console.log('Not found (add by hand to public/badges/<country>/<team-id>.svg, then set "badge" in teams.json):');
  for (const t of missing) console.log(`  ${t.id}`);
}
if (found.length) console.log('Open the new files to check they show the right club before publishing.');
