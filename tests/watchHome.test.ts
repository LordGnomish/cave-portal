import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as file from '../src/lib/watchHome.ts';
import type {Told, WatchTools} from '../src/lib/watchHome.ts';

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const {texts} = JSON.parse(read('contracts/home-2.json'));
const LAMP = texts['values: a lamp'];
const THREE_LAMPS = texts.one; // the names know only the first one
const NAMES = texts['names: a room and a lamp'];
const NOBODY = null;
const NOTHING_LEFT = {timers: 0, lines: 0};

type Kind = 'values' | 'names';
type Answer = string | number | null; // a text, a status without a text, or nobody is there

// A home with its line, and a page. Every question gets at once what stands in answers, or it stays open. The time
// goes on only when the test calls pass. The times at which something went out are in seconds since the start.
async function testHome(answers: {[kind in Kind]?: Answer} = {}, tell = () => {}) {
  const time = {stopwatch: 0, clock: 0};
  const timers = new Set<{at: number; milliseconds: number; act: () => void; isWait: boolean}>();
  const questions: {kind: Kind; at: number; comes: (answer: Answer) => void}[] = [];
  const lines: {address: string; at: number; isOpen: boolean; hears: (...word: any[]) => void}[] = [];
  const order: string[] = [];
  const told: Told[] = [];
  const settle = () => new Promise(setImmediate); // whatever has come is read then
  const start = (milliseconds: number, act: () => void, isWait: boolean) => {
    const timer = {at: time.stopwatch + milliseconds, milliseconds, act, isWait};
    timers.add(timer);
    return () => { timers.delete(timer); };
  };
  const tools: WatchTools = {
    now: () => time,
    chance: (bytes) => crypto.getRandomValues(bytes),
    wait: (milliseconds) => new Promise((isOver) => {
      const end = start(milliseconds, () => { end(); isOver(null); }, true);
    }),
    every: (milliseconds, act) => start(milliseconds, act, false),
    fetcher: (address) => new Promise((arrives, fails) => {
      const [, kind, word] = /v2\/(values|names)\?ask=(\w+)/.exec(address) as unknown as [string, Kind, string];
      const comes = (answer: Answer) => {
        if (answer === NOBODY) fails(new TypeError('nobody is there'));
        else if (typeof answer === 'number') arrives(new Response(null, {status: answer}));
        else arrives(Response.json(JSON.parse(answer.replace('@ASK@', word))));
      };
      order.push(kind);
      questions.push({kind, at: time.stopwatch / 1000, comes});
      if (answers[kind] !== undefined && questions.length < 100) comes(answers[kind]); // so no mistake asks for ever
    }),
    listen: (address, hears) => {
      const line = {address, at: time.stopwatch / 1000, isOpen: true, hears};
      order.push('line');
      lines.push(line);
      return () => { line.isOpen = false; hears(null); }; // it says its end also when it is closed
    },
  };
  const watch = file.watchHome('site-1', 'room-1', tools, (one) => { told.push(one); tell(); });
  const of = (kind: Kind) => questions.filter((question) => question.kind === kind);
  const home = {
    answers, time, lines, order, told, watch, settle,
    asked: (kind: Kind) => of(kind).map(({at}) => at),
    last: () => told.at(-1)!,
    // Whatever is due happens in its order and at its time.
    async pass(milliseconds: number) {
      const end = time.stopwatch + milliseconds;
      for (;;) {
        await settle();
        const [next] = [...timers].sort((one, other) => one.at - other.at);
        const now = Math.min(next?.at ?? end, end);
        time.clock += now - time.stopwatch;
        time.stopwatch = now;
        if (!next || next.at > end) return;
        next.at += next.milliseconds;
        next.act();
      }
    },
    // To the last question of this kind, or to an earlier one.
    async answer(kind: Kind, answer: Answer, which = -1) {
      of(kind).at(which)!.comes(answer);
      await settle();
    },
    async hears(...word: any[]) {
      lines.at(-1)!.hears(...word);
      await settle();
    },
    // Without the ten seconds of a question that is open: askHome.ts lets them run to their end.
    left: () => ({
      timers: [...timers].filter(({isWait}) => !isWait).length,
      lines: lines.filter(({isOpen}) => isOpen).length,
    }),
    // Whatever somebody does now, nothing goes out, nobody is told, and nothing runs.
    async staysOver() {
      const before = [order.length, told.length];
      for (const act of [watch.askNow, watch.wasAway, watch.stop, () => lines.forEach(({hears}) => hears('changed'))]) {
        assert.deepEqual(home.left(), NOTHING_LEFT);
        act();
        await home.pass(20000);
      }
      assert.deepEqual([order.length, told.length], before);
    },
  };
  await settle();
  return home;
}

