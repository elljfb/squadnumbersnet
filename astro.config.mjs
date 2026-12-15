// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

// Fully static build, published from ./dist by GitLab Pages (see .gitlab-ci.yml),
// so no adapter is needed until a page has to render on request.
export default defineConfig({
  site: 'https://squadnumbers.net',
  output: 'static',
  trailingSlash: 'always',
  integrations: [sitemap()],
});
