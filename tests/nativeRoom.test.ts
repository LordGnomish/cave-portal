import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nativeRoomModel} from '../src/lib/nativeRoom.ts';
import {valueText} from '../src/lib/presenter.ts';
import type {Context} from '../src/lib/snapshot.ts';
const f=JSON.parse(readFileSync(new URL('../contracts/native-room-client-v1.json',import.meta.url),'utf8'));
const ctx:Context={scope:{site_id:'site-1',room_id:'room-1',mode:'room'},nowMs:Date.parse(f.evaluation_now),offline:false};
test('ten actual native backend outputs become read-only presentation values',()=>{
 const models=f.cases.map((p:unknown)=>nativeRoomModel(p,ctx));assert.equal(models.length,10);assert.ok(models.every(Boolean));
 const values=models.map(m=>valueText(m!.capabilities[0]));
 assert.deepEqual(values,['21 °C','0 °C','21 °C','Not reported','Not supported','Value withheld','Not reported','On','Off','Not reported']);
 assert.equal(models[2]!.capabilities[0].availability,'estimated');assert.equal(models[6]!.freshness,'stale');
});
test('native case identity or value tamper rejected',()=>{
 let p=structuredClone(f.cases[0]);p.room_id='other';assert.equal(nativeRoomModel(p,ctx),null);
 p=structuredClone(f.cases[3]);p.capabilities[0].value=0;assert.equal(nativeRoomModel(p,ctx),null);
 p=structuredClone(f.cases[9]);p.capabilities[0].value=false;assert.equal(nativeRoomModel(p,ctx),null);
 p=structuredClone(f.cases[8]);p.capabilities[0].value=0;assert.equal(nativeRoomModel(p,ctx),null);
});
