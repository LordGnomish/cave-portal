import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {askDoor, type DoorAnswers, type DoorTools} from '../src/lib/askDoor.ts';
import {isId, isName} from '../src/lib/home.ts';

const QUESTIONS: (keyof DoorAnswers)[] = [
  'to-sign-in', 'sign-in', 'sign-out', 'look', 'to-bring', 'bring', 'wait', 'me',
  'to-yes', 'yes', 'people', 'invite', 'accept', 'refuse', 'take-key', 'end',
];
const TICKET_QUESTIONS: (keyof DoorAnswers)[] = ['to-sign-in', 'to-bring', 'to-yes'];
const DONE_QUESTIONS: (keyof DoorAnswers)[] = ['sign-in', 'sign-out', 'yes', 'accept', 'refuse', 'take-key', 'end'];
const signs = (word: string, count: number) => word.repeat(Math.ceil(count / word.length)).slice(0, count);
const TICKET = signs('Az09_-', 43);
const LINK = signs('Qw_7-', 43);
const MISS = Symbol('a field that is not there');

// One right answer for each of the sixteen questions. Every session began with the first key of its person.
let personCount = 0;
function rightPerson(person: string, owner: boolean, here: boolean, keys = 2, sessions = 1): any {
  const id = personCount++;
  return {
    person,
    name: 'Door person',
    owner,
    waits: {digits: '246800', accepted: false},
    keys: Array.from({length: keys}, (_, k) => ({key: `key-${person}-${k}`, made: 100 + k, syncs: k % 2 === 0})),
    sessions: Array.from({length: sessions}, (_, s) => ({
      session: (id * 1000 + s + 1).toString(16).padStart(64, '0'),
      key: `key-${person}-0`,
      began: 200 + s,
      used: 100,
      here: here && s === 0,
    })),
  };
}
function rightAnswer(name: keyof DoorAnswers): any {
  switch (name) {
    case 'to-sign-in': case 'to-bring': case 'to-yes':
      return {ticket: TICKET, options: {room: 'door', deep: {list: [1, null, 'x']}}};
    case 'look': return {name: 'Ada Lovelace'};
    case 'bring': return {digits: '135790'};
    case 'wait': return {digits: '246800', accepted: true};
    case 'me': return {person: 'ada-1', name: 'Ada', owner: true, yes: 42, new_owner_key: null};
    case 'people': return {people: [rightPerson('ada-1', true, true), rightPerson('bob-2', false, false)]};
    case 'invite': return {person: 'bob-2', link: LINK};
    default: return {};
  }
}
const crowd = (n: number) => Array.from({length: n}, (_, i) => rightPerson('p-' + i, i === 0, i === 0, 8, 16));
const manyKeys = (n: number) => rightPerson('ada-1', true, true, n).keys;
const manySessions = (n: number) => rightPerson('ada-1', true, true, 1, n).sessions;

// A door and its tools. Every question waits there until the test lets an answer come.
function testDoor() {
  const order: string[] = [];
  const waits: {milliseconds: number; over: () => void}[] = [];
  const asked: any[] = [];
  const tools: DoorTools = {
    wait: (milliseconds) => {
      order.push('wait');
      return new Promise<void>((over) => waits.push({milliseconds, over}));
    },
    fetcher: (address, init) => {
      order.push('fetch');
      return new Promise<Response>((comes, fails) => {
        asked.push({address, init, comes, fails, pieces: 0, closed: false, wasAborted: init.signal?.aborted});
      });
    },
  };
  const ask = async (name: keyof DoorAnswers, body: object = {}) => {
    const end = askDoor(name, body, tools);
    const before = asked.length;
    for (let i = 0; asked.length === before && i < 100; i++) await new Promise(setImmediate);
    return Object.assign(asked.at(-1) ?? {}, {end});
  };
  return {order, waits, asked, tools, ask};
}

// Lets an answer come. The body comes in pieces of 1000 bytes.
async function answer(question: any, example: any): Promise<any> {
  if (example.redirect) {
    question.comes({type: 'opaqueredirect', status: 0, headers: new Headers(), body: null});
    return question.end;
  }
  if (example.network) {
    question.fails(new TypeError('the network is gone'));
    return question.end;
  }
  const {status = 200, type = 'application/json', text = '', bytes = null, breakAt = 0, onPiece = () => {}} = example;
  const body = bytes ?? Buffer.from(text, 'utf8');
  question.pieces = 0;
  const pieces = function* () {
    if (example.endless) {
      while (!question.closed) {
        question.pieces += 1;
        yield Buffer.alloc(1000, 120);
      }
      return;
    }
    for (let at = 0; at < body.length; at += 1000) {
      question.pieces += 1;
      onPiece(question);
      if (breakAt && question.pieces >= breakAt) throw new TypeError('the body broke off');
      yield body.subarray(at, at + 1000);
    }
  };
  const headers: Record<string, string> = {};
  if (type !== null) headers['content-type'] = type;
  const stream = body.length > 0 || example.endless ? (ReadableStream as any).from(pieces()) : null;
  question.comes(new Response(stream, {status, headers}));
  return question.end;
}

