import { BufferGeometry, Matrix4, Vector3 } from 'three';

export type PhotoContact = { ids: number[]; weights: number[]; height: number };
type Point = { x:number; y:number };
function cross(a:Point,b:Point,c:Point) { return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x); }
function weights(t:number[],x:number,y:number) {
  const d=(t[4]-t[7])*(t[0]-t[6])+(t[6]-t[3])*(t[1]-t[7]);
  if(Math.abs(d)<1e-16)return undefined;
  const a=((t[4]-t[7])*(x-t[6])+(t[6]-t[3])*(y-t[7]))/d;
  const b=((t[7]-t[1])*(x-t[6])+(t[0]-t[6])*(y-t[7]))/d;
  return [a,b,1-a-b];
}
function intersection(a:number[],b:number[]) {
  let polygon:Point[]=[{x:a[0],y:a[1]},{x:a[3],y:a[4]},{x:a[6],y:a[7]}];
  const clip=[{x:b[0],y:b[1]},{x:b[3],y:b[4]},{x:b[6],y:b[7]}];
  const sign=Math.sign(cross(clip[0],clip[1],clip[2]));
  for(let edge=0;edge<3&&polygon.length;edge++) {
    const from=clip[edge],to=clip[(edge+1)%3],output:Point[]=[];
    for(let i=0;i<polygon.length;i++) {
      const p=polygon[i],q=polygon[(i+1)%polygon.length];
      const dp=sign*cross(from,to,p),dq=sign*cross(from,to,q);
      if(dp>=-1e-12)output.push(p);
      if((dp>0&&dq<0)||(dp<0&&dq>0)) {
        const t=dp/(dp-dq);output.push({x:p.x+(q.x-p.x)*t,y:p.y+(q.y-p.y)*t});
      }
    }
    polygon=output;
  }
  return polygon;
}

/** Exact triangle heights, indexed in desk XY so separated prints add no lift. */
export class PhotoSupport {
  private cells = new Map<string, number[][]>();
  private minX=Infinity; private maxX=-Infinity;
  private minY=Infinity; private maxY=-Infinity; private maxZ=-Infinity;
  constructor(geometry: BufferGeometry, matrix: Matrix4, reverseOffset?:Vector3) {
    const p = geometry.attributes.position, index = geometry.index!;
    const vertices = Array.from({length:p.count}, (_,i) => new Vector3().fromBufferAttribute(p,i).applyMatrix4(matrix));
    for(const offset of reverseOffset?[new Vector3(),reverseOffset]:[new Vector3()]) for(let i=0;i<index.count;i+=3) {
      const a=vertices[index.getX(i)], b=vertices[index.getX(i+1)], c=vertices[index.getX(i+2)];
      const triangle=[a.x+offset.x,a.y+offset.y,a.z+offset.z,b.x+offset.x,b.y+offset.y,b.z+offset.z,c.x+offset.x,c.y+offset.y,c.z+offset.z];
      const xs=[triangle[0],triangle[3],triangle[6]],ys=[triangle[1],triangle[4],triangle[7]];
      this.minX=Math.min(this.minX,...xs);this.maxX=Math.max(this.maxX,...xs);
      this.minY=Math.min(this.minY,...ys);this.maxY=Math.max(this.maxY,...ys);
      this.maxZ=Math.max(this.maxZ,triangle[2],triangle[5],triangle[8]);
      for(let x=Math.floor(Math.min(...xs)/.01);x<=Math.floor(Math.max(...xs)/.01);x++)
        for(let y=Math.floor(Math.min(...ys)/.01);y<=Math.floor(Math.max(...ys)/.01);y++) {
          const key=`${x},${y}`, bucket=this.cells.get(key)??[];
          bucket.push(triangle);this.cells.set(key,bucket);
        }
    }
  }
  /** All vertices of the triangle-overlap polygon, including edge crossings
   * and collider vertices inside the falling face. Height differences are
   * linear on this polygon, so testing just its extrema is sufficient.
   */
  contacts(points:Vector3[], indices:ArrayLike<number>, offset:Vector3, gap=.00003) {
    const contacts:PhotoContact[]=[];
    // Reject entire prints before visiting their spatial buckets.
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity;
    for(const p of points){minX=Math.min(minX,p.x+offset.x);maxX=Math.max(maxX,p.x+offset.x);minY=Math.min(minY,p.y+offset.y);maxY=Math.max(maxY,p.y+offset.y);minZ=Math.min(minZ,p.z+offset.z);}
    if(maxX<this.minX||minX>this.maxX||maxY<this.minY||minY>this.maxY||minZ>this.maxZ+gap)return contacts;
    for(let i=0;i<indices.length;i+=3) {
      const ids=[indices[i],indices[i+1],indices[i+2]];
      const a=ids.flatMap(id=>{const p=points[id];return[p.x+offset.x,p.y+offset.y,p.z+offset.z];});
      const candidates=new Set<number[]>();
      for(let x=Math.floor(Math.min(a[0],a[3],a[6])/.01);x<=Math.floor(Math.max(a[0],a[3],a[6])/.01);x++)
        for(let y=Math.floor(Math.min(a[1],a[4],a[7])/.01);y<=Math.floor(Math.max(a[1],a[4],a[7])/.01);y++)
          for(const triangle of this.cells.get(`${x},${y}`)??[])candidates.add(triangle);
      for(const b of candidates) {
        if(Math.min(a[2],a[5],a[8])>Math.max(b[2],b[5],b[8])+gap)continue;
        for(const p of intersection(a,b)) {
          const wa=weights(a,p.x,p.y),wb=weights(b,p.x,p.y);
          if(!wa||!wb)continue;
          const height=wb[0]*b[2]+wb[1]*b[5]+wb[2]*b[8]+gap-offset.z;
          const clamped=wa.map(w=>Math.max(0,w));
          contacts.push({ids,weights:clamped,height});
        }
      }
    }
    return contacts;
  }
  height(x:number,y:number) {
    let height=-Infinity;
    for(const t of this.cells.get(`${Math.floor(x/.01)},${Math.floor(y/.01)}`)??[]) {
      const [ax,ay,az,bx,by,bz,cx,cy,cz]=t;
      const d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);
      if(Math.abs(d)<1e-12)continue;
      const a=((by-cy)*(x-cx)+(cx-bx)*(y-cy))/d;
      const b=((cy-ay)*(x-cx)+(ax-cx)*(y-cy))/d, c=1-a-b;
      if(Math.min(a,b,c)>=-1e-7)height=Math.max(height,a*az+b*bz+c*cz);
    }
    return height;
  }
}

