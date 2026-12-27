export type Point = readonly [number, number];
export type TwinRoom = {id:string; label:string; polygon:Point[]; kind:'room'|'outdoor'; deviceBindings:string[]};
export type TwinLevel = {id:string;label:string;footprint:Point[];heightEstimateM:number;rooms:TwinRoom[];walls:Point[][];unconfirmedEdits:Point[][]};
export type TwinModel={schemaVersion:1;units:'m';geometryConfidence:'approximate';source:string;levels:TwinLevel[]};
export const MAX_TWIN_BYTES=256*1024;
type Obj=Record<string,unknown>;
const obj=(x:unknown):x is Obj=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x:Obj,k:string[])=>Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const str=(x:unknown,max:number):x is string=>typeof x==='string'&&x.length>0&&x.length<=max&&!/[\x00-\x1f\x7f]/.test(x);
const id=(x:unknown):x is string=>str(x,100)&&/^[a-z0-9][a-z0-9.-]*$/.test(x);
const num=(x:unknown,min:number,max:number):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>=min&&x<=max;
const point=(x:unknown):x is Point=>Array.isArray(x)&&x.length===2&&x.every(n=>num(n,-500,500));
const points=(x:unknown,min:number,max:number):x is Point[]=>Array.isArray(x)&&x.length>=min&&x.length<=max&&x.every(point);
export function area(p:Point[]):number {return Math.abs(p.reduce((a,[x,y],i)=>{const [u,v]=p[(i+1)%p.length];return a+x*v-y*u},0))/2;}
const polygon=(x:unknown):x is Point[]=>points(x,3,200)&&area(x)>0.001;
const lines=(x:unknown):x is Point[][]=>Array.isArray(x)&&x.length<=500&&x.every(p=>points(p,2,200));
export function parseTwin(raw:string):TwinModel|null {
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_TWIN_BYTES)return null;
  try {
    const m:unknown=JSON.parse(raw);
    if(!obj(m)||!exact(m,['schemaVersion','units','geometryConfidence','source','levels'])||m.schemaVersion!==1||m.units!=='m'||m.geometryConfidence!=='approximate'||!str(m.source,500)||!Array.isArray(m.levels)||m.levels.length<1||m.levels.length>16)return null;
    const floorIds=new Set<string>(),roomIds=new Set<string>();
    for(const f of m.levels){
      if(!obj(f)||!exact(f,['id','label','footprint','heightEstimateM','rooms','walls','unconfirmedEdits'])||!id(f.id)||floorIds.has(f.id)||!str(f.label,160)||!polygon(f.footprint)||!num(f.heightEstimateM,0.2,15)||!Array.isArray(f.rooms)||f.rooms.length>200||!lines(f.walls)||!lines(f.unconfirmedEdits))return null;
      floorIds.add(f.id);
      for(const r of f.rooms){
        if(!obj(r)||!exact(r,['id','label','polygon','kind','deviceBindings'])||!id(r.id)||!r.id.startsWith(f.id+'.')||roomIds.has(r.id)||!str(r.label,160)||!polygon(r.polygon)||(r.kind!=='room'&&r.kind!=='outdoor')||!Array.isArray(r.deviceBindings)||r.deviceBindings.length>200||!r.deviceBindings.every(id)||new Set(r.deviceBindings).size!==r.deviceBindings.length)return null;
        roomIds.add(r.id);if(roomIds.size>1000)return null;
      }
    }
    return m as unknown as TwinModel;
  } catch {return null}
}
export function planarProject(f:TwinLevel,w=820,h=530):(p:Point)=>Point {
  const all=[...f.footprint,...f.rooms.flatMap(r=>r.polygon),...f.walls.flat(),...f.unconfirmedEdits.flat()];
  const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]);let loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);
  // Guard valid but very thin geometry and bound rendering by viewport.
  const scale=Math.min((w-48)/Math.max(hiX-loX,0.01),(h-48)/Math.max(hiY-loY,0.01));
  const ox=(w-(hiX-loX)*scale)/2,oy=(h-(hiY-loY)*scale)/2;
  return ([x,y])=>[ox+(x-loX)*scale,oy+(hiY-y)*scale];
}
export function isometricProject(f:TwinLevel,w=820,h=300):(p:Point)=>Point {
  const transform=([x,y]:Point):Point=>[x-y,(x+y)*0.45];
  const projected:TwinLevel={...f,footprint:f.footprint.map(transform),rooms:f.rooms.map(r=>({...r,polygon:r.polygon.map(transform)})),walls:f.walls.map(l=>l.map(transform)),unconfirmedEdits:f.unconfirmedEdits.map(l=>l.map(transform))};
  const fit=planarProject(projected,w,h);
  return p=>fit(transform(p));
}