const goodHome = () => testHome({values: LAMP, names: NAMES});

test('it asks at once for the values and for the names, opens the line, and says that nothing is known yet', async () => {
  const home = await testHome();
  assert.deepEqual([home.order, home.lines[0].address], [['line', 'values', 'names'], '/api/home/v2/changes']);
  assert.deepEqual(home.told, [{shown: {state: 'nothing', things: []}, names: null}]);
});

test('a hundred words changed within one second: one question is on its way, and after it exactly one more', async () => {
  const home = await goodHome();
  home.answers.values = undefined;
  for (let word = 0; word < 100; word += 1) {
    await home.pass(10);
    await home.hears('changed');
  }
  assert.deepEqual(home.asked('values'), [0, 0.01]);
  for (const _ of [1, 2]) await home.answer('values', LAMP);
  await home.pass(20000);
  assert.deepEqual([home.asked('values'), home.asked('names')], [[0, 0.01, 1], [0]]);
});

test('the answer never comes: after ten seconds it is lost, and the next question goes out after one second '
  + 'and not at once', async () => {
  const home = await goodHome();
  home.answers.values = undefined;
  for (const word of ['changed', 'changed']) await home.hears(word); // a wish does not make it faster
  await home.pass(9999);
  assert.equal(home.last().shown.state, 'good');
  await home.pass(1);
  assert.equal(home.last().shown.state, 'lost');
  await home.pass(999);
  assert.deepEqual(home.asked('values'), [0, 0]);
  await home.pass(9999);
  assert.deepEqual(home.asked('values'), [0, 0, 11]); // and nothing else while this one is open
});

test('ten lost answers one after the other: the times between them are 1, 2, 4, 8, 15, 15 seconds', async () => {
  const home = await testHome({values: NOBODY});
  await home.pass(89500);
  for (const word of ['changed', 'here', null]) await home.hears(word); // nothing on the line makes it faster
  await home.pass(500);
  for (const act of [home.watch.askNow, home.watch.wasAway]) { // only a good answer sets it back
    await home.pass(1000);
    act();
    await home.pass(15000);
  }
  assert.deepEqual(home.asked('values'), [0, 1, 3, 7, 15, 30, 45, 60, 75, 90, 91, 106, 107, 122]);
  home.answers.values = LAMP;
  await home.pass(15000);
  home.answers.values = NOBODY;
  await home.hears('changed');
  await home.pass(3000);
  assert.deepEqual(home.asked('values').slice(14), [137, 137, 138, 140]);
});

test('a person presses twenty times in one second: at most two questions', async () => {
  for (const values of [LAMP, NOBODY, undefined]) {
    const home = await goodHome();
    home.answers.values = values;
    await home.pass(5000);
    for (let press = 0; press < 20; press += 1) {
      home.watch.askNow();
      await home.pass(50);
    }
    assert.deepEqual(home.asked('values').filter((at) => at < 6), [0, 5]);
    home.time.clock -= 3600000; // somebody sets the clock, and that changes nothing
    home.watch.askNow();
    assert.deepEqual([home.asked('values').at(-1), home.asked('names')], [6, [0]]);
  }
});

test('a person does not wait, neither for an open question nor after a lost one', async () => {
  const home = await testHome({names: NAMES});
  await home.pass(5000);
  home.watch.askNow();
  await home.pass(9500); // the first question is lost at 10, and that says nothing about the second one
  assert.deepEqual(home.asked('values'), [0, 5]);
  await home.pass(1000); // the second one is lost at 15
  home.watch.askNow();
  await home.answer('values', LAMP);
  await home.pass(10000);
  assert.deepEqual([home.asked('values'), home.last().shown.state], [[0, 5, 15.5], 'good']);
});

