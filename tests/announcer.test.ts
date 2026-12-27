import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { announcerCspPreprocessor } from '../scripts/announcer-csp.js';
// CI's existing npm ci installs exact lock-integrity checked upstream dependency.
// For isolated tests only, use a separate exact public-source evidence root.
const root=resolve(process.env.CAVE_ANNOUNCER_TEST_ROOT??'.','node_modules/@sveltejs/kit/src/runtime/components/root.svelte');
const original=readFileSync(root,'utf8');
test('exact pinned accessibility template becomes scoped stylesheet without inline style',()=>{
 const result=announcerCspPreprocessor.markup({content:original,filename:root});
 assert.ok(result);
 assert.match(result.code,/id="svelte-announcer"\s+aria-live="assertive"\s+aria-atomic="true"/);
 assert.doesNotMatch(result.code,/style="position: absolute/);
 assert.match(result.code,/#svelte-announcer \{ position: absolute; left: 0; top: 0; clip: rect\(0 0 0 0\); clip-path: inset\(50%\); overflow: hidden; white-space: nowrap; width: 1px; height: 1px; \}/);
 const before=original.replace(/style="position: absolute[^"]+"/,'');
 assert.ok(result.code.startsWith(before)); // preserves all other code including navigation conditional and title.
});
test('upstream change requires explicit review rather than silently rewriting',()=>{
 assert.throws(()=>announcerCspPreprocessor.markup({content:original+'\n',filename:root}),/Review changed/);
});
test('unrelated Svelte component never rewritten',()=>{
 assert.equal(announcerCspPreprocessor.markup({content:original,filename:'/project/src/routes/root.svelte'}),undefined);
});