// Every case below changes one thing in a right answer.
type Case = [string, keyof DoorAnswers, string, any];
const lostCases: Case[] = [];
const goodCases: Case[] = [];
const lost = (word: string, name: keyof DoorAnswers, path: string, value: any = MISS) =>
  lostCases.push([`${name}: ${word}`, name, path, value]);
const good = (word: string, name: keyof DoorAnswers, path: string, value: any = MISS) =>
  goodCases.push([`${name}: ${word}`, name, path, value]);
function change(name: keyof DoorAnswers, path: string, value: any): any {
  const copy = structuredClone(rightAnswer(name));
  const parts = path.split('.');
  let at: any = copy;
  for (const part of parts.slice(0, -1)) at = at[part];
  if (value === MISS) delete at[parts[parts.length - 1]];
  else at[parts[parts.length - 1]] = value;
  return copy;
}

// The fields of every answer, with the path to each one.
const FIELDS: [keyof DoorAnswers, string][] = [];
for (const name of TICKET_QUESTIONS) FIELDS.push([name, 'ticket'], [name, 'options']);
for (const name of DONE_QUESTIONS) FIELDS.push([name, '']);
FIELDS.push(['look', 'name'], ['bring', 'digits'], ['wait', 'digits'], ['wait', 'accepted'],
  ['me', 'person'], ['me', 'name'], ['me', 'owner'], ['me', 'yes'], ['me', 'new_owner_key'],
  ['invite', 'person'], ['invite', 'link'], ['people', 'people'], ['people', 'people.0.person'],
  ['people', 'people.0.name'], ['people', 'people.0.owner'], ['people', 'people.0.waits'],
  ['people', 'people.0.waits.digits'], ['people', 'people.0.waits.accepted'], ['people', 'people.0.keys'],
  ['people', 'people.0.keys.1.key'], ['people', 'people.0.keys.1.made'], ['people', 'people.0.keys.1.syncs'],
  ['people', 'people.0.sessions'], ['people', 'people.0.sessions.0.session'], ['people', 'people.0.sessions.0.key'],
  ['people', 'people.0.sessions.0.began'], ['people', 'people.0.sessions.0.used'],
  ['people', 'people.0.sessions.0.here']);

for (const [name, path] of FIELDS) {
  if (path) lost(path + ' is missing', name, path);
  const beside = [...path.split('.').slice(0, -1), 'extra'].join('.');
  lost(beside + ' is one field too many', name, beside, 1);
}
const MAY_BE_NULL = [
  'look:name', 'bring:digits', 'wait:digits', 'me:new_owner_key', 'people:people.0.waits',
  'people:people.0.waits.digits',
];
for (const [name, path] of FIELDS) {
  if (path && !MAY_BE_NULL.includes(`${name}:${path}`)) lost(path + ' is null', name, path, null);
}
const KIND: Record<string, any> = {
  ticket: 43, options: [], name: 5, digits: 123456, accepted: 'true', person: 5, owner: 'true', yes: '5',
  new_owner_key: '3', link: 43, people: {}, waits: 5, keys: {}, sessions: {}, key: 5, made: '10', syncs: 'true',
  session: 5, began: '10', used: '10', here: 'true',
};
for (const [name, path] of FIELDS) {
  if (!path) continue;
  const kind = KIND[path.split('.').at(-1)!];
  if (kind !== undefined) lost(path + ' is another kind', name, path, kind);
}
const NUMBERS: [keyof DoorAnswers, string][] = [
  ['me', 'yes'], ['me', 'new_owner_key'], ['people', 'people.0.keys.1.made'],
  ['people', 'people.0.sessions.0.began'], ['people', 'people.0.sessions.0.used'],
];
for (const [name, path] of NUMBERS) {
  for (const value of [-1, 1.5, 9007199254740992, 'a text']) lost(`${path} is ${value}`, name, path, value);
}

