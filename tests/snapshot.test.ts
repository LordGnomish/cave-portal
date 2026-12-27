import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkSnapshot,type Context} from '../src/lib/snapshot.ts';
const f=JSON.parse(readFileSync(new URL('../contracts/client-fixtures-v1.json',import.meta.url),'utf8'));
const context=(i:number):Context=>({scope:f.scope,nowMs:Date.parse(f.evaluation_now),offline:f.cases[i].offline,prior:f.cases[i].trusted_prior_fixture});
const copy=(i=0)=>structuredClone(f.cases[i].snapshot);
test('all six shared fixtures',()=>{for(let i=0;i<f.cases.length;i++)assert.deepEqual(checkSnapshot(copy(i),context(i)),[])});
test('cache falsely fresh, expired boundary, future capture',()=>{
 let p=copy();p.source='cache';assert.notEqual(checkSnapshot(p,context(0)).length,0);
 p=copy();p.observed_at='2026-01-01T00:00:00Z';p.captured_at='2026-01-01T00:00:02Z';assert.ok(checkSnapshot(p,context(0)).includes('expired_fresh'));
 p=copy();p.captured_at='2026-01-01T00:11:00Z';assert.ok(checkSnapshot(p,context(0)).includes('time'));
});
test('fake stale value or identity and wrong scope rejected',()=>{
 let p=copy(1);p.capabilities[0].value=999;assert.ok(checkSnapshot(p,context(1)).includes('stale_without_previous_observation'));
 p=copy(1);p.snapshot_id='different';assert.ok(checkSnapshot(p,context(1)).includes('stale_without_previous_observation'));
 p=copy();p.room_id='other';assert.ok(checkSnapshot(p,context(0)).includes('scope'));
});
test('strict number/unit, missing, duplicate',()=>{
 for(const v of [true,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){let p=copy();p.capabilities[0].value=v;assert.ok(checkSnapshot(p,context(0)).includes('value_type_or_finite'))}
 let p=copy(3);p.capabilities[0].value=0.5;assert.ok(checkSnapshot(p,context(3)).includes('value_type_or_finite'));
 p=copy(3);p.capabilities[0].value=0.0;assert.deepEqual(checkSnapshot(p,context(3)),[]);
 p=copy();p.capabilities[0].unit='C';assert.ok(checkSnapshot(p,context(0)).includes('canonical_type_unit'));
 p=copy(2);p.capabilities[0].value=0;assert.ok(checkSnapshot(p,context(2)).includes('capability_keys'));
 p=copy();p.capabilities.push(p.capabilities[0]);assert.ok(checkSnapshot(p,context(0)).includes('capability_id'));
});
test('invalid TTL and denied write flags',()=>{let p=copy();p.ttl_seconds=1e30;assert.ok(checkSnapshot(p,context(0)).includes('ttl'));p=copy();p.read_only=false;assert.ok(checkSnapshot(p,context(0)).includes('write_policy'))});
