// What a real browser has for watchHome.ts: the network, two clocks, chance, timers and the open line.
import {headOf} from './askHome.ts';
import type {Answer} from './home.ts';
import type {WatchTools} from './watchHome.ts';

const LINE_END = /\r\n|\n|\r/;
const WORD_END = /(?:\r\n|\n|\r(?!\n)){2}/; // an empty line
const bytesIn = (text: string) => new TextEncoder().encode(text).length;
const isTooLong = (word: string) => bytesIn(word) > 16384 || word.split(LINE_END).some((line) => bytesIn(line) > 4096);

export const browserTools: WatchTools = {
  fetcher: fetch,
  now: () => ({stopwatch: performance.now(), clock: Date.now()}),
  chance: (bytes) => crypto.getRandomValues(bytes),
  every(milliseconds, act) {
    const timer = setInterval(act, milliseconds);
    return () => clearInterval(timer);
  },
  listen(address, hears) {
    const stopper = new AbortController();
    readLine(address, stopper.signal, hears).catch(() => null).then((end) => {
      if (stopper.signal.aborted) return;
      stopper.abort();
      hears(end);
    });
    return () => stopper.abort();
  },
};

// The line has the form of server-sent events. An EventSource would read them too, but it does not tell why a line has
// ended, and so a no would look like a break. Gives back the end: null, or the answer that came in the place of a line.
async function readLine(address: string, signal: AbortSignal, hears: (word: string) => void): Promise<Answer | null> {
  // One task later. A page that comes out of the memory of the browser opens a line and closes it in the same moment, and
  // Chromium does not always end such a request when it has gone out already.
  await new Promise((goesOn) => setTimeout(goesOn));
  const headers = {accept: 'text/event-stream'};
  const response = await fetch(address, {credentials: 'same-origin', cache: 'no-store', redirect: 'manual', headers, signal});
  const head = headOf(response);
  if (head.status !== 200 || !/^text\/event-stream\s*(;|$)/i.test(head.type!)) return head;
  // Bytes that are no text end the line like everything else that breaks it, and nothing of their piece is a word.
  const reader = response.body!.pipeThrough(new TextDecoderStream('utf-8', {fatal: true})).getReader();
  let rest = ''; // of a word whose end is not there yet
  for (;;) {
    const {done, value} = await reader.read();
    if (done) return null;
    const words = (rest + value).split(WORD_END);
    if (words.some(isTooLong)) return null;
    rest = words.pop()!;
    for (const word of words) {
      const fields = word.split(LINE_END).map((line) => /^([^:]*):? ?(.*)$/s.exec(line)!);
      const name = fields.findLast(([, field]) => field === 'event')?.[2] || 'message';
      if (!signal.aborted && fields.some(([, field]) => field === 'data')) hears(name);
    }
  }
}
