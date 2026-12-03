import assert from 'node:assert/strict';
import test from 'node:test';
import { selectPhotoShadows } from '../src/scripts/photo-shadow-selection.ts';

const sheet = (x, z) => ({ left:x, right:x+.2, bottom:0, top:.15, minZ:z, maxZ:z+.0001 });
test('isolated and separated sheets need no live shadow pass', () => {
  for (const footprints of [[sheet(0,0)], [sheet(0,0),sheet(.3,.01)], [undefined,sheet(0,0)]]) {
    const selected=selectPhotoShadows(footprints);
    assert.equal(selected.casters.size,0);assert.equal(selected.receivers.size,0);
  }
});
test('sunlight-aligned overlap selects the upper caster and lower receiver', () => {
  const selected=selectPhotoShadows([sheet(0,0),sheet(.05,.01)]);
  assert.deepEqual([...selected.casters],[1]);assert.deepEqual([...selected.receivers],[0]);
});
test('wide filtering applies only to settled receivers below a separated airborne sheet', () => {
  const overlap = [sheet(0,0), sheet(.05,.09),sheet(.4,0)];
  assert.deepEqual([...selectPhotoShadows(overlap,[false,true,false]).softReceivers],[0]);
  assert.equal(selectPhotoShadows(overlap,[false,false,false]).softReceivers.size,0);
  assert.equal(selectPhotoShadows(overlap,[true,true,false]).softReceivers.size,0);
  assert.equal(selectPhotoShadows([sheet(0,0),sheet(.05,.001)],[false,true]).softReceivers.size,0);
  assert.equal(selectPhotoShadows([sheet(0,0),undefined],[false,true]).softReceivers.size,0);
});
test('grazing contacts and retired footprints do not keep a live shadow pass', () => {
  assert.equal(selectPhotoShadows([sheet(0,0),sheet(.1999,.01)]).casters.size,0);
  assert.equal(selectPhotoShadows([sheet(0,0),undefined]).casters.size,0);
});
