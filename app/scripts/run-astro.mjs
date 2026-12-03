import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const require = createRequire(import.meta.url);
const args = process.argv.slice(2);
const experimentIndex = args.indexOf('--experiments');
const experiments = experimentIndex >= 0;
if (experiments) args.splice(experimentIndex, 1);
if (experiments && args[0] === 'dev' && !['stop', 'status', 'logs'].includes(args[1])) args.push('--ignore-lock');
const cli = join(dirname(require.resolve('astro/package.json')), 'bin/astro.mjs');
console.log(experiments ? '历史实验 · app/experiments · 端口 4323' : '正式站统一源码 · app/src · 照片 3D / 阅读 2D');
const result = spawnSync(process.execPath, [cli, ...args], {
  cwd: root,
  env: { ...process.env, SITE_EXPERIMENTS: String(experiments), PUBLIC_RELEASE: String(!experiments) },
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