test('the line is silent for 30 seconds: it asks, and nothing that is shown was made up in between', async () => {
  const home = await goodHome();
  home.answers.values = undefined;
  await home.pass(29999);
  assert.deepEqual(home.asked('values'), [0]);
  const {holds, ...lamp} = JSON.parse(LAMP).things[0];
  const ages = [3, 3, ...Array.from({length: 29}, (_, second) => 4 + second)]; // both answers, and then every second
  assert.deepEqual(home.told.flatMap(({shown}) => shown.things), ages.map((age) => ({...lamp, age, stands: 'new'})));
  await home.pass(1);
  assert.deepEqual(home.asked('values'), [0, 30]);
});

test('the line says changed with a value in it: the value is never shown', async () => {
  const home = await goodHome();
  await home.hears('changed', {rooms: ['room-1'], things: [{id: 'lamp-1', values: {on: false, brightness: 77}}]});
  await home.pass(5000);
  assert.deepEqual(home.asked('values'), [0, 0]);
  for (const {values} of home.told.flatMap(({shown}) => shown.things)) {
    assert.deepEqual(values, {on: true, brightness: 42.5});
  }
});

test('here keeps it quiet, a word that nobody knows is nothing, and what nobody asks for gets old', async () => {
  const home = await goodHome();
  for (let word = 0; word < 20; word += 1) {
    await home.pass(15000);
    await home.hears('here');
  }
  const {state, things: [{stands, age}]} = home.last().shown;
  assert.deepEqual([home.asked('values'), state, stands, age], [[0], 'good', 'old', 303]);
  await home.pass(20000);
  for (const word of ['surprise', 'constructor', 'Changed', '']) await home.hears(word);
  assert.deepEqual([home.asked('values'), home.lines.length], [[0], 1]);
  await home.pass(10000);
  assert.deepEqual(home.asked('values'), [0, 330]);
});

test('the line ends or breaks: it asks once, and opens it again after 1, 2, 4, 8, 15, 15 seconds', async () => {
  for (const end of [null, 'end']) {
    const home = await goodHome();
    for (const wait of [1, 2, 4, 8, 15, 15]) {
      const old = home.lines.at(-1)!;
      await home.hears(end);
      assert.equal(home.left().lines, 0);
      for (const word of [end, 'changed']) old.hears(word); // nobody listens to it any more
      await home.pass(wait * 1000);
      old.hears('changed');
    }
    assert.deepEqual(home.lines.map(({at}) => at), [0, 1, 3, 7, 15, 30, 45]);
    assert.deepEqual(home.asked('values'), [0, 0, 1, 3, 7, 15, 30]);
    await home.hears('here'); // a word sets it back
    await home.hears(end);
    await home.pass(1000);
    assert.deepEqual([home.lines.at(-1)!.at, home.left().lines], [46, 1]);
    await home.hears(end);
    home.watch.wasAway(); // a pause while the line waits: there is only the new one
    await home.pass(5000);
    assert.deepEqual([home.lines.length, home.lines.at(-1)!.at], [9, 46]);
  }
});

test('as long as no line says anything, it asks every 30 seconds', async () => {
  const home = await goodHome();
  await home.pass(10000);
  await home.hears(null);
  await home.pass(90000);
  assert.deepEqual(home.asked('values'), [0, 10, 40, 70, 100]);
});

test('the page was hidden for an hour: at the moment of coming back everything is old, before the first answer '
  + 'is there', async () => {
  const home = await testHome({values: LAMP.replace('"holds":60', '"holds":86400'), names: NAMES});
  await home.pass(20000);
  Object.assign(home.answers, {values: undefined, names: undefined});
  home.time.clock += 3600000; // the stopwatch stood still, and so did every timer
  home.watch.wasAway();
  const {shown: {state, things: [{stands, age}]}, names} = home.last();
  assert.deepEqual([state, stands, age, names?.rooms[0].name], ['lost', 'old', 3623, 'Kitchen']);
  assert.deepEqual([home.asked('values'), home.asked('names')], [[0, 20], [0, 20]]);
  assert.deepEqual(home.lines.map(({at, isOpen}) => [at, isOpen]), [[0, false], [20, true]]);
  await home.answer('values', LAMP);
  await home.pass(29000);
  assert.deepEqual([home.last().shown.state, home.asked('values')], ['good', [0, 20]]); // the 30 seconds begin anew
});

test('a 401 for the names while a question for the values is open: the end, no timer, no line, no names', async () => {
  const home = await goodHome();
  Object.assign(home.answers, {values: undefined, names: undefined});
  home.watch.wasAway();
  const before = home.told.length;
  await home.answer('names', 401);
  assert.deepEqual(home.told.slice(before), [{shown: {state: 'signed_out', things: []}, names: null}]);
  await home.answer('values', LAMP);
  await home.staysOver();
});

