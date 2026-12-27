type Obj=Record<string,unknown>;
type Metric='sma_grid_power'|'idm_electrical_input';
type Row={metric:Metric;label:string;status:'Fresh synthetic'|'Stale synthetic'|'Unknown'|'Unsupported role';value:string|null;lastObservation:string|null;ageSeconds:number|null};
export type EnergyObservationModel={label:string;rows:Row[]};
const scenarios=['fresh_import','fresh_export','stale_unknown','measured_zero','non_grid_role'] as const;
export const observationScenarioLabels=['Fresh import and electrical input','Fresh export and electrical input','Stale grid and unknown electrical input','Measured zero (not unknown)','Non-grid SMA role (not mislabeled)'];
const labels:Record<Metric,string>={sma_grid_power:'SMA · Grid active power',idm_electrical_input:'IDM · Electrical input interval'};
const record=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(v:Obj,k:string[])=>Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const int=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=lo&&v<=hi;
const parseTime=(v:unknown):number|null=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(v))return null;
 const n=Date.parse(v);return Number.isFinite(n)&&new Date(n).toISOString()===v.slice(0,-1)+'.000Z'?n:null;
};
const humanTime=(n:number)=>new Date(n).toISOString().slice(0,19).replace('T',' ')+' UTC';
const MAX_AGE_SECONDS=60; // Fixture-only half-open presentation window, not a production safety TTL.
const MAX_NORMALIZED_W=1000000; // Fictional UI bound, not a device rating.
function timing(v:Obj,now:number){
 const capture=parseTime(v.capture_lower_at),observed=parseTime(v.observed_at);
 if(capture===null||observed===null||capture>observed||observed>now)return null;
 return {lastObservation:humanTime(observed),ageSeconds:(now-capture)/1000};
}
const absentTiming=(v:Obj)=>v.capture_lower_at===null&&v.observed_at===null;
const base=(metric:Metric)=>({metric,label:labels[metric]});
function denied(metric:Metric,status:'Unknown'|'Unsupported role'):Row{return {...base(metric),status,value:null,lastObservation:null,ageSeconds:null};}
function timed(metric:Metric,time:{lastObservation:string;ageSeconds:number},value:string):Row{
 const fresh=time.ageSeconds<MAX_AGE_SECONDS;
 return {...base(metric),status:fresh?'Fresh synthetic':'Stale synthetic',value:fresh?value:null,...time};
}
function smaRow(v:unknown,now:number):Row|null{
 if(!record(v)||!exact(v,['metric','state','role','direction','unit','present','grid_present','grid_import_w','grid_export_w','capture_lower_at','observed_at','trusted','actionable'])||
 v.metric!=='sma_grid_power'||v.unit!=='W'||v.trusted!==false||v.actionable!==false)return null;
 const absent=v.present===false&&v.grid_present===false&&v.grid_import_w===null&&v.grid_export_w===null&&v.direction===null&&absentTiming(v);
 if(v.state==='unknown')return absent&&v.role===null?denied('sma_grid_power','Unknown'):null;
 if(v.state==='unsupported_role')return absent&&(v.role==='der'||v.role==='battery_soc')?denied('sma_grid_power','Unsupported role'):null;
 if(v.state!=='measured'||v.role!=='grid'||v.present!==true||v.grid_present!==true||
 !int(v.grid_import_w,0,MAX_NORMALIZED_W)||!int(v.grid_export_w,0,MAX_NORMALIZED_W)||
 (v.grid_import_w!==0&&v.grid_export_w!==0))return null;
 const expected=v.grid_import_w>0?'import':v.grid_export_w>0?'export':'balanced';
 if(v.direction!==expected)return null;
 const time=timing(v,now);if(!time)return null;
 const value=expected==='import'?'+'+v.grid_import_w+' W · Import':expected==='export'?'−'+v.grid_export_w+' W · Export':'0 W · Balanced';
 return timed('sma_grid_power',time,value);
}
function idmRow(v:unknown,now:number):Row|null{
 if(!record(v)||!exact(v,['metric','state','unit','present','interval_present','lo_w','hi_w','capture_lower_at','observed_at','trusted','actionable'])||v.metric!=='idm_electrical_input'||v.unit!=='W'||v.trusted!==false||v.actionable!==false)return null;
 if(v.state==='unknown')return v.present===false&&v.interval_present===false&&v.lo_w===null&&v.hi_w===null&&absentTiming(v)?denied('idm_electrical_input','Unknown'):null;
 if(v.state!=='measured'||v.present!==true||v.interval_present!==true||!int(v.lo_w,0,MAX_NORMALIZED_W)||!int(v.hi_w,v.lo_w,MAX_NORMALIZED_W))return null;
 const time=timing(v,now);if(!time)return null;
 return timed('idm_electrical_input',time,v.lo_w+'–'+v.hi_w+' W · Electrical input');
}
export function energyObservationBundle(raw:unknown):EnergyObservationModel[]|null{
 if(!record(raw)||!exact(raw,['contract','scope','read_only','write_policy','commands','evaluation_now','scenarios'])||
 raw.contract!=='energy-observation-v1'||raw.scope!=='synthetic-normalized-fixture'||raw.read_only!==true||
 raw.write_policy!=='deny_all'||!Array.isArray(raw.commands)||raw.commands.length!==0||
 !Array.isArray(raw.scenarios)||raw.scenarios.length!==scenarios.length)return null;
 const now=parseTime(raw.evaluation_now);if(now===null)return null;
 const result:EnergyObservationModel[]=[];
 for(let i=0;i<scenarios.length;i++){
  const entry=raw.scenarios[i];if(!record(entry)||!exact(entry,['scenario','rows'])||entry.scenario!==scenarios[i]||!Array.isArray(entry.rows)||entry.rows.length!==2)return null;
  const sma=smaRow(entry.rows[0],now),idm=idmRow(entry.rows[1],now);if(!sma||!idm)return null;
  result.push({label:observationScenarioLabels[i],rows:[sma,idm]});
 }
 return result;
}