function textCases(
  name: keyof DoorAnswers, path: string, make: (n: number) => string, min: number, max: number, bad: string,
) {
  const field = path.split('.').at(-1)!;
  lost(field + ' has one sign too few', name, path, make(min - 1));
  lost(field + ' has one sign too many', name, path, make(max + 1));
  lost(field + ' has a sign that may not stand there', name, path, make(max).slice(0, -1) + bad);
}
for (const name of TICKET_QUESTIONS) {
  textCases(name, 'ticket', (n) => signs('Az09_-', n), 43, 43, '!');
  lost('ticket has an accented letter', name, 'ticket', signs('Az09_-', 42) + 'é');
}
textCases('invite', 'link', (n) => signs('Qw_7-', n), 43, 43, '.');
textCases('people', 'people.0.keys.1.key', (n) => signs('Az09_-', n), 2, 171, '!');
textCases('people', 'people.0.sessions.0.session', (n) => signs('ab', n), 64, 64, 'g');
lost('session has a big letter', 'people', 'people.0.sessions.0.session', 'A'.repeat(64));
textCases('bring', 'digits', (n) => '1'.repeat(n), 6, 6, 'a');
textCases('wait', 'digits', (n) => '1'.repeat(n), 6, 6, 'a');
textCases('me', 'person', (n) => 'a'.repeat(n), 1, 64, ' ');
textCases('invite', 'person', (n) => 'a'.repeat(n), 1, 64, ' ');
textCases('people', 'people.0.person', (n) => 'a'.repeat(n), 1, 64, ' ');
textCases('look', 'name', (n) => 'x'.repeat(n), 1, 60, ' ');
lost('person has a big letter', 'me', 'person', 'Ada');
lost('person starts with a -', 'me', 'person', '-ada');
lost('name has a space at its start', 'look', 'name', ' Ada');
lost('name has an invisible sign', 'look', 'name', 'A\u3164');

// What is still good at the edges.
good('name is null', 'look', 'name', null);
good('name has 60 signs', 'look', 'name', 'x'.repeat(60));
good('name has an accent of its own', 'look', 'name', 'A\u0301da');
good('digits is null', 'bring', 'digits', null);
good('digits is null in waits', 'wait', 'digits', null);
good('accepted is false', 'wait', 'accepted', false);
good('person has 64 signs', 'me', 'person', 'a'.repeat(64));
good('yes is 0', 'me', 'yes', 0);
good('yes is the greatest whole number', 'me', 'yes', 9007199254740991);
good('new_owner_key is null', 'me', 'new_owner_key', null);
good('new_owner_key is 0', 'me', 'new_owner_key', 0);
good('new_owner_key is the greatest whole number', 'me', 'new_owner_key', 9007199254740991);
good('options is an empty object', 'to-sign-in', 'options', {});
good('waits is null', 'people', 'people.0.waits', null);
good('waits digits is null', 'people', 'people.0.waits.digits', null);
good('no keys and no sessions', 'people', 'people.1', rightPerson('bob-2', false, false, 0, 0));
good('8 keys', 'people', 'people.0.keys', manyKeys(8));
good('key has 2 signs', 'people', 'people.0.keys.1.key', 'ab');
good('key has 171 signs', 'people', 'people.0.keys.1.key', signs('Az09_-', 171));
good('16 sessions', 'people', 'people.0.sessions', manySessions(16));
good('no sessions for the other person', 'people', 'people.1.sessions', []);
good('began is used', 'people', 'people.0.sessions.0.began', 100);
good('20 persons', 'people', 'people', crowd(20));

// The rules for the people as a whole.
lost('people is empty', 'people', 'people', []);
lost('21 persons', 'people', 'people', crowd(21));
lost('9 keys', 'people', 'people.0.keys', manyKeys(9));
lost('17 sessions', 'people', 'people.0.sessions', manySessions(17));
lost('began is less than used', 'people', 'people.0.sessions.0.began', 99);
lost('the same person stands twice', 'people', 'people.1.person', 'ada-1');
lost('a session began with a key of somebody else', 'people', 'people.0.sessions.0.key', 'key-bob-2-0');
lost('a session began with a key that nobody has', 'people', 'people.0.sessions.0.key', 'key-of-nobody');
const sameKeyTwice = () => {
  const [ada, bob] = [rightPerson('ada-1', true, true), rightPerson('bob-2', false, false)];
  bob.keys.push(ada.keys[0]);
  return [ada, bob];
};
const sameSessionTwice = () => {
  const [ada, bob] = [rightPerson('ada-1', true, true), rightPerson('bob-2', false, false)];
  bob.sessions[0].session = ada.sessions[0].session;
  return [ada, bob];
};
lost('the same key stands twice in the whole answer', 'people', 'people', sameKeyTwice());
lost('the same session stands twice in the whole answer', 'people', 'people', sameSessionTwice());
lost('no person is the owner', 'people', 'people.0.owner', false);
lost('two persons are the owner', 'people', 'people.1.owner', true);
lost('no session is here', 'people', 'people.0.sessions.0.here', false);
lost('two sessions are here', 'people', 'people.1.sessions.0.here', true);