/** Project local contact constraints; distribute bending displacement to nearby
 * vertices, then enforce every overlap extremum once more. Only upward changes
 * are made, so satisfying a later contact cannot break an earlier one.
 */
const adjacencyCache=new WeakMap<object, number[][]>();
const zeroOffset=new Vector3();

export function resolvePhotoContacts(points:Vector3[], indices:ArrayLike<number>, surfaces:PhotoSupport[], reverseOffset:Vector3, floor:number) {
  const contacts=surfaces.flatMap(surface=>[
    ...surface.contacts(points,indices,zeroOffset),
    ...surface.contacts(points,indices,reverseOffset),
  ]);
  const target=points.map(p=>p.z);
  let adjacent=adjacencyCache.get(indices);
  if(!adjacent){
    const sets=points.map(()=>new Set<number>());
    for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
      const a=indices[i+j];for(let k=0;k<3;k++)if(j!==k)sets[a].add(indices[i+k]);
    }
    adjacent=sets.map(set=>[...set]);adjacencyCache.set(indices,adjacent);
  }
  const project=()=>{
    for(const p of points)p.z=Math.max(p.z,floor-Math.min(0,reverseOffset.z));
    for(const contact of contacts) {
      const [a,b,c]=contact.ids,[wa,wb,wc]=contact.weights;
      const z=points[a].z*wa+points[b].z*wb+points[c].z*wc;
      const delta=contact.height-z;
      if(delta<=0)continue;
      const correction=delta/(wa*wa+wb*wb+wc*wc);
      points[a].z+=correction*wa;points[b].z+=correction*wb;points[c].z+=correction*wc;
    }
  };
  for(let iteration=0;iteration<3;iteration++) {
    project();
    const displacement=points.map((p,i)=>p.z-target[i]);
    for(let i=0;i<points.length;i++) {
      let sum=0;for(const j of adjacent[i])sum+=displacement[j];
      if(adjacent[i].length)points[i].z=Math.max(points[i].z,target[i]+.65*sum/adjacent[i].length);
    }
  }
  project();
  return {contacts:contacts.length,maxPenetration:contacts.reduce((max,c)=>Math.max(max,c.height-c.ids.reduce((sum,id,i)=>sum+points[id].z*c.weights[i],0)),0)};
}
