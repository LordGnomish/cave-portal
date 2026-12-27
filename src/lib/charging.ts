type Obj=Record<string,unknown>;
export type ChargingCard={label:string,value:string,state:string};
export type ChargingModel={cards:ChargingCard[];fault:string|null};
const object=(a:unknown):a is Obj=>!!a&&typeof a==='object'&&!Array.isArray(a);
const exact=(v:Obj,k:string[])=>Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>=min&&v<=max;
export function chargingModel(v:unknown):ChargingModel|null {
 if(!object(v)||!exact(v,['case','mode','read_only','write_policy','goe','tesla','commands'])||
    !int(v.case,0,8)||v.mode!=='synthetic_charging_read_only'||v.read_only!==true||v.write_policy!=='deny_all'||
    !Array.isArray(v.commands)||v.commands.length!==0||!object(v.goe)||!object(v.tesla))return null;
 const g=v.goe,t=v.tesla;
 if(!int(g.code,0,5)||!int(t.code,1,5))return null;
 let allowed='Not reported',soc='Not reported',reserve='Not reported',fault:string|null=null;
 if(g.code===0){
   if(!exact(g,['code','availability','allowed_amps','car','allow'])||g.availability!=='reported'||
      !int(g.allowed_amps,0,32)||!int(g.car,1,4)||!int(g.allow,0,1))return null;
   allowed=g.allowed_amps+' A';
 }else{
   if(g.availability!=='missing'||!exact(g,g.code===4&&'reported_error'in g?['code','availability','reported_error']:['code','availability']))return null;
   if('reported_error'in g){if(g.code!==4||!int(g.reported_error,0,255))return null;fault='Reported charger fault '+g.reported_error;}
 }
 if(t.code===1){
   if(!exact(t,['code','availability','usable_soc_bp','reserve_deficit_bp'])||t.availability!=='reported'||
      !int(t.usable_soc_bp,0,10000)||!int(t.reserve_deficit_bp,0,10000)||t.usable_soc_bp+t.reserve_deficit_bp>10000)return null;
   soc=(t.usable_soc_bp/100)+' %';reserve=(t.reserve_deficit_bp/100)+' pp';
 }else{
   if(t.availability!=='missing'||!exact(t,['code','availability']))return null;
 }
 return {cards:[
  {label:'Reported allowed current',value:allowed,state:g.code===0?'Reported limit, not measured current':'Unavailable'},
  {label:'Usable vehicle charge',value:soc,state:t.code===1?'Reported SOC':'Unavailable'},
  {label:'Departure reserve deficit',value:reserve,state:t.code===1?'Percentage points below departure reserve':'Unavailable'}
 ],fault};
}
export function chargingBundle(v:unknown):ChargingModel[]|null {
 if(!object(v)||!exact(v,['contract','cases'])||v.contract!=='native-charging-client-v1'||!Array.isArray(v.cases)||v.cases.length!==9)return null;
 const models:ChargingModel[]=[];
 for(let i=0;i<9;i++){const c=v.cases[i];if(!object(c)||c.case!==i)return null;const m=chargingModel(c);if(!m)return null;models.push(m);}
 return models;
}