// A body that is no answer at all.
const RAW_LOST: [string, string][] = [
  ['an empty body', ''],
  ['a name twice in one object', '{"name":"a","name":"b"}'],
  ['a number', '5'],
  ['a text', '"look"'],
  ['a list', '[]'],
  ['null', 'null'],
  ['true', 'true'],
];

// Asks one question, lets one answer come, and gives what the panel says in the end. Each time it has to be one wait of
// ten seconds and then one question, and nothing of it is still on its way afterwards.
async function saidTo(name: keyof DoorAnswers, example: any): Promise<any> {
  const door = testDoor();
  const question = await door.ask(name);
  const said = await answer(question, example);
  assert.deepEqual(door.order, ['wait', 'fetch']);
  assert.equal(door.waits[0].milliseconds, 10000);
  assert.equal(question.init.signal.aborted, true);
  return said;
}
const isLost = (said: any) => isDeepStrictEqual(said, {is: 'lost'});
const isGood = (said: any, value: any) => isDeepStrictEqual(said, {is: 'good', value});
const LOOK = JSON.stringify(rightAnswer('look'));

test('the ids and names used here are what home.ts says', () => {
  assert.ok(isId('ada-1') && isId('9lives') && isId('a'.repeat(64)));
  assert.ok(!isId('') && !isId('Ada') && !isId('-ada') && !isId('a b') && !isId('a'.repeat(65)));
  assert.ok(isName('Ada') && isName('Ada Lovelace') && isName('x'.repeat(60)));
  assert.ok(!isName('') && !isName(' Ada') && !isName('Ada ') && !isName('x'.repeat(61)));
});

test('each question goes once to its own address, and a right answer comes back as it is', async () => {
  for (const name of QUESTIONS) {
    const door = testDoor();
    const body = {who: 'ada-1', why: 'testing'};
    const question = await door.ask(name, body);
    const right = rightAnswer(name);
    assert.deepEqual(await answer(question, {text: JSON.stringify(right)}), {is: 'good', value: right}, name);
    assert.equal(question.address, '/api/door/v1/' + name);
    const {signal, headers, ...rest} = question.init;
    assert.deepEqual(rest, {
      method: 'POST', body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store', redirect: 'manual',
    });
    assert.deepEqual([...new Headers(headers)], [['content-type', 'application/json']]);
    assert.ok(signal instanceof AbortSignal && question.wasAborted === false);
  }
});

