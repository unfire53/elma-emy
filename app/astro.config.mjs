import { defineConfig } from 'astro/config';

export default defineConfig({
  base: process.env.SITE_EXPERIMENTS === 'true' ? '/' : process.env.PAGES_BASE || '/',
  srcDir: process.env.SITE_EXPERIMENTS === 'true' ? './experiments' : './src',
  publicDir: process.env.SITE_EXPERIMENTS === 'true' ? './experiments/public' : './public',
  outDir: process.env.SITE_EXPERIMENTS === 'true' ? './dist-experiments' : './dist',
  cacheDir: process.env.SITE_EXPERIMENTS === 'true' ? './node_modules/.astro-experiments' : './node_modules/.astro',
  output: 'static',
  devToolbar: { enabled: false },
});
