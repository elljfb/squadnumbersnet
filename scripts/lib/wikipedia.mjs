/**
 * Minimal, polite MediaWiki API client.
 *
 * - Identifies itself with a User-Agent, as Wikimedia's policy requires.
 * - Requests up to 50 pages at once and waits between requests (serial, never parallel).
 * - Caches every page on disk, so re-runs don't touch the network unless --refresh is passed.
 *
 * Wikipedia text is CC BY-SA 4.0. The facts we extract (numbers, names) aren't copyrightable,
 * but we still credit the source article in every squad file.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const USER_AGENT = 'squadnumbers-importer/0.1 (https://squadnumbers.net; data collection for a fan reference site)';
const BATCH = 50;
const DELAY_MS = 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * lang: which Wikipedia ("en", "it", "fr"…). English cache keys are the bare title (as before);
 * other languages prefix theirs, so the caches never collide.
 */
export function createWikiClient({ cacheDir, refresh = false, log = console.log, lang = 'en' }) {
  mkdirSync(cacheDir, { recursive: true });
  const API = `https://${lang}.wikipedia.org/w/api.php`;
  const key = (title, kind = '') => (lang === 'en' && !kind ? title : `${lang}:${kind}${title}`);
  const cachePath = (title, kind) => join(cacheDir, createHash('sha1').update(key(title, kind)).digest('hex') + '.json');
  let lastRequest = 0;

  async function request(params) {
    const wait = lastRequest + DELAY_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastRequest = Date.now();
    const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params })}`;
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Api-User-Agent': USER_AGENT } });
      const retryAfter = Number(res.headers.get('retry-after')) || 5;
      if (res.ok) {
        const body = await res.json();
        if (body.error?.code === 'maxlag' && attempt < 5) { await sleep(retryAfter * 1000); continue; }
        if (body.error) throw new Error(`Wikipedia API error: ${body.error.code}: ${body.error.info}`);
        return body;
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 5) { await sleep(retryAfter * 1000 * attempt); continue; }
      throw new Error(`Wikipedia API HTTP ${res.status} for ${url}`);
    }
  }

  /**
   * Fetch wikitext for many titles. Returns Map<requestedTitle, { title, wikitext } | null>.
   * `title` is the final page title after redirects. null means the page doesn't exist.
   */
  async function getPages(titles) {
    const out = new Map();
    const todo = [];
    for (const t of new Set(titles)) {
      const p = cachePath(t);
      if (!refresh && existsSync(p)) out.set(t, JSON.parse(readFileSync(p, 'utf8')));
      else todo.push(t);
    }
    for (let i = 0; i < todo.length; i += BATCH) {
      const chunk = todo.slice(i, i + BATCH);
      log(`  fetching ${chunk.length} page(s) from ${lang}.wikipedia (${i + chunk.length}/${todo.length})…`);
      const body = await request({
        action: 'query',
        prop: 'revisions',
        rvprop: 'content',
        rvslots: 'main',
        redirects: '1',
        titles: chunk.join('|'),
      });
      const q = body.query ?? {};
      // Map requested title -> final title through normalisation and redirects.
      const hop = new Map();
      for (const n of q.normalized ?? []) hop.set(n.from, n.to);
      for (const r of q.redirects ?? []) hop.set(r.from, r.to);
      const resolve = (t) => { const seen = new Set(); while (hop.has(t) && !seen.has(t)) { seen.add(t); t = hop.get(t); } return t; };
      const pages = new Map((q.pages ?? []).map((p) => [p.title, p]));
      for (const t of chunk) {
        const page = pages.get(resolve(t));
        const result = page && !page.missing && page.revisions?.[0]
          ? { title: page.title, wikitext: page.revisions[0].slots.main.content }
          : null;
        writeFileSync(cachePath(t), JSON.stringify(result));
        out.set(t, result);
      }
    }
    return out;
  }

  /**
   * Where titles lead after normalisation and redirects, without downloading content (not cached:
   * callers keep their own map). Returns Map<title, { to, fragment?, missing? }>.
   */
  async function resolveTitles(titles) {
    const out = new Map();
    const todo = [...new Set(titles)];
    for (let i = 0; i < todo.length; i += BATCH) {
      const chunk = todo.slice(i, i + BATCH);
      if (i % (BATCH * 20) === 0) log(`  resolving titles ${i + 1}–${Math.min(i + BATCH * 20, todo.length)} of ${todo.length}…`);
      const body = await request({ action: 'query', redirects: '1', titles: chunk.join('|') });
      const q = body.query ?? {};
      const hop = new Map();
      for (const n of q.normalized ?? []) hop.set(n.from, { to: n.to });
      for (const r of q.redirects ?? []) hop.set(r.from, { to: r.to, fragment: r.tofragment });
      const missing = new Set((q.pages ?? []).filter((p) => p.missing || p.invalid).map((p) => p.title));
      for (const t of chunk) {
        let cur = t, fragment;
        const seen = new Set();
        while (hop.has(cur) && !seen.has(cur)) { seen.add(cur); const h = hop.get(cur); fragment ??= h.fragment; cur = h.to; }
        out.set(t, { to: cur, ...(fragment ? { fragment } : {}), ...(missing.has(cur) ? { missing: true } : {}) });
      }
    }
    return out;
  }

  /**
   * A per-title lookup that's cached on disk: fetch `todo` titles in batches with `params`, and read
   * each title's answer out of the response with `pick(query, finalTitle)`.
   */
  async function cachedLookup(titles, kind, params, pick, label) {
    const out = new Map();
    const todo = [];
    for (const t of new Set(titles)) {
      const p = cachePath(t, kind);
      if (!refresh && existsSync(p)) out.set(t, JSON.parse(readFileSync(p, 'utf8')));
      else todo.push(t);
    }
    for (let i = 0; i < todo.length; i += BATCH) {
      const chunk = todo.slice(i, i + BATCH);
      if (i % (BATCH * 10) === 0) log(`  ${label} on ${lang}.wikipedia: ${i + 1}–${Math.min(i + BATCH * 10, todo.length)} of ${todo.length}…`);
      const body = await request({ action: 'query', redirects: '1', titles: chunk.join('|'), ...params });
      const q = body.query ?? {};
      const hop = new Map();
      for (const n of q.normalized ?? []) hop.set(n.from, n.to);
      for (const r of q.redirects ?? []) hop.set(r.from, r.to);
      const resolve = (t) => { const seen = new Set(); while (hop.has(t) && !seen.has(t)) { seen.add(t); t = hop.get(t); } return t; };
      const pages = new Map((q.pages ?? []).map((p) => [p.title, p]));
      for (const t of chunk) {
        const page = pages.get(resolve(t));
        const result = page && !page.missing ? pick(page) ?? null : null;
        writeFileSync(cachePath(t, kind), JSON.stringify(result));
        out.set(t, result);
      }
    }
    return out;
  }

  /** Wikidata item ids (Q…) of articles. Map<title, qid | null>. */
  const wikidataIds = (titles) =>
    cachedLookup(titles, 'qid:', { prop: 'pageprops', ppprop: 'wikibase_item' }, (p) => p.pageprops?.wikibase_item, 'Wikidata ids');

  /** The same article on another language's Wikipedia. Map<title, otherTitle | null>. */
  const langLinks = (titles, to = 'en') =>
    cachedLookup(titles, `ll-${to}:`, { prop: 'langlinks', lllang: to, lllimit: 'max' }, (p) => p.langlinks?.[0]?.title, `${to} links`);

  return { lang, getPages, resolveTitles, wikidataIds, langLinks };
}

/**
 * Run a SPARQL query on Wikidata, cached on disk by query text.
 * Returns the result bindings with each value flattened: [{ var: "value" }, …].
 */
export async function wikidataQuery(sparql, { cacheDir, refresh = false, log = console.log }) {
  mkdirSync(cacheDir, { recursive: true });
  const p = join(cacheDir, 'sparql-' + createHash('sha1').update(sparql).digest('hex') + '.json');
  if (!refresh && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  log('  querying Wikidata…');
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://query.wikidata.org/sparql', {
      method: 'POST',
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/sparql-results+json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ query: sparql }),
    });
    if (res.ok) {
      const rows = (await res.json()).results.bindings.map((b) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
      writeFileSync(p, JSON.stringify(rows));
      return rows;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 5) { await sleep((Number(res.headers.get('retry-after')) || 10) * 1000 * attempt); continue; }
    throw new Error(`Wikidata query HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
}

export const articleUrl = (title, lang = 'en') => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%28/g, '(').replace(/%29/g, ')')}`;
