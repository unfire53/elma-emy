import assert from 'node:assert/strict';
import test from 'node:test';
import { PlaneGeometry, Matrix4, Vector3 } from 'three';
import { PhotoSupport, resolvePhotoContacts } from '../src/scripts/photo-support.ts';

test('support follows a tilted surface and ignores non-overlapping desk points',()=>{
 const geometry=new PlaneGeometry(.2,.15,4,4);
 const p=geometry.attributes.position;
 for(let i=0;i<p.count;i++)p.setZ(i,.01+p.getX(i)*.03);
 const surface=new PhotoSupport(geometry,new Matrix4().makeTranslation(.3,-.2,0));
 assert.ok(Math.abs(surface.height(.35,-.2)-.0115)<1e-8);
 assert.equal(surface.height(0,0),-Infinity);
 geometry.dispose();
});

const pointsOf=g=>Array.from({length:g.attributes.position.count},(_,i)=>new Vector3().fromBufferAttribute(g.attributes.position,i));
test('crossing thin strips collide even though no incoming vertex is over the support',()=>{
 const bottom=new PlaneGeometry(.2,.004,1,1);
 const surface=new PhotoSupport(bottom,new Matrix4().makeTranslation(0,0,.01));
 const top=new PlaneGeometry(.004,.2,1,1),points=pointsOf(top);
 assert.ok(points.every(p=>surface.height(p.x,p.y)===-Infinity),'the old vertex-only detector misses this case');
 const result=resolvePhotoContacts(points,top.index.array,[surface],new Vector3(0,0,-.00021),-.00037);
 assert.ok(result.contacts>0);assert.ok(result.maxPenetration<1e-9);
 // The centre lies on the common diagonal of the incoming two triangles.
 assert.ok((points[1].z+points[2].z)/2>=.01024-1e-8);
 bottom.dispose();top.dispose();
});

test('a small raised collider inside a large face is detected without lifting the remote edge',()=>{
 const bottom=new PlaneGeometry(.01,.01,1,1);
 const surface=new PhotoSupport(bottom,new Matrix4().makeTranslation(.085,.055,.003));
 const top=new PlaneGeometry(.21,.15,12,8),points=pointsOf(top);
 const result=resolvePhotoContacts(points,top.index.array,[surface],new Vector3(0,0,-.00021),-.00037);
 assert.ok(result.contacts>0);assert.ok(result.maxPenetration<1e-9);
 assert.ok(Math.max(...points.map(p=>p.z))>.003);
 assert.equal(points.find(p=>p.x<-.1&&p.y<-.07).z,0,'the far corner must not float with the contact');
 bottom.dispose();top.dispose();
});

test('separated photos leave the original curve unchanged',()=>{
 const geometry=new PlaneGeometry(.21,.15,12,8);
 const points=pointsOf(geometry);points.forEach(p=>{p.z=.0007*(p.x/.105)**6;});
 const before=points.map(p=>p.z);
 const surface=new PhotoSupport(geometry,new Matrix4().makeTranslation(.5,0,.1));
 const result=resolvePhotoContacts(points,geometry.index.array,[surface],new Vector3(0,0,-.00021),-.00037);
 assert.equal(result.contacts,0);assert.deepEqual(points.map(p=>p.z),before);
 geometry.dispose();
});

test('support uses the raised edge rather than the photo centre',()=>{
 const geometry=new PlaneGeometry(.2,.15,10,10),p=geometry.attributes.position;
 for(let i=0;i<p.count;i++)p.setZ(i,.0007*(p.getX(i)/.1)**6+.00035*(p.getY(i)/.075)**8);
 const surface=new PhotoSupport(geometry,new Matrix4());
 assert.ok(Math.abs(surface.height(0,0))<1e-8);
 assert.ok(surface.height(.1,.075)>.00104);
 geometry.dispose();
});

test('a dense stack resolves the displayed pose without intermediate poses',()=>{
 const geometry=new PlaneGeometry(.21,.148,12,8);
 const reverse=new Vector3(0,0,-.00021);
 const surfaces=Array.from({length:15},(_,i)=>new PhotoSupport(geometry,new Matrix4().makeTranslation(0,0,.0004+i*.0001),reverse));
 const airborne=pointsOf(geometry).map(p=>p.add(new Vector3(0,0,.1)));
 const before=airborne.map(p=>p.z);
 assert.equal(resolvePhotoContacts(airborne,geometry.index.array,surfaces,reverse,-.00037).contacts,0);
 assert.deepEqual(airborne.map(p=>p.z),before);
 // Jump directly to the final sampled pose, as happens after a slow frame.
 const landed=pointsOf(geometry);
 const result=resolvePhotoContacts(landed,geometry.index.array,surfaces,reverse,-.00037);
 assert.ok(result.contacts>0);assert.ok(result.maxPenetration<1e-9);
 assert.ok(landed.every(p=>p.z>=.00204-1e-8));
 // Repeated calls must reuse topology without retaining prior contact heights.
 const repeated=pointsOf(geometry);
 resolvePhotoContacts(repeated,geometry.index.array,surfaces,reverse,-.00037);
 assert.deepEqual(repeated.map(p=>p.z),landed.map(p=>p.z));
 geometry.dispose();
});
