// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Fully static build, published from ./dist by GitHub Pages (see .github/workflows/deploy.yml),
// so no adapter is needed until a page has to render on request.
export default defineConfig({
  site: 'https://squadnumbers.net',
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
