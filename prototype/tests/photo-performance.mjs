import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import ts from 'typescript';
import { PlaneGeometry, Matrix4, Vector3 } from 'three';

// Run from prototype/. Compare the actual solver with HEAD using identical inputs.
const sources = {
  before: execFileSync('git', ['show', 'HEAD:prototype/src/scripts/photo-support.ts'], { encoding: 'utf8' }),
  after: readFileSync('src/scripts/photo-support.ts', 'utf8'),
};
for (const [version, source] of Object.entries(sources)) {
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText.replace(/from 'three'/g, `from '${import.meta.resolve('three')}'`);
  const { PhotoSupport, resolvePhotoContacts } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const geometry = new PlaneGeometry(1, 1, 12, 8);
  const matrix = new Matrix4().makeScale(.21, .148, .21);
  const offset = new Vector3(0, 0, -.00021);
  const base = Array.from({ length: geometry.attributes.position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(geometry.attributes.position, i).applyMatrix4(matrix));
  for (const layout of ['airborne', 'spread', 'stack']) for (const count of [4, 8, 15]) {
    const surfaces = Array.from({ length: count }, (_, i) => {
      const pose = matrix.clone().setPosition(layout === 'spread' ? ((i % 4) - 1.5) * .075 : 0,
        layout === 'spread' ? (Math.floor(i / 4) - 1.5) * .06 : 0, .0004 + i * .0001);
      return new PhotoSupport(geometry, pose, offset);
    });
    const times = [];
    for (let i = 0; i < 30; i++) {
      const points = base.map(p => { const point=p.clone(); if(layout==='airborne')point.z+=.1; return point; });
      const start = performance.now();
      const result = resolvePhotoContacts(points, geometry.index.array, surfaces, offset, -.00037);
      if (i >= 10) times.push(performance.now() - start);
      if (result.maxPenetration > 1e-9) throw Error('Unresolved contact');
    }
    times.sort((a, b) => a - b);
    console.log(JSON.stringify({ version, layout, count, medianMs: +times[10].toFixed(2) }));
  }
  geometry.dispose();
}
