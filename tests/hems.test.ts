import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hemsBundle,hemsModel} from '../src/lib/hems.ts';
const f=JSON.parse(readFileSync(new URL('../contracts/native-hems-client-v1.json',import.meta.url),'utf8'));
test('real native shadow intervals are never retained after denial',()=>{
 const m=hemsBundle(f)!;assert.equal(m.length,7);
 assert.deepEqual(m.map(x=>x.steps),[[3,3],[2],[3,1],[3,2],[3,1],[3,1],[3,1]]);
 assert.equal(m[0].interval,'1872–2039 Wh');assert.deepEqual(m[0].phase,['1757 mA','3479 mA','5218 mA']);
 for(const v of m.slice(1)){assert.equal(v.interval,null);assert.equal(v.phase,null);}
});
test('reject hidden denied bounds and nonterminal rejection',()=>{
 const x=structuredClone(f.cases[2]);x.steps[1].modeled_soc_lower_wh=0;assert.equal(hemsModel(x),null);
 const y=structuredClone(f.cases[1]);y.steps.push(structuredClone(f.cases[0].steps[0]));assert.equal(hemsModel(y),null);
 const z=structuredClone(f.cases[0]);z.steps[0].status=true;assert.equal(hemsModel(z),null);
 const a=structuredClone(f.cases[0]);a.steps[0].modeled_soc_lower_wh=10000001;assert.equal(hemsModel(a),null);
 const b=structuredClone(f.cases[0]);b.commands=['write'];assert.equal(hemsModel(b),null);
 const c=structuredClone(f.cases[0]);c.steps[1].modeled_phase_current_upper_ma=[0,0];assert.equal(hemsModel(c),null);
 const d=structuredClone(f);[d.cases[0],d.cases[1]]=[d.cases[1],d.cases[0]];assert.equal(hemsBundle(d),null);
});
