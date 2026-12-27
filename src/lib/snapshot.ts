// Synthetic fixture admission only. A trusted parser/session/harness supplies context.
type Obj = Record<string,unknown>;
export type Scope={site_id:string;room_id:string|null;mode:'room'|'whole_home'};
export type Context={scope:Scope;nowMs:number;offline:boolean;prior?:unknown};
const top=['api_version','snapshot_id','site_id','mode','room_id','observed_at','captured_at','ttl_seconds','source','cache_state','read_only','write_policy','authorization','capabilities'];
const base=['id','capability','availability','value_type','unit','reason'];
const states=['measured','estimated','stale','missing','unsupported','contradictory'];
const specs:Record<string,[string,string]>={temperature:['number','Cel'],humidity:['number','%'],occupancy:['integer','people'],light:['boolean','1'],air_pm25:['integer','ug/m3'],energy_import:['integer','Wh']};
function obj(x:unknown):x is Obj{return typeof x==='object'&&x!==null&&!Array.isArray(x)}
function exact(x:unknown,k:string[]):x is Obj{return obj(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a))}
function id(x:unknown):x is string{return typeof x==='string'&&/^[a-z0-9][a-z0-9._-]{0,127}$/.test(x)}
function num(x:unknown):x is number{return typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=Number.MAX_SAFE_INTEGER}
function stamp(x:unknown):number|null{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(x))return null;const t=Date.parse(x);return Number.isFinite(t)&&new Date(t).toISOString().replace('.000Z','Z')===x?t:null}
export function checkSnapshot(x:unknown,ctx:Context):string[]{
 const errors=new Set<string>(); const reject=(s:string)=>errors.add(s);
 if(!Number.isFinite(ctx.nowMs)||typeof ctx.offline!=='boolean')return ['context'];
 if(!exact(x,top))return ['top_keys'];
 const p=x;
 if(p.api_version!=='cave-client-contract-v1')reject('api_version');
 if(!id(p.snapshot_id)||!id(p.site_id)||p.site_id!==ctx.scope.site_id)reject('identity');
 if(p.mode!==ctx.scope.mode||p.room_id!==ctx.scope.room_id||
    (p.mode==='room'?!id(p.room_id):p.mode!=='whole_home'||p.room_id!==null))reject('scope');
 if(p.read_only!==true||p.write_policy!=='deny_all')reject('write_policy');
 if(!exact(p.authorization,['server_asserted'])||p.authorization.server_asserted!==true)reject('authorization');
 const o=stamp(p.observed_at),c=stamp(p.captured_at),t=p.ttl_seconds;
 const ttlOk=num(t)&&Number.isSafeInteger(t)&&t>=1&&t<=86400;
 if(o===null||c===null||o>c||c>ctx.nowMs)reject('time');
 if(!ttlOk)reject('ttl');
 const fresh=o!==null&&c!==null&&o<=c&&c<=ctx.nowMs&&ttlOk&&(ctx.nowMs-o)<(t as number)*1000;
 if(p.source==='live'){if(p.cache_state!=='fresh')reject('live_state_mismatch')}
 else if(p.source==='cache'){if(p.cache_state!=='stale'&&p.cache_state!=='offline')reject('cache_state_mismatch')}
 else reject('source');
 if(ctx.offline?(p.source!=='cache'||p.cache_state!=='offline'):p.cache_state==='offline')reject('offline_state_mismatch');
 const prior=ctx.prior;
 let priorCaps:Obj[]=[];
 if(obj(prior)&&['snapshot_id','site_id','room_id','mode','observed_at','captured_at','ttl_seconds'].every(k=>prior[k]===p[k])&&prior.source==='live'&&prior.cache_state==='fresh'&&Array.isArray(prior.capabilities))priorCaps=prior.capabilities.filter(obj);
 if(!Array.isArray(p.capabilities))return [...errors,'capabilities_type'];
 if(p.capabilities.length>(p.mode==='room'?6:128))reject('capability_limit');
 const seen=new Set<string>();
 for(const raw of p.capabilities){
   if(!obj(raw)){reject('capability_type');continue}
   const a=raw.availability, name=raw.capability;
   if(typeof a!=='string'||!states.includes(a)){reject('availability');continue}
   const bearing=['measured','estimated','stale'].includes(a);
   if(!exact(raw,bearing?[...base,'value']:base)){reject('capability_keys');continue}
   if(!id(raw.id)||seen.has(raw.id)){reject('capability_id');continue};seen.add(raw.id);
   if(typeof name!=='string'||!Object.hasOwn(specs,name)){reject('capability_name');continue}
   const [kind,unit]=specs[name]; if(raw.value_type!==kind||raw.unit!==unit)reject('canonical_type_unit');
   if(a==='measured'||a==='estimated'){
      if(raw.reason!==null)reject('reason');
      if(ctx.offline||p.source!=='live'||p.cache_state!=='fresh')reject('offline_fresh_upgrade');
      if(!fresh)reject('expired_fresh');
   }else if(typeof raw.reason!=='string'||!raw.reason)reject('reason');
   if(bearing){const v=raw.value;
     const valid=kind==='boolean'?typeof v==='boolean':num(v)&&(kind!=='integer'||Number.isSafeInteger(v)&&v>=0);
     if(!valid||(name==='humidity'&&num(v)&&(v<0||v>100)))reject('value_type_or_finite');
   }
   if(a==='stale'){
      const matches=priorCaps.filter(q=>q.id===raw.id);
      if(p.source!=='cache'||matches.length!==1||!['measured','estimated'].includes(String(matches[0]?.availability))||!['capability','value_type','unit','value'].every(k=>matches[0]?.[k]===raw[k]))reject('stale_without_previous_observation');
   }
 }
 return [...errors];
}
