import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {energyObservationBundle} from '../src/lib/energyObservation.ts';
const f=JSON.parse(readFileSync(new URL('../contracts/energy-observation-v1.synthetic.json',import.meta.url),'utf8'));
const model=()=>energyObservationBundle(f)!;
test('grid import and electrical input preserve distinct role, interval and capture vs observation',()=>{
 const rows=model()[0].rows;
 assert.deepEqual(rows.map(x=>[x.value,x.status,x.ageSeconds]),[['+120 W · Import','Fresh synthetic',30],['130–131 W · Electrical input','Fresh synthetic',3]]);
 assert.equal(rows[0].lastObservation,'2026-01-01 11:59:35 UTC');
 assert.ok(!JSON.stringify(rows).includes('130.5'));
});
test('grid export uses explicit role/direction split, age 59 seconds fresh',()=>{
 assert.equal(model()[1].rows[0].value,'−250 W · Export');
 assert.equal(model()[1].rows[0].ageSeconds,59);
 assert.equal(model()[1].rows[1].ageSeconds,1);
});
test('half-open age rejects exactly 60s despite recent receipt, unknown has no value or time',()=>{
 const [stale,unknown]=model()[2].rows;
 assert.equal(stale.status,'Stale synthetic');assert.equal(stale.value,null);assert.equal(stale.ageSeconds,60);assert.equal(stale.lastObservation,'2026-01-01 11:59:59 UTC');
 assert.equal(unknown.status,'Unknown');assert.equal(unknown.value,null);assert.equal(unknown.lastObservation,null);assert.equal(unknown.ageSeconds,null);
 assert.ok(!JSON.stringify(model()[2]).includes('730 W'));
});
test('measured zero interval stays explicit and does not imply off or unknown',()=>{
 assert.deepEqual(model()[3].rows.map(x=>x.value),['0 W · Balanced','0–0 W · Electrical input']);
 assert.ok(model()[3].rows.every(x=>x.status==='Fresh synthetic'));
});
test('non-grid SMA role has no grid data; independent valid IDM row remains visible',()=>{
 assert.equal(model()[4].rows[0].status,'Unsupported role');assert.equal(model()[4].rows[0].value,null);
 assert.equal(model()[4].rows[1].value,'125–130 W · Electrical input');
});
test('reject contradictory SMA role/direction, noninteger, booleans, overflow and timestamps',()=>{
 const changes=[{unit:'kW'},{grid_import_w:1.5},{grid_import_w:true},{grid_import_w:1000001},{grid_import_w:-1},{grid_export_w:1},{direction:'export'},{direction:'balanced'},{role:'der'},{role:'battery_soc'},{grid_present:false},{present:false},{observed_at:'2026-01-01T12:00:01Z'},{capture_lower_at:'2026-01-01T11:59:36Z'},{capture_lower_at:'2026-02-30T12:00:00Z'},{observed_at:'2026-01-01T12:00:00+00:00'},{capture_lower_at:null},{state:'estimated'},{state:'unknown'},{trusted:true},{actionable:true}];
 for(const c of changes){const x=structuredClone(f);Object.assign(x.scenarios[0].rows[0],c);assert.equal(energyObservationBundle(x),null,JSON.stringify(c));}
});
test('reject IDM reversed, noninteger, negative and contradictory intervals or hidden flags',()=>{
 const changes=[{lo_w:132},{lo_w:-1},{hi_w:129},{hi_w:1000001},{hi_w:130.5},{lo_w:true},{unit:'kW'},{interval_present:false},{present:false},{capture_lower_at:'2026-01-01T11:59:59Z'},{observed_at:'2026-01-01T12:00:01Z'},{trusted:true},{actionable:true},{thermal_output_w:3500}];
 for(const c of changes){const x=structuredClone(f);Object.assign(x.scenarios[0].rows[1],c);assert.equal(energyObservationBundle(x),null,JSON.stringify(c));}
});
test('stale IDM suppresses both bounds but not fresh SMA, capture lower bound drives freshness',()=>{
 const x=structuredClone(f);x.scenarios[0].rows[1].capture_lower_at='2026-01-01T11:59:00Z';
 const [sma,idm]=energyObservationBundle(x)![0].rows;
 assert.equal(sma.value,'+120 W · Import');assert.equal(idm.status,'Stale synthetic');assert.equal(idm.value,null);assert.equal(idm.lastObservation,'2026-01-01 11:59:58 UTC');
});
test('unknown and unsupported roles reject hidden bounds and timestamps',()=>{
 for(const c of [{lo_w:0},{hi_w:0},{observed_at:'2026-01-01T11:59:00Z'},{interval_present:true},{present:true}]){const x=structuredClone(f);Object.assign(x.scenarios[2].rows[1],c);assert.equal(energyObservationBundle(x),null);}
 for(const c of [{grid_import_w:0},{grid_export_w:0},{direction:'balanced'},{role:'grid'},{grid_present:true},{present:true}]){const x=structuredClone(f);Object.assign(x.scenarios[4].rows[0],c);assert.equal(energyObservationBundle(x),null);}
});
test('deny writes and unexpected provenance or topology',()=>{
 for(const c of [{commands:['write']},{mode:'live'},{scope:'actual'},{read_only:false},{write_policy:'allow'},{evaluation_now:'invalid'}]){const x=structuredClone(f);Object.assign(x,c);assert.equal(energyObservationBundle(x),null);}
 const x=structuredClone(f);x.scenarios[0].rows.reverse();assert.equal(energyObservationBundle(x),null);
 const y=structuredClone(f);y.scenarios[0].rows[0].metric='idm_electrical_input';assert.equal(energyObservationBundle(y),null);
});
