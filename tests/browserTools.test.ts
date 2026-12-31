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
  assert.deepEqual([times, browserTools.now().stopwatch < 5e12], [[1000, 2000, 3000], true]);
});

const bytes = (text: string) => new TextEncoder().encode(text);
const HERE = bytes('event: here\ndata: {}\n\n');

// What is heard when a server answers like this, and when the request is ended. After so many somebody closes the line.
async function heardFrom(pieces: Iterable<Uint8Array>, most = 9, status = 200, type = 'Text/Event-Stream; charset=UTF-8') {
  const heard: any[] = [];
  globalThis.fetch = async (_address, {signal, ...how}: any) => {
    signal.addEventListener('abort', () => heard.push('closed'));
    assert.deepEqual(how, {credentials: 'same-origin', cache: 'no-store', redirect: 'manual', headers: {accept: 'text/event-stream'}});
    return new Response((ReadableStream as any).from(pieces), {status, headers: {'content-type': type}});
  };
  const close = browserTools.listen('/line', (word) => { if (heard.push(word) === most) close(); });
  if (most === 0) close();
  await new Promise((done) => setTimeout(done, 5));
  return heard;
}

test('the line says each word by its name. At the first error it is closed, and then null comes', async () => {
  const pieces = function* () { yield bytes('event: here\ndata: {}\n\nevent: changed\ndata: {}\n\n'); throw new Error('gone'); };
  assert.deepEqual(await heardFrom(pieces()), ['here', 'changed', 'closed', null]);
  assert.deepEqual(await heardFrom(pieces(), 1), ['here', 'closed']); // in the middle: no other word, and no end
  assert.deepEqual(await heardFrom(pieces(), 0), []); // at once: then it never goes out
});

test('the words are the same wherever the stream is cut, also in the middle of \\r\\n or of a sign', async () => {
  const text = bytes(': no word\r\nevent: here\r\ndata: {}\r\n\r\nevent: old\nevent:changed\ndata\n\nevent: no data\n\nevent:  ä\rdata: ✓🏠\r\r');
  const right = ['here', 'changed', ' ä', 'closed', null]; // the last name counts, and one space goes away
  for (let cut = 0; cut <= text.length; cut += 1) {
    assert.deepEqual(await heardFrom([text.slice(0, cut), text.slice(cut)]), right, `cut at ${cut}`);
  }
});

test('a line of 4096 bytes and a word of 16384 are read. With one byte more the open line ends as if it had broken', async () => {
  const word = (...sizes: number[]) => bytes(sizes.map((size) => 'data: ü'.padEnd(size - 1, 'x')).join('\n') + '\n\n');
  for (const [last, ...sizes] of [[4096], [4093, 4096, 4096, 4096]]) {
    assert.deepEqual(await heardFrom([word(...sizes, last), HERE]), ['message', 'here', 'closed', null]);
    assert.deepEqual(await heardFrom([word(...sizes, last + 1), HERE]), ['closed', null]);
  }
  let sent = 0; // and nobody waits for the end of a line that never comes
  const endless = function* () { for (; sent < 100; sent += 1) yield bytes('x'.repeat(1000)); };
  assert.deepEqual([await heardFrom(endless()), sent < 10], [['closed', null], true]);
});

test('a piece of a megabyte ends the line like one that broke', async () => {
  for (const piece of ['x'.repeat(2 ** 20), 'data: x\n'.repeat(2 ** 17)]) {
    assert.deepEqual(await heardFrom([HERE, bytes(piece), HERE]), ['here', 'closed', null]);
  }
});

test('bytes that are no text end the line like one that broke, also beside a right name, and never become a word of ours', async () => {
  const broken = (before: string, byte: number, after: string) => Uint8Array.from([...bytes(before), byte, ...bytes(after)]);
  for (const pieces of [
    [broken('event: chan', 0xff, 'ged\ndata: {}\n\n')],
    [broken('event: changed\ndata: {"rooms": ["', 0xff, '"]}\n\n')],
    [broken('event: changed\ndata: ', 0xc3, ''), bytes('\n\n')], // the first half of an ä, and the other half never comes
  ]) {
    assert.deepEqual(await heardFrom([HERE, ...pieces, HERE]), ['here', 'closed', null]);
  }
});

test('only status 200 with text/event-stream is a line. What came in its place is told as it is, because it may be a no', async () => {
  for (const [status, type] of [[401, ''], [403, 'text/event-stream'], [404, 'text/html'], [500, 'text/event-stream'],
    [200, 'Text/HTML ; charset=utf-8'], [200, 'application/json'], [200, 'text/event-streams'], [200, '']] as const) {
    assert.deepEqual(await heardFrom([HERE], 9, status, type), ['closed', {status, type}]);
  }
});
