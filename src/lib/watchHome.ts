// Keeps asking the home, and tells the page what to show. The page hands in the network, the timers and the line.
// The rules are in contracts/home-2.md.
//
// The values are always in one of four states:
//   asking   A question is on its way. Whoever wants to ask now is remembered, and all of them are one wish. After a
//            good answer it is quiet, or asking once more if there is a wish. After a lost one it is waiting.
//   quiet    The last answer was good. It is asking again after 30 seconds, or before that: when the line says
//            changed, when a new line says its first word, and when the line ends.
//   waiting  The last answer was lost. It is asking again after 1, 2, 4, 8, and then always 15 seconds. Nothing on the
//            line makes this shorter.
//   over     The home said no, or the page stopped it. What is still on its way is ended, nothing runs any more, and
//            nothing leads out of here.
// From the first three, askNow and wasAway lead to asking at once. The question that was open is given up then. It
// stays on its way, because a no for it still counts, but two are the most: when a third one goes out, the oldest ends.
//
// The line is open until it ends, and 30 seconds without a word are its end too. Then it waits for the same times
// until it is opened again. The second word on it sets them back.
// The names are asked for at the start and after a pause, after the same times when they were lost, and once a minute
// as long as a thing has none.
import {askNames, askValues, type Tools} from './askHome.ts';
import {called, HomeClient, type Answer, type Names, type Shown} from './home.ts';

const LINE = '/api/home/v2/changes';
const SECOND = 1000;
const HALF_MINUTE = 30 * SECOND;
const MINUTE = 60 * SECOND;
// After so many that were lost in a row: 1, 2, 4, 8, and then always 15 seconds.
const waitAfter = (lost: number) => Math.min(2 ** (lost - 1), 15) * SECOND;

// The tools of askHome.ts without wait. Nobody could end it before its time, so it is made out of every.
export type WatchTools = Omit<Tools, 'wait'> & {
  // Acts again and again. Gives back what ends it.
  every: (milliseconds: number, act: () => void) => () => void;
  // Opens the line. hears gets the name of each word on it, and null when the line has ended or broken. Gives back
  // what closes it. When an answer came in the place of a line, hears gets that one, because it may be a no.
  listen: (address: string, hears: (word: string | null | Answer) => void) => () => void;
};
export type Told = {shown: Shown; names: Names | null};

// One for each session, and for one room or for the whole home, which is null. tell is called at once, after every
// answer, and every second.
export function watchHome(site: string, room: string | null, tools: WatchTools, tell: (told: Told) => void) {
  const client = new HomeClient(site, room);
  const {fetcher} = tools; // by itself, because a browser refuses it as a part of something else
  // The timers that run, and what ends them. A question for the values has its number here, and all the others a name.
  const timers = new Map<string | number, () => void>();
  let isOver = false;

  let question = 0; // the number of the last question for the values. Only its answer leads on
  let hasWish = false;
  let lostAnswers = 0; // in a row
  let pressed = -Infinity; // when a press has asked the last time. All times here are on the stopwatch

  let line: {close: () => void} | null = null;
  let isNewLine = false; // until its first word
  let lostLines = 0; // in a row

  let names: Names | null = null;
  let namesAsked = 0; // the last time
  let wantsNames = false; // once more, after the question that is open
  let lostNames = 0; // in a row

  async function ask() {
    if (isOver) return;
    endTimer('ask');
    hasWish = false;
    client.givesUp();
    const [oldest, second] = [...timers.keys()].filter((name) => typeof name === 'number');
    if (second) endTimer(oldest);
    question += 1;
    const mine = question;
    await askValues(client, asking(mine));
    endTimer(mine);
    if (client.isOver) hearsNo();
    if (isOver || mine !== question) return;
    const isGood = client.shows(tools.now()).state === 'good';
    lostAnswers = isGood ? 0 : lostAnswers + 1;
    if (isGood && hasWish) ask();
    else startTimer('ask', isGood ? HALF_MINUTE : waitAfter(lostAnswers), ask);
    say();
  }

  // While it is waiting, the next question comes by itself.
  function wish() {
    if (client.isAsking) hasWish = true;
    else if (lostAnswers === 0) ask();
  }

  // For a person who presses. One press in a second counts, and the others are nothing.
  function askNow() {
    const now = tools.now().stopwatch;
    if (now - pressed < SECOND) return;
    pressed = now;
    ask();
  }

  // For the end of a pause. The start is one too, and nothing was known before it.
  function wasAway() {
    if (isOver) return;
    client.wasAway();
    ask();
    askForNames();
    openLine();
    say();
  }

  function openLine() {
    closeLine();
    const mine = {close: () => {}};
    line = mine;
    isNewLine = true;
    startTimer('line', HALF_MINUTE, lineEnds);
    mine.close = tools.listen(LINE, (word) => { if (line === mine) hears(word); });
    if (line !== mine) mine.close(); // it has ended already, while it was opened
  }

  function closeLine() {
    const open = line;
    line = null; // first, because a line may say its end also when somebody closes it
    open?.close();
  }

  // The line says only when to ask. Whatever else comes with a word is not looked at.
  function hears(word: string | null | Answer) {
    if (typeof word !== 'string') {
      if (word) client.hearsNames('', word); // a no ends the client here as well, and no names can be in there
      return client.isOver ? hearsNo() : lineEnds();
    }
    startTimer('line', HALF_MINUTE, lineEnds);
    if (word !== 'changed' && word !== 'here') return; // the line is alive, and that is all
    if (!isNewLine) lostLines = 0; // a line that always ends after its first word is not well
    if (word === 'changed' || isNewLine) wish();
    isNewLine = false;
  }

  function lineEnds() {
    closeLine();
    lostLines += 1;
    startTimer('line', waitAfter(lostLines), openLine);
    wish();
  }

  async function askForNames() {
    wantsNames = timers.has('asking names');
    if (wantsNames) return;
    endTimer('names');
    namesAsked = tools.now().stopwatch;
    const found = await askNames(client, asking('asking names'));
    endTimer('asking names');
    if (client.isOver) hearsNo();
    if (isOver) return;
    names = found ?? names;
    lostNames = found ? 0 : lostNames + 1;
    if (!found) startTimer('names', waitAfter(lostNames), askForNames);
    else if (wantsNames) askForNames();
    say();
  }

  // The tools for one question. Its ten seconds are a timer like the others, and whoever ends it ends the request too.
  function asking(name: string | number): Tools {
    const stopper = new AbortController();
    const wait = (milliseconds: number) => new Promise((done) => {
      const end = tools.every(milliseconds, () => endTimer(name));
      timers.set(name, () => { end(); stopper.abort(); done(null); });
    });
    return {...tools, wait, fetcher: (address, init) => fetcher(address, {...init, signal: stopper.signal})};
  }

  // Always the last step of what happens, because the page may stop everything from in there.
  function say() {
    const now = tools.now();
    const shown = client.shows(now);
    const isNameless = shown.things.some((thing) => called(names, thing).name === null);
    if (isNameless && now.stopwatch - namesAsked >= MINUTE) askForNames();
    try {
      tell({shown, names});
    } catch {} // this is a problem of the page, and it is told again in a second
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

  function endTimer(name: string | number) {
    timers.get(name)?.();
    timers.delete(name);
  }

  startTimer('say', SECOND, say); // things get old by themselves
  wasAway();
  return {askNow, wasAway, stop};
}
