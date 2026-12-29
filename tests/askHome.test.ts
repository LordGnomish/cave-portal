import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {askNames, askValues, type Tools} from '../src/lib/askHome.ts';
import {called, HomeClient} from '../src/lib/home.ts';

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const {texts, values, names, called: callings, talks} = JSON.parse(read('contracts/home-2.json'));
const JSON_TYPE = 'Application/JSON ; charset=utf-8';
const [ONE, NAMES, ODD] = ['one', 'names: a room and a lamp', 'odd'].map((text) => ({type: JSON_TYPE, text}));
const fail = () => { throw new TypeError('nobody is there'); };
// One example more: in the whole home too, every thing is in a room with a right id.
texts.room = texts['the whole home'].replace('room-2', 'Room');
values.push({name: 'a room without a right id', room: null, text: 'room', good: false});

// A client and its home. Every question waits there until the test lets something come.
function testHome(room: string | null = 'room-1') {
  const client = new HomeClient('site-1', room);
  const time = {stopwatch: 0, clock: 0};
  const questions: any[] = [];
  const tools: Tools = {
    now: () => time,
    chance: (bytes) => crypto.getRandomValues(bytes),
    wait: (milliseconds) => new Promise((timeIsOver) => questions.push({milliseconds, timeIsOver})),
    fetcher(address, init) {
      return new Promise((comes, fails) => Object.assign(questions.at(-1), {owner: this, address, init, comes, fails}));
    },
  };
  // Gives the question with its end. If nobody was asked, there is only the end.
  const ask = (how: typeof askValues | typeof askNames = askValues): any => {
    const before = questions.length;
    const end = how(client, tools);
    return questions.length > before ? Object.assign(questions.at(-1), {end}) : {end};
  };
  const askAnew = () => { client.givesUp(); return ask(); };
  return {client, time, questions, tools, ask, askAnew, state: () => client.shows(time).state};
}

// Lets come what an example says, with the word of the question where @ASK@ stands. The body comes
// in pieces of 1000 bytes, and the header does not tell the truth about its length.
async function answer(question: any, example: any): Promise<any> {
  if (!question.address) return question.end; // it never went out
  const {problem, status = 200, type, text, bytes, open = 0, fill = 0, onPiece = () => {}} = example;
  const word = /ask=([^&]*)/.exec(question.address)![1];
  const said = (texts[text] ?? '['.repeat(open)).replace('@ASK@', word).padEnd(fill);
  const body = Buffer.from(bytes ?? said, bytes ? 'base64' : 'utf8');
  question.pieces = 0;
  const pieces = function* () {
    for (let at = 0; at < body.length; at += 1000) {
      question.pieces += 1;
      onPiece(question);
      yield body.subarray(at, at + 1000);
    }
  };
  const headers = {'content-length': '5', ...(type && {'content-type': type})};
  if (problem === 'network') question.fails(new TypeError('the network is gone'));
  else if (problem === 'timeout') question.timeIsOver();
  else if (problem === 'redirect') question.comes({type: 'opaqueredirect', status: 0});
  else question.comes(new Response(body.length > 0 ? (ReadableStream as any).from(pieces()) : null, {status, headers}));
  return question.end;
}

// The examples say how a thing stands and how old it is. The rest is in the text of the answer.
function rightShow({shows, of, things}: any) {
  return {state: shows, things: things.map(([id, stands, age]: any, index: number) => {
    const {room, kind, values, why} = JSON.parse(texts[of]).things[index];
    const known = stands === 'new' || stands === 'old' ? {on: values.on, brightness: values.brightness} : null;
    return {id, room, kind, stands, age, values: known, why: stands === 'strange' ? null : why};
  })};
}

test('both files of the contract are the same as in the other client', () => {
  const sum = (name: string) => createHash('sha256').update(read(`contracts/${name}`)).digest('hex');
  assert.equal(sum('home-2.json'), 'ecc273b63a954ef2b577d7e4e1591c62e4462426a6d155e838344d7d5c898f76');
  assert.equal(sum('home-2.md'), '5492a820787167a70363b1b339ee1ad38b237f800317feda3d8e0fb1e0642b91');
});

