import {checkSnapshot,type Context} from './snapshot.ts';
import type {RoomModeViewModel,CapabilityView,Availability} from './presenter.ts';
export function nativeRoomModel(raw:unknown,ctx:Context):RoomModeViewModel|null {
 if(checkSnapshot(raw,ctx).length)return null;
 const p=raw as Record<string,unknown>, caps=p.capabilities as Array<Record<string,unknown>>;
 const age=ctx.nowMs-Date.parse(p.observed_at as string);
 const freshness=ctx.offline?'offline':p.source==='cache'||age>=(p.ttl_seconds as number)*1000?'stale':'fresh';
 const labels:Record<string,string>={temperature:'Temperature',humidity:'Humidity',occupancy:'Occupancy',light:'Light',air_pm25:'PM2.5',energy_import:'Energy import'};
 const capabilities:CapabilityView[]=caps.map(c=>{
    const availability=c.availability as Availability;
    let displayValue:string|null=null;
    if(['measured','estimated','stale'].includes(availability)){
      if(typeof c.value==='boolean')displayValue=c.value?'On':'Off';
      else if(typeof c.value==='number')displayValue=c.value+' '+(c.unit==='Cel'?'°C':String(c.unit));
    }
    return {id:String(c.id),label:labels[String(c.capability)]??'Unknown',availability,displayValue};
 });
 return {mode:p.mode==='whole_home'?'home':'room',label:'Native room fixture',freshness,capabilities};
}
