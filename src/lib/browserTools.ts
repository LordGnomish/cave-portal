// What a real browser has for watchHome.ts: the network, two clocks, chance, timers and the open line.
import type {WatchTools} from './watchHome.ts';

export const browserTools: WatchTools = {
  fetcher: fetch,
  now: () => ({stopwatch: performance.now(), clock: Date.now()}),
  chance: (bytes) => crypto.getRandomValues(bytes),
  every(milliseconds, act) {
    const timer = setInterval(act, milliseconds);
    return () => clearInterval(timer);
  },
  // By itself, an EventSource opens a broken line again. watchHome.ts has its own times for that, so one error is the end.
  listen(address, hears) {
    const line = new EventSource(address);
    for (const word of ['changed', 'here']) line.addEventListener(word, () => hears(word));
    line.addEventListener('error', () => { line.close(); hears(null); });
    return () => line.close();
  },
};
