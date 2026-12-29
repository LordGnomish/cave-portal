import {test} from 'node:test';
import assert from 'node:assert/strict';
import {strictJson} from '../src/lib/strictJson.ts';

const read = (text: string) => strictJson(new TextEncoder().encode(text));

// Each text gives what JSON.parse gives, or it is refused for this reason.
function areTaken(...texts: string[]): void {
  for (const text of texts) assert.deepEqual(read(text), {ok: true, value: JSON.parse(text)}, text.slice(0, 80));
}
function areRefused(reason: string, ...texts: string[]): void {
  for (const text of texts) assert.deepEqual(read(text), {ok: false, reason}, text.slice(0, 80));
}

test('a name may stand in two objects, but not twice in one, however it is written', () => {
  areTaken('{"a":{"x":1},"b":{"x":1}}', '[{"x":1},{"x":1}]', '{"x":{"x":["x","x"]}}');
  areTaken('{"a":"\\",\\"a\\":1","b":"x:"}', '["\\\\","[{",1]');
  areRefused('a name twice in one object', '{"x":1,"y":{"z":[1]},"x":2}', '[[{"a":{"x":1,"x":1}}]]');
  areRefused('a name twice in one object', '{"x" : 1, "\\u0078"\n\t: 2}', '{"\\"":1,"\\u0022":2}');
});

test('whole numbers that JavaScript would round, and numbers that are not finite', () => {
  areTaken('[9007199254740991,-9007199254740991,-0,"1e999"]', '[9007199254740993.0,1e16,1.7e308,-1.5E+3,1e-999]');
  areRefused('a whole number that is too large', '9007199254740992', '[-9007199254740992]', '9'.repeat(5000));
  areRefused('a number that is not finite', '1e999', '[1,-1E+999]', '{"a":{"b":1.0e999}}');
});

test('one JSON value in right UTF-8, also after the escapes were read, and at most 262144 bytes', () => {
  areTaken('"\\ud83d\\ude00"', '"ü"', '1'.padEnd(262144));
  areRefused('too many bytes', '1'.padEnd(262145));
  areRefused('half of a character', '"\\ud83d"', '{"\\ude00":1}', '["\\ude00\\ud83d"]');
  // The last one begins with a byte order mark. The first one shows that no reason quotes the answer.
  const reason = 'not one JSON value in right UTF-8';
  areRefused(reason, '{"a":"secret-fiction"', '', '{}{}', '[1,]', '[NaN]', '[01]', '\ufeff{}');
  assert.deepEqual(strictJson(new Uint8Array([0x22, 0xff, 0x22])), {ok: false, reason});
  assert.deepEqual(strictJson(new Uint8Array([0x22, 0xc3])), {ok: false, reason});
});
