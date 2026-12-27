type Obj=Record<string,unknown>;
export type HemsModel={label:string,status:number,steps:number[],interval:string|null,phase:string[]|null};
const names=['valid_charge_discharge','reserve_breach_cannot_be_rescued','mid_horizon_grid_loss','later_phase_envelope','manual_hold','stale_observation','writer_loss'];
export const scenarioLabels=['Charge then discharge','Reserve constraint','Grid loss','Phase constraint','Manual hold','Stale observation','Writer loss'];
const object=(a:unknown):a is Obj=>!!a&&typeof a==='object'&&!Array.isArray(a);
const exact=(v:Obj,k:string[])=>Object.keys(v).length===k.length&&k.every(x=>Object.prototype.hasOwnProperty.call(v,x));
const int=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
export function hemsModel(raw:unknown):HemsModel|null {
 if(!object(raw)||!exact(raw,['scenario','mode','read_only','write_policy','commands','steps'])||typeof raw.scenario!=='string'||
    !names.includes(raw.scenario)||raw.mode!=='synthetic_hems_shadow'||raw.read_only!==true||raw.write_policy!=='deny_all'||
    !Array.isArray(raw.commands)||raw.commands.length!==0||!Array.isArray(raw.steps)||raw.steps.length<1||raw.steps.length>2)return null;
 let status=0,interval:string|null=null,phase:string[]|null=null;const steps:number[]=[];
 for(let i=0;i<raw.steps.length;i++){
    const step=raw.steps[i];if(!object(step)||!int(step.status,0,3))return null;
    status=step.status;steps.push(status);
    if(status===3){
      if(!exact(step,['status','modeled_soc_lower_wh','modeled_soc_upper_wh','modeled_phase_current_upper_ma'])||
        !int(step.modeled_soc_lower_wh,0,10000000)||!int(step.modeled_soc_upper_wh,step.modeled_soc_lower_wh,10000000)||
        !Array.isArray(step.modeled_phase_current_upper_ma)||step.modeled_phase_current_upper_ma.length!==3||
        !step.modeled_phase_current_upper_ma.every(x=>int(x,0,1000000)))return null;
      interval=step.modeled_soc_lower_wh+'–'+step.modeled_soc_upper_wh+' Wh';
      phase=step.modeled_phase_current_upper_ma.map(x=>String(x)+' mA');
    }else{
      if(!exact(step,['status'])||i!==raw.steps.length-1)return null;
      interval=null;phase=null;
    }
 }
 return {label:scenarioLabels[names.indexOf(raw.scenario)],status,steps,interval,phase};
}
export function hemsBundle(raw:unknown):HemsModel[]|null{
 if(!object(raw)||!exact(raw,['contract','cases'])||raw.contract!=='native-hems-client-v1'||!Array.isArray(raw.cases)||raw.cases.length!==names.length)return null;
 const result:HemsModel[]=[];
 for(let i=0;i<names.length;i++){const c=raw.cases[i];if(!object(c)||c.scenario!==names[i])return null;const m=hemsModel(c);if(!m)return null;result.push(m);}
 return result;
}
export const shadowStatus=['Invalid input','Policy or safety precondition failed','Physical phase or reserve constraint','Shadow admission only'];
