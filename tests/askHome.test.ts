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
const ONE = {type: JSON_TYPE, text: 'one'};
const fail = () => { throw new TypeError('nobody is there'); };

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
  return {client, time, questions, tools, ask, state: () => client.shows(time).state};
}

// Lets come what an example says, with the word of the question where @ASK@ stands. The body comes
// in pieces of 1000 bytes, and the header does not tell the truth about its length.
async function answer(question: any, example: any): Promise<any> {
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
  if (problem === 'network') question.fails(new TypeError('nobody is there'));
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
  const sums = ['json', 'md'].map((end) => createHash('sha256').update(read(`contracts/home-2.${end}`)).digest('hex'));
  assert.deepEqual(sums, [
    'ecc273b63a954ef2b577d7e4e1591c62e4462426a6d155e838344d7d5c898f76',
    '9853841f196dc8705d2e829d5b0d1177fac37bc158ff71084f5f6aaa5fdce8d3',
  ]);
});

// The talks cover two more cases of the card: the time of a question, and two questions that overlap.
test('every example of contracts/home-2.json, in all four lists', async () => {
  const wrong: string[] = [];
  for (const example of values) {
    const home = testHome(example.room);
    await answer(home.ask(), {type: JSON_TYPE, ...example});
    if (home.state() !== (example.good ? 'good' : 'nothing')) wrong.push(`values: ${example.name}`);
  }
  for (const example of names) {
    const given = await answer(testHome().ask(askNames), {type: JSON_TYPE, ...example});
    if ((given !== null) !== example.good) wrong.push(`names: ${example.name}`);
  }
  for (const example of callings) {
    const seen = JSON.parse(texts[example.values]).things.map((thing: any) => {
      const {name, room} = called(JSON.parse(texts[example.names]), thing);
      return [thing.id, name, room];
    });
    if (!isDeepStrictEqual(seen, example.called)) wrong.push(`called: ${example.name}`);
  }
  for (const {name, room, talk} of talks) {
    const home = testHome(room);
    const questions = new Map<string, any>();
    for (const step of talk) {
      if (step.at) [home.time.stopwatch, home.time.clock] = step.at;
      if (step.asks) questions.set(step.asks, home.ask());
      if (step.was_away) home.client.wasAway();
      if (step.hears) home.time.stopwatch += 60000; // the time of the question is over already
      if (questions.get(step.hears)?.address) await answer(questions.get(step.hears), step.answer);
      const isRight = !step.shows || isDeepStrictEqual(home.client.shows(home.time), rightShow(step));
      if (!isRight) wrong.push(`talks: ${name}, at ${step.at}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('it asks with GET, on the same origin, keeps nothing, and gives it 10 seconds', () => {
  const asked = [testHome(null).ask(), testHome().ask(), testHome().ask(askNames)];
  for (const {milliseconds, owner, init: {signal, ...options}} of asked) {
    assert.deepEqual(options, {method: 'GET', credentials: 'same-origin', cache: 'no-store', redirect: 'manual'});
    // The owner is there because a browser refuses fetch as a part of another object.
    assert.deepEqual([milliseconds, owner, signal.aborted], [10000, undefined, false]);
  }
  assert.deepEqual(asked.map(({address}) => address.replace(/=[0-9a-f]{32}/, '=WORD')), [
    '/api/home/v2/values?ask=WORD',
    '/api/home/v2/values?ask=WORD&room=room-1',
    '/api/home/v2/names?ask=WORD',
  ]);
});

test('there is no other address and no other method, and nothing that keeps something', () => {
  const [asking, rules, reader] = ['askHome', 'home', 'strictJson'].map((name) => read(`src/lib/${name}.ts`));
  assert.deepEqual(asking.match(/\/api[^'"`]*/g), ['/api/home/v2/values', '/api/home/v2/names']);
  assert.deepEqual(asking.match(/method:.*/g), ["method: 'GET',"]);
  assert.doesNotMatch(asking + rules + reader, /storage|indexedDB|caches|cookie|token|console|node:|\w:\/\//i);
  assert.doesNotMatch(rules + reader, /fetch|\/api|Date|performance|setTimeout|setInterval|throw /);
});

// Each row is a test: its name, the state in the end, how many pieces may be read, and what comes.
const endings: [string, string, number, any][] = [
  ['the head of the answer never comes, and the question is really stopped', 'lost', 0, {problem: 'timeout'}],
  ['the body comes drop by drop and does not end in 10 seconds', 'lost', 60,
    {type: JSON_TYPE, fill: 200000, onPiece: (question: any) => question.pieces === 50 && question.timeIsOver()}],
  ['a body that is longer than 262144 bytes is not read to its end, whatever its header says', 'lost', 263,
    {type: JSON_TYPE, fill: 1000000}],
  ['the network goes away in the middle of the body', 'lost', 1, {type: JSON_TYPE, fill: 2000, onPiece: fail}],
  ['a no does not wait for its body', 'signed_out', 0, {type: 'text/html', fill: 2000}],
];
for (const [name, state, most, example] of endings) {
  test(name, async () => {
    const home = testHome();
    await answer(home.ask(), ONE);
    const question = home.ask();
    assert.equal(await answer(question, example), true);
    await new Promise(setImmediate); // whoever still reads would go on now
    assert.deepEqual([home.state(), question.init.signal.aborted], [state, true]);
    assert.ok(question.pieces <= most, `${question.pieces} pieces`);
  });
}

test('fetch throws at once, and fetch throws later', async () => {
  for (const fetcher of [fail, async () => fail()]) {
    const home = testHome();
    await answer(home.ask(), ONE);
    home.tools.fetcher = fetcher;
    assert.equal(await home.ask().end, true);
    assert.equal(home.state(), 'lost');
  }
});

test('a 401 for the names ends the client for the values', async () => {
  const home = testHome();
  await answer(home.ask(), ONE);
  const [open, first, second, third] = [home.ask(), home.ask(askNames), home.ask(askNames), home.ask(askNames)];
  assert.equal(await answer(first, {status: 401}), null);
  // It is over, and nothing changes that.
  await answer(open, ONE);
  assert.equal(await answer(second, {status: 403}), null);
  assert.equal(await answer(third, {type: JSON_TYPE, text: 'names: a room and a lamp'}), null);
  assert.deepEqual(home.client.shows(home.time), {state: 'signed_out', things: []});
  assert.deepEqual([await home.ask().end, await home.ask(askNames).end, home.questions.length], [false, null, 5]);
});

test('an id of a room that has a slash, a question mark or a space never gets into an address', async () => {
  for (const room of ['a/b', 'a?b', 'a b', 'a&b', 'a%2fb', 'A', '', '..', 'a\n', 'a'.repeat(65)]) {
    const home = testHome(room);
    assert.equal(await home.ask().end, false);
    assert.deepEqual(home.questions, []);
  }
});

test('two words are never the same, and a word has only signs that the contract allows', () => {
  const home = testHome();
  // Each of the 128 bits of chance makes another word. The last chance is the first one again.
  const words = Array.from({length: 129}, (_, bit) => {
    home.tools.chance = (bytes) => bytes.map((_byte, index) => index === (bit >> 3) % 16 ? 1 << (bit & 7) : 0);
    return home.ask(askNames).address.split('ask=')[1];
  });
  assert.equal(new Set(words).size, 128);
  assert.ok(words.every((word) => /^[A-Za-z0-9_-]{22,64}$/.test(word)));
});

test('sixteen questions have no end yet: no new one is taken, a no for the oldest one still counts, '
  + 'and after one has ended a new one is taken', async () => {
  const home = testHome();
  const questions = Array.from({length: 16}, () => home.ask());
  assert.deepEqual([await home.ask().end, home.questions.length], [false, 16]);
  // The last one is still the open one. When it and another one have ended, two new ones are taken, and no third.
  await answer(questions[15], ONE);
  await answer(questions[7], {problem: 'timeout'});
  assert.equal(home.state(), 'good');
  for (const _ of [1, 2, 3]) home.ask();
  assert.equal(home.questions.length, 18);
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
  await answer(home.ask(), {type: JSON_TYPE, text: 'odd'});
  const strange = {id: 'door-1', room: 'room-1', kind: 'constructor', stands: 'strange', age: null, values: null, why: null};
  assert.deepEqual(home.client.shows(home.time).things[1], strange);
  // What nobody asked for changes nothing, not even a no.
  home.client.hears('a-word-that-nobody-has-used', {status: 401});
  assert.equal(home.state(), 'good');
  // In the names: signs that nobody can see, and ids that are none. But a heart may say how it looks.
  for (const [from, to] of [['Ceiling', 'a\u061cb'], ['Ceiling', '\u3164'], ['Ceiling', '\u2764\ufe0f'],
    ['lamp-1', 'Lamp'], ['"lamp"', '"Lamp"'], ['"rooms":[', '"rooms":[{"id":"Room","name":"x"},']]) {
    texts.odd = texts['names: a room and a lamp'].replaceAll(from, to);
    const given = await answer(home.ask(askNames), {type: JSON_TYPE, text: 'odd'});
    assert.equal(given !== null, to === '\u2764\ufe0f', to);
  }
  // In the whole home too, every thing is in a room with a right id.
  const whole = testHome(null);
  texts.odd = texts['the whole home'].replace('room-2', 'Room');
  await answer(whole.ask(), {type: JSON_TYPE, text: 'odd'});
  assert.equal(whole.state(), 'nothing');
});
