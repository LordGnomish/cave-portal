import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chargingModel,chargingBundle} from '../src/lib/charging.ts';
const f=JSON.parse(readFileSync(new URL('../contracts/native-charging-client-v1.json',import.meta.url),'utf8'));
test('actual native charging cases preserve zero versus missing and no measured current',()=>{
 const expected=[['16 A','80 %','0 pp'],['0 A','80 %','0 pp'],['Not reported','80 %','0 pp'],['16 A','0 %','20 pp'],['16 A','Not reported','Not reported'],['16 A','Not reported','Not reported'],['16 A','Not reported','Not reported'],['Not reported','15 %','5 pp'],['Not reported','Not reported','Not reported']];
 assert.equal(chargingBundle(f)?.length,9);
 assert.deepEqual(f.cases.map((x:unknown)=>chargingModel(x)!.cards.map(c=>c.value)),expected);
 assert.equal(chargingModel(f.cases[7])!.fault,'Reported charger fault 16');
});
test('deny malformed false-as-zero, hidden values or any write policy',()=>{
 for(const patch of [(x:any)=>x.goe.allowed_amps=false,(x:any)=>x.goe.car=0,(x:any)=>x.tesla.usable_soc_bp=10001,(x:any)=>x.read_only=false,(x:any)=>x.commands=['write'],(x:any)=>x.write_policy='allow']){
   const x=structuredClone(f.cases[0]);patch(x);assert.equal(chargingModel(x),null);
 }
 const g=structuredClone(f.cases[2]);g.goe.allowed_amps=0;assert.equal(chargingModel(g),null);
 const t=structuredClone(f.cases[4]);t.tesla.usable_soc_bp=0;assert.equal(chargingModel(t),null);
});
test('bundle rejects swapped cases, extra fields and nonempty command list',()=>{
 const x=structuredClone(f);[x.cases[0],x.cases[1]]=[x.cases[1],x.cases[0]];assert.equal(chargingBundle(x),null);
 const y=structuredClone(f);y.cases[0].commands=['write'];assert.equal(chargingBundle(y),null);
 const z=structuredClone(f);z.cases[0].goe.extra='unexpected';assert.equal(chargingBundle(z),null);
});
