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

// What goes out: a question for the values or for the names, or for the changes, and that is the line.
type Question = {kind: string; address: string; at: number; isOpen: () => boolean; comes: (...what: any[]) => void};
type Answer = string | number | null; // a text, a status without a text, or nobody is there

// A home and a page. Every question gets at once what stands in answers, or it stays open. The time goes on only when
// the test calls pass. The times at which something went out are in seconds since the start.
async function testHome(answers: Record<string, Answer | undefined> = {}, tell = () => {}) {
  const time = {stopwatch: 0, clock: 0};
  const timers = new Set<{at: number; milliseconds: number; act: () => void}>();
  const questions: Question[] = [];
  const told: Told[] = [];
  const settle = () => new Promise(setImmediate); // whatever has come is read then
  const goesOut = (address: string, isOpen: () => boolean, comes: Question['comes']) => {
    const kind = /v2\/(\w+)/.exec(address)![1];
    questions.push({kind, address, at: time.stopwatch / 1000, isOpen, comes});
    if (answers[kind] !== undefined) comes(answers[kind]);
  };
  const tools: WatchTools = {
    now: () => time,
    chance: (bytes) => crypto.getRandomValues(bytes),
    every(milliseconds, act) {
      const timer = {at: time.stopwatch + milliseconds, milliseconds, act};
      timers.add(timer);
      assert.ok(timers.size < 50 && questions.length < 200, 'no mistake goes on for ever');
      return () => { timers.delete(timer); };
    },
    fetcher(this: unknown, address, {signal}) {
      assert.equal(this, undefined); // a browser refuses fetch with an owner
      return new Promise((arrives, fails) => goesOut(address, () => !signal!.aborted, (answer: Answer) => {
        const word = /ask=(\w+)/.exec(address)![1];
        if (answer === NOBODY) fails(new TypeError('nobody is there'));
        else if (typeof answer === 'number') arrives(new Response(null, {status: answer}));
        else arrives(Response.json(JSON.parse(answer.replace('@ASK@', word))));
      }));
    },
    listen: (address, hears) => {
      let isOpen = true;
      goesOut(address, () => isOpen, hears);
      return () => { isOpen = false; hears(null); }; // it says its end also when it is closed
    },
  };
  const watch = file.watchHome('site-1', 'room-1', tools, (one) => { told.push(one); tell(); });
  const all = (kind: string) => questions.filter((question) => question.kind === kind);
  const home = {
    answers, time, questions, told, watch, settle,
    asked: (kind: string) => all(kind).map(({at}) => at),
    last: () => told.at(-1)!,
    // How many timers run, and what is still open.
    left: () => [timers.size, ...questions.filter(({isOpen}) => isOpen()).map(({kind}) => kind)],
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
    // For the last question of this kind.
    async comes(kind: string, ...what: any[]) {
      all(kind).at(-1)!.comes(...what);
      await settle();
    },
    async hears(...words: (string | null)[]) {
      for (const word of words) await home.comes('changes', word);
    },
    // Whatever somebody does now, nothing goes out, nobody is told, and nothing runs.
    async staysOver() {
      const before = [questions.length, told.length];
      const speak = () => all('changes').forEach(({comes}) => comes('changed'));
      for (const act of [speak, watch.askNow, watch.wasAway, watch.stop]) {
        act();
        await home.pass(20000);
        assert.deepEqual([home.left(), questions.length, told.length], [[0], ...before]);
      }
    },
  };
  await settle();
  return home;
}

const goodHome = () => testHome({values: LAMP, names: NAMES});

test('it asks at once for the values and for the names, opens the line, and says that nothing is known yet', async () => {
  const home = await testHome();
  assert.deepEqual(home.questions.map(({address}) => address.replace(/\?ask=.*/, '')),
    ['/api/home/v2/values', '/api/home/v2/names', '/api/home/v2/changes']);
  assert.deepEqual(home.told, [{shown: {state: 'nothing', things: []}, names: null}]);
});

