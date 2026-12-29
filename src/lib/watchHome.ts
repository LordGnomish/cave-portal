// Keeps asking the home, and tells the page what to show. The page hands in the network, the timers and the line.
// The rules are in contracts/home-2.md.
//
// The values are always in one of four states:
//   asking   A question is on its way. Whoever wants to ask now is remembered, and all of them are one wish. After a
//            good answer it is quiet, or asking once more if there is a wish. After a lost one it is waiting.
//   quiet    The last answer was good. It is asking again when the line says changed, when the line ends, and when
//            no word has come for 30 seconds.
//   waiting  The last answer was lost. It is asking again after 1, 2, 4, 8, and then always 15 seconds. Nothing on the
//            line makes this shorter.
//   over     The home said no, or the page stopped it. Nothing runs any more, and nothing leads out of here.
// From the first three, askNow and wasAway lead to asking at once.
//
// The line is open, or it waits for the same times until it is opened again. A word on it sets them back.
// The names are asked for at the start, after a pause, and once a minute as long as a thing has none.
import {askNames, askValues, type Tools} from './askHome.ts';
import {called, HomeClient, type Names, type Shown} from './home.ts';

const LINE = '/api/home/v2/changes';
const SECOND = 1000;
const SILENCE = 30 * SECOND;
const MINUTE = 60 * SECOND;
// After so many that were lost in a row: 1, 2, 4, 8, and then always 15 seconds.
const waitAfter = (lost: number) => Math.min(2 ** (lost - 1), 15) * SECOND;

export type WatchTools = Tools & {
  // Acts again and again. Gives back what ends it.
  every: (milliseconds: number, act: () => void) => () => void;
  // Opens the line. hears gets the name of each word on it, and null (or the word end) when the line has ended or
  // broken. Gives back what closes it.
  listen: (address: string, hears: (word: string | null) => void) => () => void;
};
export type Told = {shown: Shown; names: Names | null};

// One for each session, and for one room or for the whole home, which is null. tell is called at once, after every
// answer, and every second.
export function watchHome(site: string, room: string | null, tools: WatchTools, tell: (told: Told) => void) {
  const client = new HomeClient(site, room);
  const timers = new Map<string, () => void>(); // the ones that run, and what ends them
  let isOver = false;

  let question = 0; // the number of the last question for the values. Only its answer leads on
  let hasWish = false;
  let lostAnswers = 0; // in a row
  let pressed = -Infinity; // when a press has asked the last time. All times here are on the stopwatch

  let line: {close: () => void} | null = null;
  let lostLines = 0; // in a row

  let names: Names | null = null;
  let namesAsked = 0; // the last time
  let isAskingNames = false;
  let wantsNames = false; // even if every thing has a name

  async function ask() {
    if (isOver) return;
    endTimer('ask');
    hasWish = false;
    client.givesUp();
    question += 1;
    const mine = question;
    await askValues(client, tools);
    if (client.isOver) hearsNo();
    if (isOver || mine !== question) return;
    const isGood = client.shows(tools.now()).state === 'good';
    lostAnswers = isGood ? 0 : lostAnswers + 1;
    if (!isGood) startTimer('ask', waitAfter(lostAnswers), ask);
    else if (hasWish) ask();
    say();
  }

  // While it is waiting, the next question comes by itself.
  function wish() {
    if (client.isAsking) hasWish = true;
    else if (!timers.has('ask')) ask();
  }

  // For a person who presses. One press in a second counts, and the others are nothing.
  function askNow() {
    const now = tools.now().stopwatch;
    if (now - pressed < SECOND) return;
    pressed = now;
    ask();
  }

  // For the end of a pause. The start is one too, and nothing was known before it. The line is opened before the
  // question goes out, so that no change falls between the two.
  function wasAway() {
    if (isOver) return;
    client.wasAway();
    wantsNames = true;
    openLine();
    startTimer('silence', SILENCE, wish);
    ask();
    say();
  }

  function openLine() {
    closeLine();
    const mine = {close: () => {}};
    line = mine;
    mine.close = tools.listen(LINE, (word) => { if (line === mine) hears(word); });
  }

  function closeLine() {
    endTimer('line');
    const open = line;
    line = null; // first, because a line may say its end also when somebody closes it
    open?.close();
  }

  // The line says only when to ask. Whatever else comes with a word is not looked at.
  function hears(word: string | null) {
    const name = word ?? 'end';
    if (!['changed', 'here', 'end'].includes(name)) return;
    startTimer('silence', SILENCE, wish);
    if (name === 'end') {
      closeLine();
      lostLines += 1;
      startTimer('line', waitAfter(lostLines), openLine);
    } else {
      lostLines = 0;
    }
    if (name !== 'here') wish();
  }

  async function askForNames() {
    if (isAskingNames) return; // they stay wanted, and say() comes back to it
    isAskingNames = true;
    wantsNames = false;
    namesAsked = tools.now().stopwatch;
    const found = await askNames(client, tools);
    isAskingNames = false;
    if (client.isOver) hearsNo();
    if (isOver) return;
    names = found ?? names;
    say();
  }

  // Always the last step of what happens, because the page may stop everything from in there.
  function say() {
    const now = tools.now();
    const shown = client.shows(now);
    const isNameless = shown.things.some((thing) => called(names, thing).name === null);
    if (wantsNames || (isNameless && now.stopwatch - namesAsked >= MINUTE)) askForNames();
    try {
      tell({shown, names});
    } catch {
      // This is a problem of the page. It is told again in a second.
    }
  }

  function hearsNo() {
    if (isOver) return;
    stop();
    say();
  }

  // For a page that goes away.
  function stop() {
    isOver = true;
    names = null;
    closeLine();
    for (const name of timers.keys()) endTimer(name);
  }

  // A timer takes the place of the one with the same name.
  function startTimer(name: string, milliseconds: number, act: () => void) {
    endTimer(name);
    timers.set(name, tools.every(milliseconds, act));
  }

  function endTimer(name: string) {
    timers.get(name)?.();
    timers.delete(name);
  }

  startTimer('say', SECOND, say); // things get old by themselves
  wasAway();
  return {askNow, wasAway, stop};
}
