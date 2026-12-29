import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strictJson} from '../src/lib/strictJson.ts';

// Most of rule 3 is among the examples of the contract. Here is the rest, with the reason why it is refused.
const rows: [string, string | null][] = [
  ['{"a":{"x":1},"b":{"x":"x"},"c":"a"}', null],
  ['{"a":"\\",\\"a\\":1","b":"x:"}', null],
  ['["\\\\","[{","1e999",-0,1e-999]', null],
  ['{"x":1,"y":{"z":[1]},"x":2}', 'a name twice in one object'],
  ['{"x" : 1, "\\u0078"\n\t: 2}', 'a name twice in one object'],
  ['{"\\ude00":1}', 'half of a character'],
  ['{"a":"secret-fiction"', 'not one JSON value in right UTF-8'], // and the reason does not quote it
  ['\ufeff{}', 'not one JSON value in right UTF-8'],
];
test('the strict reader gives the value, or it says why not', () => {
  for (const [text, reason] of rows) {
    const right = reason === null ? {ok: true, value: JSON.parse(text)} : {ok: false, reason};
    assert.deepEqual(strictJson(new TextEncoder().encode(text)), right, text);
  }
  assert.equal(strictJson(new Uint8Array([0x22, 0xff, 0x22])).ok, false); // no UTF-8
});
