import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browserTools} from '../src/lib/browserTools.ts';

test('every acts again and again until it is ended, and nobody can set the stopwatch', ({mock}) => {
  mock.timers.enable({apis: ['setInterval', 'Date'], now: 5e12});
  const times: number[] = [];
  const end = browserTools.every(1000, () => times.push(browserTools.now().clock - 5e12));
  for (const _ of [1, 2, 3]) mock.timers.tick(1000);
  end();
  mock.timers.tick(1000);
  assert.deepEqual(times, [1000, 2000, 3000]);
  assert.ok(browserTools.now().stopwatch < 5e12);
});

test('the line says each word by its name. At the first error it is closed, and then null comes', () => {
  const heard: (string | null)[] = [];
  const line = Object.assign(new EventTarget(), {close: () => heard.push('closed')});
  Object.assign(globalThis, {EventSource: function () { return line; }});
  const close = browserTools.listen('/line', (word) => heard.push(word));
  for (const word of ['here', 'changed', 'error']) line.dispatchEvent(new Event(word));
  close();
  assert.deepEqual(heard, ['here', 'changed', 'closed', null, 'closed']);
});
