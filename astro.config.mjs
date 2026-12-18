// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { closeSync, openSync, readSync } from 'node:fs';

/**
 * Leaves pages marked noindex (thin player pages) out of the sitemap. Runs after the pages are written.
 * @param {string} page
 */
function isIndexable(page) {
  const head = Buffer.alloc(4096);
  const fd = openSync(new URL(`./dist${new URL(page).pathname}index.html`, import.meta.url), 'r');
  try { readSync(fd, head, 0, head.length, 0); } finally { closeSync(fd); }
  return !head.includes('<meta name="robots" content="noindex"');
}

// Fully static build, published from ./dist by GitHub Pages (see .github/workflows/deploy.yml),
// so no adapter is needed until a page has to render on request.
export default defineConfig({
  site: 'https://squadnumbers.net',
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap({ filter: isIndexable })],
});