test('the form of every answer: each case changes one thing, and only a right form is good', async () => {
  const wrong: string[] = [];
  for (const [word, name, path, value] of lostCases) {
    if (!isLost(await saidTo(name, {text: JSON.stringify(change(name, path, value))}))) wrong.push(word);
  }
  for (const [word, name, path, value] of goodCases) {
    const changed = change(name, path, value);
    if (!isGood(await saidTo(name, {text: JSON.stringify(changed)}), changed)) wrong.push(word);
  }
  for (const [word, text] of RAW_LOST) {
    for (const name of ['look', 'sign-in'] as const) {
      if (!isLost(await saidTo(name, {text}))) wrong.push(`${word} for ${name}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('400, 401, 403 and 503 are a no at once, and nobody waits for a body that never ends', async () => {
  for (const status of [400, 401, 403, 503]) {
    const door = testDoor();
    const question = await door.ask('me');
    const end = answer(question, {status, type: 'text/html', endless: true});
    const said = await Promise.race([end, new Promise((r) => setTimeout(() => r('too slow'), 1000))]);
    question.closed = true;
    await new Promise(setImmediate);
    assert.deepEqual(said, {is: 'no', status});
    assert.equal(question.pieces, 0);
    assert.equal(question.init.signal.aborted, true);
  }
  assert.deepEqual(await saidTo('look', {status: 401, text: LOOK}), {is: 'no', status: 401}, 'with a right body');
});

test('another status, a redirect and another type than application/json are lost', async () => {
  const wrong: string[] = [];
  for (const [word, example] of [
    ['201', {status: 201, text: LOOK}],
    ['204', {status: 204}],
    ['302', {status: 302, text: LOOK}],
    ['404', {status: 404, text: LOOK}],
    ['500', {status: 500, text: LOOK}],
    ['a redirect', {redirect: true}],
    ['text/html', {type: 'text/html', text: LOOK}],
    ['text/json', {type: 'text/json', text: LOOK}],
    ['application/jsonx', {type: 'application/jsonx', text: LOOK}],
    ['no type at all', {type: null, text: LOOK}],
  ] as [string, any][]) {
    if (!isLost(await saidTo('look', example))) wrong.push(word);
  }
  assert.deepEqual(wrong, []);
});

test('application/json is taken in any case and with parameters', async () => {
  const wrong: string[] = [];
  for (const type of [
    'application/json', 'Application/JSON', 'application/json; charset=utf-8', 'APPLICATION/JSON ; CHARSET=UTF-8',
    'application/json;charset=UTF-8',
  ]) {
    if (!isGood(await saidTo('look', {type, text: LOOK}), rightAnswer('look'))) wrong.push(type);
  }
  assert.deepEqual(wrong, []);
});

test('a body has an end: 262144 bytes are read, and one more is lost', async () => {
  assert.ok(isGood(await saidTo('look', {text: LOOK.padEnd(262144, ' ')}), rightAnswer('look')));
  assert.ok(isLost(await saidTo('look', {text: LOOK.padEnd(262145, ' ')})));
});

test('a body that breaks off, is no right UTF-8, has a name twice or is empty is lost', async () => {
  const noText = Buffer.concat([Buffer.from('{"name":"'), Buffer.from([0xff]), Buffer.from('"}')]);
  assert.ok(isLost(await saidTo('look', {text: LOOK.padEnd(5000, ' '), breakAt: 2})), 'breaks off');
  assert.ok(isLost(await saidTo('look', {bytes: noText})), 'no right UTF-8');
  assert.ok(isLost(await saidTo('look', {text: '{"name":"a","name":"b"}'})), 'a name twice');
  assert.ok(isLost(await saidTo('look', {text: ''})), 'empty');
});

test('after ten seconds an answer that is only half there is lost', async () => {
  const door = testDoor();
  const question = await door.ask('look');
  const said = await answer(question, {
    text: LOOK.padEnd(100000, ' '),
    onPiece: (one: any) => { if (one.pieces === 50) door.waits[0].over(); },
  });
  assert.deepEqual(said, {is: 'lost'});
  assert.equal(question.init.signal.aborted, true);
  assert.deepEqual(door.order, ['wait', 'fetch']);
});

test('a fetcher that throws at once, and one whose promise fails, are lost', async () => {
  const door = testDoor();
  door.tools.fetcher = (address, init) => {
    door.order.push('fetch');
    door.asked.push({address, init});
    throw new TypeError('nobody is there');
  };
  const question: any = await door.ask('look');
  assert.deepEqual(await question.end, {is: 'lost'});
  assert.equal(question.init.signal.aborted, true);
  assert.deepEqual(door.order, ['wait', 'fetch']);
  assert.ok(isLost(await saidTo('look', {network: true})));
});

test('options with any depth in it comes back unchanged', async () => {
  const right = {ticket: TICKET, options: {deep: {list: [1, null, 'x', {more: []}], empty: {}, flag: true}, n: 5}};
  assert.ok(isGood(await saidTo('to-sign-in', {text: JSON.stringify(right)}), right));
});

test('it shows nothing, remembers nothing, never logs, and takes only what stands beside it', async () => {
  const source = readFileSync(new URL('../src/lib/askDoor.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /console\.|localStorage|sessionStorage|indexedDB|\bdocument\b|\bwindow\b/);
  assert.doesNotMatch(source, /node:|require\(|\bfetch\s*\(|process\./);
  const froms = [...source.matchAll(/from\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.deepEqual(froms.sort(), ['./askHome.ts', './home.ts', './strictJson.ts']);
  const seen: any[] = [];
  const before = [console.log, console.error, console.warn, console.info];
  console.log = console.error = console.warn = console.info = (...args: any[]) => { seen.push(args); };
  try {
    for (const example of [{text: '[]'}, {status: 503}, {text: LOOK}]) await saidTo('look', example);
  } finally {
    [console.log, console.error, console.warn, console.info] = before;
  }
  assert.deepEqual(seen, []);
});
