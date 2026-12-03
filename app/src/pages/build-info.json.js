import { execFileSync } from 'node:child_process';

export function GET() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
  return new Response(JSON.stringify({
    application: 'elma-emy', sourceRoot: 'app/src',
    mode: import.meta.env.PUBLIC_RELEASE === 'true' ? 'public' : 'development',
    rendering: 'photos-3d-reading-2d',
    commit: git('rev-parse', '--short', 'HEAD'),
    branch: git('branch', '--show-current'),
    dirty: Boolean(git('status', '--porcelain', '--untracked-files=no')),
    builtAt: new Date().toISOString(),
  }), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