// The talks cover two more cases of the card: the time of a question, and two questions that overlap.
test('every example of contracts/home-2.json, in all four lists', async () => {
  const wrong: string[] = [];
  for (const [how, list] of [[askValues, values], [askNames, names]] as const) {
    for (const example of list) {
      const home = testHome(example.room);
      const given = await answer(home.ask(how), {type: JSON_TYPE, ...example});
      const isTaken = how === askNames ? given !== null : home.state() === 'good';
      if (isTaken !== example.good) wrong.push(`${how.name}: ${example.name}`);
    }
  }
  for (const example of callings) {
    const [known, {things}] = [example.names, example.values].map((text) => JSON.parse(texts[text]));
    const seen = things.map((thing: any) => [thing.id, ...Object.values(called(known, thing))]);
    if (!isDeepStrictEqual(seen, example.called)) wrong.push(`called: ${example.name}`);
  }
  for (const {name, room, talk} of talks) {
    const home = testHome(room);
    const questions = new Map<string, any>();
    for (const step of talk) {
      if (step.at) [home.time.stopwatch, home.time.clock] = step.at;
      if (step.asks) questions.set(step.asks, home.askAnew());
      if (step.was_away) home.client.wasAway();
      if (step.hears) home.time.stopwatch += 60000; // the time of the question is over already
      if (questions.has(step.hears)) await answer(questions.get(step.hears), step.answer);
      else if (step.hears) home.client.hears(step.hears, step.answer); // nobody has asked this
      const isRight = !step.shows || isDeepStrictEqual(home.client.shows(home.time), rightShow(step));
      if (!isRight) wrong.push(`talks: ${name}, at ${step.at}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('it asks with GET and in no other way, on the same origin, keeps nothing, and gives it 10 seconds', () => {
  const asked = [testHome(null).ask(), testHome().ask(), testHome().ask(askNames)];
  const options = {method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'manual'};
  for (const {milliseconds, owner, init: {signal, ...rest}} of asked) { // a browser refuses fetch with an owner
    assert.deepEqual([rest, milliseconds, owner, signal.aborted], [options, 10000, undefined, false]);
  }
  assert.deepEqual(asked.map(({address}) => address.replace(/=[0-9a-f]{32}/, '=WORD')),
    ['/api/home/v2/values?ask=WORD', '/api/home/v2/values?ask=WORD&room=room-1', '/api/home/v2/names?ask=WORD']);
  const [asking, rules, reader] = ['askHome', 'home', 'strictJson'].map((name) => read(`src/lib/${name}.ts`));
  assert.deepEqual(asking.match(/\/api[^'"`]*/g), ['/api/home/v2/values', '/api/home/v2/names']);
  assert.deepEqual(asking.match(/method:.*/g), ["method: 'GET',"]);
  assert.doesNotMatch(asking + rules + reader, /storage|indexedDB|caches|cookie|token|console|node:|\w:\/\//i);
  assert.doesNotMatch(rules + reader, /fetch|\/api|Date|performance|setTimeout|setInterval|throw /);
});

// Each row is a test: its name, the state in the end, how many pieces may be read, and what comes.
for (const [name, state, most, example] of [
  ['the head of the answer never comes, and the question is really stopped', 'lost', 0, {problem: 'timeout'}],
  ['the body comes drop by drop and does not end in 10 seconds', 'lost', 60,
    {type: JSON_TYPE, fill: 200000, onPiece: (question: any) => question.pieces === 50 && question.timeIsOver()}],
  ['a body that is longer than 262144 bytes is not read to its end, whatever its header says', 'lost', 263,
    {type: JSON_TYPE, fill: 1000000}],
  ['fetch throws at once', 'lost', 0, {fetcher: fail}],
  ['fetch throws later', 'lost', 0, {problem: 'network'}],
  ['the network goes away in the middle of the body', 'lost', 1, {type: JSON_TYPE, fill: 2000, onPiece: fail}],
  ['a no does not wait for its body', 'signed_out', 0, {type: 'text/html', fill: 2000}],
] as [string, string, number, any][]) {
  test(name, async () => {
    const home = testHome();
    await answer(home.ask(), ONE);
    if (example.fetcher) home.tools.fetcher = example.fetcher;
    const question = home.ask();
    assert.equal(await answer(question, example), true);
    await new Promise(setImmediate); // whoever still reads would go on now
    assert.deepEqual([home.state(), question.init?.signal.aborted ?? true], [state, true]);
    assert.ok((question.pieces ?? 0) <= most, `${question.pieces} pieces`);
  });
}

// The last list says what ends each question. Null: somebody gives it up, and that makes nothing old.
for (const [how, none, state, ends] of [
  [askValues, false, 'good', [{problem: 'timeout'}, null, ONE, null]],
  [askNames, null, 'nothing', [{problem: 'timeout'}, NAMES, NAMES]],
] as const) {
  test(`ten calls of ${how.name} in one moment give one question, and after its end the next one goes out`, async () => {
    const home = testHome();
    for (const [index, end] of ends.entries()) {
      const [question, ...others] = Array.from({length: 10}, () => home.ask(how));
      assert.deepEqual(await Promise.all(others.map((other) => other.end)), Array(9).fill(none));
      assert.equal(home.questions.length, index + 1);
      if (end) await answer(question, end);
      else home.client.givesUp();
      assert.equal(home.client.isAsking, false);
    }
    assert.equal(home.state(), state);
  });
}

test('the values of a question that was given up change nothing, but a 401 for it ends the client', async () => {
  for (const late of [NAMES, {status: 403}]) {
    const home = testHome();
    const names = home.ask(askNames);
    const [first, second] = [home.askAnew(), home.askAnew(), home.askAnew()];
    await answer(first, ONE);
    assert.deepEqual([home.state(), home.client.isAsking], ['nothing', true]);
    await answer(second, {status: 401});
    assert.equal(await answer(names, late), null); // it is over, and nothing changes that
    assert.deepEqual([home.state(), home.client.isAsking], ['signed_out', false]);
  }
});

test('the same word twice is refused, and another one is taken, also while a question is open', () => {
  const {client, time} = testHome();
  assert.deepEqual(['first', 'first', 'second'].map((word) => client.asks(word, time)), [true, false, true]);
  client.hears('first', {problem: 'network'});
  assert.equal(client.isAsking, true); // the second one is still open
});

test('a 401 for the names ends the client for the values', async () => {
  const home = testHome();
  const open = home.ask();
  assert.equal(await answer(home.ask(askNames), {status: 401}), null);
  await answer(open, ONE);
  assert.equal(home.state(), 'signed_out');
  assert.deepEqual([await home.ask().end, await home.ask(askNames).end, home.questions.length], [false, null, 2]);
});

test('an id of a room that has a slash, a question mark or a space never gets into an address', async () => {
  const homes = ['a/b', 'a?b', 'a b', 'a&b', 'a%2fb', 'A', '', '..', 'a\n', 'a'.repeat(65)].map((room) => testHome(room));
  assert.deepEqual(await Promise.all(homes.map((home) => home.ask().end)), homes.map(() => false));
  assert.deepEqual(homes.flatMap((home) => home.questions), []);
});

test('two words are never the same, and a word has only signs that the contract allows', () => {
  // Each of the 128 bits of chance makes another word. The last chance is the first one again.
  const words = Array.from({length: 129}, (_, bit) => {
    const home = testHome();
    home.tools.chance = (bytes) => bytes.map((_byte, index) => index === (bit >> 3) % 16 ? 1 << (bit & 7) : 0);
    return home.ask(askNames).address.split('ask=')[1];
  });
  assert.equal(new Set(words).size, 128);
  assert.ok(words.every((word) => /^[A-Za-z0-9_-]{22,64}$/.test(word)));
});

test('sixteen questions have no end yet: no new one is taken, a no for the oldest one still counts, '
  + 'and after one has ended a new one is taken', async () => {
  const home = testHome();
  const questions = Array.from({length: 17}, () => home.askAnew());
  assert.deepEqual([home.questions.length, home.client.isAsking], [16, false]);
  await answer(questions[7], {problem: 'timeout'});
  for (const _ of [1, 2]) home.askAnew();
  assert.equal(home.questions.length, 17);
  await answer(questions[0], {status: 401});
  assert.equal(home.state(), 'signed_out');
});

test('the page changes what it was given, and the client still says the right thing', async () => {
  const home = testHome();
  await answer(home.ask(), ONE);
  const given: any = home.client.shows(home.time);
  const right = structuredClone(given);
  given.things[0].values.on = 'changed';
  given.things.pop();
  assert.deepEqual(home.client.shows(home.time), right);
});

test('cases that the examples do not have', async () => {
  const home = testHome();
  // Every object has a part with this name, but it is no kind. And a strange thing does not say why.
  texts.odd = texts['a door'].replace('"door"', '"constructor"').replace('null}]', '"silent"}]');
  await answer(home.ask(), ODD);
  assert.deepEqual(home.client.shows(home.time).things[1],
    {id: 'door-1', room: 'room-1', kind: 'constructor', stands: 'strange', age: null, values: null, why: null});
  // In the names: signs that nobody can see, and ids that are none. But a heart may say how it looks.
  for (const [from, to] of [['Ceiling', 'a\u061cb'], ['Ceiling', '\u3164'], ['Ceiling', '\u2764\ufe0f'],
    ['lamp-1', 'Lamp'], ['"lamp"', '"Lamp"'], ['"rooms":[', '"rooms":[{"id":"Room","name":"x"},']]) {
    texts.odd = texts[NAMES.text].replaceAll(from, to);
    assert.equal(await answer(home.ask(askNames), ODD) !== null, to === '\u2764\ufe0f', to);
  }
});
