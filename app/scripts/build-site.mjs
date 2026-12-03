import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
await import('./check-assets.mjs');
const cli = join(dirname(require.resolve('astro/package.json')), 'bin/astro.mjs');
const result = spawnSync(process.execPath, [cli, 'build'], {
  stdio: 'inherit', env: { ...process.env, SITE_EXPERIMENTS: 'false', PUBLIC_RELEASE: 'true' },
});
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);
await import('./prepare-motion-chunks.mjs');
await import('./package-lean.mjs');