test('a hundred words changed within one second: one question is on its way, and after it exactly one more', async () => {
  const home = await goodHome();
  home.answers.values = undefined;
  for (let word = 0; word < 100; word += 1) {
    await home.pass(10);
    await home.hears('changed');
  }
  await home.comes('values', LAMP);
  await home.pass(4000);
  await home.comes('values', LAMP);
  await home.hears('here');
  await home.pass(30000); // nothing more until 30 seconds after the last answer
  assert.deepEqual([home.asked('values'), home.asked('names')], [[0, 0.01, 1, 35], [0]]);
});

test('the answer never comes: after ten seconds it is lost, and the next question goes out after one second '
  + 'and not at once', async () => {
  const home = await goodHome();
  home.answers.values = undefined;
  await home.hears('changed', 'changed'); // a wish does not make it faster
  await home.pass(9999);
  assert.equal(home.last().shown.state, 'good');
  await home.pass(1);
  assert.equal(home.last().shown.state, 'lost');
  await home.pass(10998);
  assert.deepEqual(home.asked('values'), [0, 0, 11]); // and nothing else while this one is open
});

test('ten lost answers one after the other: the times between them are 1, 2, 4, 8, 15, 15 seconds', async () => {
  const home = await testHome({values: NOBODY});
  await home.pass(89500);
  await home.hears('changed', 'here', null); // nothing on the line makes it faster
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
  home.watch.askNow();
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

test('the line is silent for 30 seconds: it asks, and nothing that is shown was made up in between', async () => {
  const home = await goodHome();
  await home.pass(29999);
  const {holds, ...lamp} = JSON.parse(LAMP).things[0];
  const ages = [3, 3, ...Array.from({length: 29}, (_, second) => 4 + second)]; // both answers, and then every second
  assert.deepEqual(home.told.flatMap(({shown}) => shown.things), ages.map((age) => ({...lamp, age, stands: 'new'})));
  await home.pass(1);
  assert.deepEqual(home.asked('values'), [0, 30]);
});

test('a line that is silent for 30 seconds without an end is opened anew', async () => {
  const home = await goodHome();
  await home.pass(10000);
  await home.hears('here');
  await home.pass(10000);
  await home.hears('surprise', 'constructor', 'Changed', ''); // nobody knows these words: the line is alive, and that is all
  await home.pass(10000);
  home.watch.askNow(); // after this one the next question comes by itself at 60
  await home.pass(20000);
  assert.deepEqual([home.asked('values'), home.left()], [[0, 10, 30, 50], [3]]);
  await home.pass(195000);
  assert.deepEqual(home.asked('changes'), [0, 51, 83, 117, 155, 200, 245]); // it waits as after any other end
});

test('the line ends or breaks: it asks once, and opens it again after 1, 2, 4, 8, 15, 15 seconds', async () => {
  const home = await testHome({values: LAMP, names: NAMES, changes: null}); // every line ends while it is opened
  await home.pass(44000);
  assert.deepEqual(home.left(), [3]); // and it is closed all the same
  home.watch.wasAway(); // a pause opens it at once, and does not set the waiting back
  home.answers.changes = undefined;
  await home.pass(15000);
  assert.deepEqual(home.asked('changes'), [0, 1, 3, 7, 15, 30, 44, 59]);
  assert.deepEqual(home.asked('values'), [0, 0, 1, 3, 7, 15, 30, 44, 44]);
  await home.hears('here', null); // the first word asks, and does not set it back either
  await home.pass(15000);
  await home.hears('here', 'here', null); // the second one does, and does not ask
  await home.pass(1000);
  assert.deepEqual([home.asked('values').slice(9), home.asked('changes').slice(8)], [[59, 59, 74, 74], [74, 75]]);
});

test('a line that ends right after its first word, again and again, for ten minutes: fewer than 100 questions', async () => {
  const home = await goodHome();
  for (let second = 0; second < 600; second += 1) {
    await home.hears('here', null);
    await home.pass(1000);
  }
  assert.ok(home.asked('values').length < 100);
});

test('a lamp that changes between the end of a line and the next one is right as soon as the new line has said '
  + 'its first word', async () => {
  const home = await goodHome();
  const isOn = () => home.last().shown.things[0].values?.on;
  await home.hears(null);
  home.answers.values = LAMP.replace('"on":true', '"on":false');
  await home.pass(1000);
  assert.deepEqual([home.asked('changes'), isOn()], [[0, 1], true]);
  await home.hears('here');
  assert.equal(isOn(), false);
});

test('a quiet home for an hour, in which every 15 seconds only here comes and a lamp holds 60 seconds: '
  + 'it never looks old', async () => {
  const home = await goodHome();
  for (let word = 0; word < 240; word += 1) {
    await home.hears('here');
    await home.pass(15000);
  }
  assert.ok(home.told.flatMap(({shown}) => shown.things).every(({stands}) => stands === 'new'));
  const turns = Array.from({length: 121}, (_, turn) => 30 * turn); // after the first word, and then every 30 seconds
  assert.deepEqual([home.asked('values'), home.asked('changes')], [[0, ...turns], [0]]);
});

test('the line says changed with a value in it: the value is never shown', async () => {
  const home = await goodHome();
  await home.comes('changes', 'changed', {things: [{id: 'lamp-1', values: {on: false, brightness: 77}}]});
  await home.pass(5000);
  assert.deepEqual(home.asked('values'), [0, 0]);
  const seen = home.told.flatMap(({shown}) => shown.things.map(({values}) => JSON.stringify(values)));
  assert.deepEqual([...new Set(seen)], ['{"on":true,"brightness":42.5}']);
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
  assert.deepEqual(['values', 'names', 'changes'].map(home.asked), [[0, 20], [0, 20], [0, 20]]);
});

test('the page comes back five times within a second: one line, one question that counts, nothing left open', async () => {
  const home = await testHome({names: NAMES});
  for (let turn = 0; turn < 5; turn += 1) {
    await home.pass(200);
    home.watch.wasAway();
  }
  const lines = home.questions.filter(({kind}) => kind === 'changes');
  for (const {comes} of lines.slice(0, 5)) for (const word of ['changed', null]) comes(word); // nobody listens to them
  await home.settle();
  const open = home.questions.filter(({isOpen}) => isOpen());
  assert.deepEqual(open.map(({kind, at}) => [kind, at]), [['values', 0.8], ['values', 1], ['changes', 1]]);
  await home.pass(11000); // all of them are lost, and only the last one counts: it asks after 1 second, and not after 15
  assert.deepEqual(home.asked('values'), [0, 0.2, 0.4, 0.6, 0.8, 1, 12]);
  await home.comes('values', LAMP);
  assert.deepEqual([home.last().shown.state, home.left()], ['good', [3, 'changes']]);
});

test('thirty times wasAway() and askNow() in ten seconds: never more than two questions for the values and one for the '
  + 'names, one line, and after a good answer all is right', async () => {
  const home = await testHome();
  for (let turn = 0; turn < 30; turn += 1) {
    home.watch.wasAway();
    home.watch.askNow();
    assert.deepEqual(home.left().slice(1).sort(), ['changes', 'names', 'values', 'values']);
    await home.pass(333);
  }
  await home.comes('values', LAMP);
  for (const _ of [1, 2]) await home.comes('names', NAMES); // once more, because of the pauses
  await home.pass(10000);
  const {shown: {state, things: [{stands}]}, names} = home.last();
  assert.deepEqual([state, stands, names?.rooms[0].name], ['good', 'new', 'Kitchen']);
  assert.deepEqual([home.left(), home.asked('names')], [[3, 'changes'], [0, 9.99]]);
});

test('a 401 for the names while a question for the values is open: the end, no timer, no line, no names', async () => {
  const home = await goodHome();
  Object.assign(home.answers, {values: undefined, names: undefined});
  home.watch.wasAway();
  const before = home.told.length;
  await home.comes('names', 401);
  assert.deepEqual(home.told.slice(before), [{shown: {state: 'signed_out', things: []}, names: null}]);
  assert.deepEqual(home.left(), [0]); // the request for the values is ended too
  await home.comes('values', LAMP);
  await home.staysOver();
});

test('a no in the place of the line ends everything at that moment, also while it only waits for the next question', async () => {
  const home = await testHome({values: NOBODY, names: NAMES});
  await home.comes('changes', {status: 401});
  assert.deepEqual([home.last(), home.left()], [{shown: {state: 'signed_out', things: []}, names: null}, [0]]);
});

test('a no for a question that was given up ends everything at once, whatever is on its way or waits', async () => {
  for (const [answer, open, no, state] of [
    [NOBODY, ['values'], 403, 'not_allowed'], [undefined, ['values', 'names', 'values'], 401, 'signed_out'],
  ] as const) {
    const home = await testHome({names: answer});
    home.answers.values = answer;
    home.watch.askNow();
    await home.hears(null);
    await home.comes('values', LAMP); // where it is still waited for, it lets a third question out. The first one stays
    assert.deepEqual(home.left(), [5, ...open]);
    const before = home.told.length;
    home.questions[0].comes(no);
    await home.settle();
    await home.comes('values', LAMP); // the newer one is answered well afterwards, and that changes nothing
    const last = {shown: {state, things: []}, names: null};
    assert.deepEqual([home.told.slice(before), home.left()], [[last], [0]]);
    await home.staysOver();
  }
});

test('stop() in the middle of a question: the late answer changes nothing, and tell is not called any more', async () => {
  for (const [values, names] of [[LAMP, NAMES], [NOBODY, NOBODY], [401, 401]]) {
    const home = await testHome();
    home.watch.stop();
    assert.deepEqual(home.left(), [0]); // at once, but the answers may be here already
    await home.comes('values', values);
    await home.comes('names', names);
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
    stop = () => { home.watch.stop(); sent = home.questions.length; };
    home.answers.values = values;
    if (values === NOBODY) home.watch.askNow(); // it is stopped after the lost answer
    await home.pass(500); // or in the second in which the names are asked for again
    assert.equal(home.questions.length, sent);
    await home.staysOver();
  }
});

test('a thing without a name that stays without one: one question for the names in a minute, '
  + 'and not one a second', async () => {
  const home = await testHome({values: THREE_LAMPS, names: NAMES});
  await home.pass(180000);
  home.time.clock -= 3600000; // somebody sets the clock, and that changes nothing
  await home.pass(60000);
  home.answers.values = LAMP; // every thing has a name, and after three minutes not any more
  await home.pass(180000);
  home.answers.values = THREE_LAMPS;
  await home.hears('changed');
  assert.deepEqual(home.asked('names'), [0, 60, 120, 180, 240, 420]);
});

test('names that are lost at the start are there one second later. Known ones stay when a question for new ones '
  + 'fails, and it is asked again after 1, 2, 4, 8, 15, 15 seconds', async () => {
  const home = await testHome({values: LAMP, names: NOBODY});
  const kitchen = () => home.last().names?.rooms[0].name;
  home.answers.names = NAMES;
  await home.pass(1000);
  assert.equal(kitchen(), 'Kitchen');
  await home.pass(4000);
  home.answers.names = NOBODY;
  home.watch.wasAway();
  await home.pass(35000);
  await home.hears('changed');
  assert.deepEqual([kitchen(), home.asked('values').at(-1)], ['Kitchen', 40]); // the values do not wait for the names
  home.watch.wasAway(); // only a good answer sets the waiting back
  await home.pass(14000);
  home.answers.names = NAMES.replace('Kitchen', 'Bath');
  await home.pass(1000);
  assert.deepEqual([kitchen(), home.asked('names')], ['Bath', [0, 1, 5, 6, 8, 12, 20, 35, 40, 55]]);
});

test('tell throws: the next second everything goes on', async () => {
  const home = await testHome({values: LAMP, names: NAMES}, () => { throw new Error('the page has a problem'); });
  const before = home.told.length;
  await home.pass(1000);
  assert.equal(home.told.length, before + 1);
  await home.pass(30000);
  assert.deepEqual([home.asked('values'), home.last().shown.state], [[0, 30], 'good']);
});

test('the file has one function, no page, no timer and no memory of its own, and prints nothing', () => {
  assert.deepEqual(Object.keys(file), ['watchHome']);
  const code = read('src/lib/watchHome.ts');
  assert.deepEqual(code.match(/from '.*'/g), ["from './askHome.ts'", "from './home.ts'"]);
  assert.deepEqual(code.match(/\/api[^'"`]*/g), ['/api/home/v2/changes']);
  assert.doesNotMatch(code, /document|window|navigator|EventSource|addEventListener|setTimeout|setInterval|Date/);
  assert.doesNotMatch(code, /storage|indexedDB|caches|cookie|token|console|fetch\b|performance|node:|throw /i);
});