test('a no for a question that was given up ends everything too, also while it waits for the next one', async () => {
  const home = await testHome({names: NAMES});
  home.answers.values = NOBODY;
  home.watch.askNow();
  await home.hears(null);
  assert.deepEqual(home.left(), {timers: 4, lines: 0});
  const before = home.told.length;
  await home.answer('values', 403, 0);
  assert.deepEqual(home.told.slice(before), [{shown: {state: 'not_allowed', things: []}, names: null}]);
  await home.staysOver();
});

test('stop() in the middle of a question: the late answer changes nothing, and tell is not called any more', async () => {
  for (const [values, names] of [[LAMP, NAMES], [NOBODY, NOBODY], [401, 401]]) {
    const home = await testHome();
    home.watch.stop();
    await home.answer('values', values);
    await home.answer('names', names);
    assert.equal(home.told.length, 1);
    await home.staysOver();
  }
});

test('the page stops it from inside of tell: nothing goes out after that, and nothing runs', async () => {
  for (const values of [THREE_LAMPS, NOBODY]) {
    let stop = () => {};
    let sent = 0;
    const home = await testHome({values: THREE_LAMPS, names: NAMES}, () => stop());
    await home.pass(59500);
    stop = () => { home.watch.stop(); sent = home.order.length; };
    home.answers.values = values;
    if (values === NOBODY) home.watch.askNow(); // it is stopped after the lost answer
    await home.pass(500); // or in the second in which the names are asked for again
    assert.equal(home.order.length, sent);
    await home.staysOver();
  }
});

test('a thing without a name that stays without one: one question for the names in a minute, '
  + 'and not one a second', async () => {
  const home = await testHome({values: THREE_LAMPS, names: NAMES});
  await home.pass(180000);
  assert.deepEqual(home.asked('names'), [0, 60, 120, 180]);
  home.time.clock -= 3600000; // somebody sets the clock, and that changes nothing
  await home.pass(60000);
  assert.equal(home.asked('names').at(-1), 240);
  home.answers.values = LAMP; // now every thing has a name
  await home.pass(180000);
  assert.equal(home.asked('names').length, 5);
  home.answers.values = THREE_LAMPS;
  await home.hears('changed');
  assert.equal(home.asked('names').at(-1), 420); // the last question was long ago
});

test('names that are known stay when a question for new ones fails, and new ones take their place', async () => {
  const home = await goodHome();
  for (const [names, name] of [[NOBODY, 'Kitchen'], [NAMES.replace('Kitchen', 'Bath'), 'Bath']]) {
    home.answers.names = names;
    home.watch.wasAway();
    await home.settle();
    assert.equal(home.last().names?.rooms[0].name, name);
  }
});

test('a pause while a question for the names is open: they are asked for once more after it', async () => {
  const home = await testHome({values: LAMP});
  await home.pass(3000);
  home.watch.wasAway();
  await home.pass(6000);
  assert.deepEqual(home.asked('names'), [0]);
  for (const _ of [1, 2]) await home.answer('names', NAMES);
  await home.pass(10000);
  assert.deepEqual(home.asked('names'), [0, 9]);
});

test('tell throws: the next second everything goes on', async () => {
  const home = await testHome({values: LAMP, names: NAMES}, () => { throw new Error('the page has a problem'); });
  const before = home.told.length;
  await home.pass(1000);
  assert.equal(home.told.length, before + 1);
  await home.pass(30000);
  assert.deepEqual(home.asked('values'), [0, 30]);
  home.watch.wasAway();
  await home.settle();
  assert.equal(home.last().shown.state, 'good');
});

test('the file has one function, no page, no timer and no memory of its own, and prints nothing', () => {
  assert.deepEqual(Object.keys(file), ['watchHome']);
  const code = read('src/lib/watchHome.ts');
  assert.deepEqual(code.match(/from '.*'/g), ["from './askHome.ts'", "from './home.ts'"]);
  assert.deepEqual(code.match(/\/api[^'"`]*/g), ['/api/home/v2/changes']);
  assert.doesNotMatch(code, /document|window|navigator|EventSource|addEventListener|setTimeout|setInterval|Date/);
  assert.doesNotMatch(code, /storage|indexedDB|caches|cookie|token|console|fetch|performance|node:|throw /i);
});
