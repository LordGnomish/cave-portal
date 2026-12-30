import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {getIn} from '../src/lib/getIn.ts';
import type {Device, GetInTools, Shown, Why} from '../src/lib/getIn.ts';
import type {Said} from '../src/lib/askDoor.ts';

// The words that must never stand in a page that is shown.
const LINK = 'the-link-secret-0123456789';
const TICKET = 'the-ticket-secret-abcdefghijklmnopqrst';
const OPTIONS = {challenge: 'the-options-secret'};
const SIGNED = {signed: 'the-signed-secret'};
const MADE = {made: 'the-made-secret'};
const NAME = 'Anna';
const DIGITS = '123456';
const SECRETS = [LINK, TICKET, 'the-options-secret', 'the-signed-secret', 'the-made-secret'];

// The pages.
const busy: Shown = {page: 'busy'};
const start: Shown = {page: 'start'};
const inPage: Shown = {page: 'in'};
const accepted: Shown = {page: 'accepted'};
const namePage: Shown = {page: 'name'};
const ready = (name: string): Shown => ({page: 'ready', name});
const compare = (digits: string): Shown => ({page: 'compare', digits});
const noPage = (why: Why, again: boolean): Shown => ({page: 'no', why, again});

// Answers, and the steps of the list: what is asked next, and what comes back for it.
const good = (value: unknown): Said<unknown> => ({is: 'good', value});
const no = (status: 400 | 401 | 403 | 503): Said<unknown> => ({is: 'no', status});
const LOST: Said<unknown> = {is: 'lost'};
const BAD: Record<string, Said<unknown>> = {400: no(400), 401: no(401), 403: no(403), 503: no(503), lost: LOST};

type Step =
  | {kind: 'ask'; name: string; answer?: Said<unknown>; error?: unknown; never?: true}
  | {kind: 'device'; op: 'can'; yes?: boolean; error?: unknown; never?: true}
  | {kind: 'device'; op: 'sign' | 'make'; value?: unknown; error?: unknown; never?: true}
  | {kind: 'pause'; ms: number; never?: true};
type Move = Step | {press: string | null; twice?: boolean} | {stop: true};

const askBad = (name: string, answer: Said<unknown>): Step => ({kind: 'ask', name, answer});
const canYes: Step = {kind: 'device', op: 'can', yes: true};
const canNo: Step = {kind: 'device', op: 'can', yes: false};
const canDown: Step = {kind: 'device', op: 'can', error: new Error('no device')};
const look = (name: string | null): Step => ({kind: 'ask', name: 'look', answer: good({name})});
const ticket = (name: 'to-sign-in' | 'to-bring'): Step => ({kind: 'ask', name, answer: good({ticket: TICKET,
  options: OPTIONS})});
const signInGood: Step = {kind: 'ask', name: 'sign-in', answer: good({})};
const bringDigits: Step = {kind: 'ask', name: 'bring', answer: good({digits: DIGITS})};
const bringNull: Step = {kind: 'ask', name: 'bring', answer: good({digits: null})};
const signOk: Step = {kind: 'device', op: 'sign', value: SIGNED};
const makeOk: Step = {kind: 'device', op: 'make', value: MADE};
const pause: Step = {kind: 'pause', ms: 2000};
const waitTrue: Step = {kind: 'ask', name: 'wait', answer: good({digits: null, accepted: true})};
const compared: Step = {kind: 'ask', name: 'wait', answer: good({digits: DIGITS, accepted: true})};
const waitFalse: Step = {kind: 'ask', name: 'wait', answer: good({digits: DIGITS, accepted: false})};
const press: Move = {press: null};

// One event of the play: a page, a question, a device call or a pause, in their order.
type Event =
  | {kind: 'page'; shown: Shown}
  | {kind: 'ask'; name: string; body: unknown}
  | {kind: 'device'; op: string; options?: object}
  | {kind: 'pause'; ms: number};

// Plays the house, the device and the pauses for one way. Every call of the module takes the next step of the
// list; a call with an empty list waits until the runner feeds it one. Every question, page and pause is written down.
function play(word: string, link: string | null, tellThrows = false, pressesOn = '') {
  const events: Event[] = [];
  const pages: Shown[] = [];
  const signals: AbortSignal[] = [];
  let equalTwice = false;
  const queued: Step[] = [];
  const waiting: ((step: Step) => void)[] = [];
  const take = (): Promise<Step> => {
    const step = queued.shift();
    if (step) return Promise.resolve(step);
    return new Promise((resolve) => waiting.push(resolve));
  };
  const ask = async (name: string, body: object): Promise<Said<unknown>> => {
    events.push({kind: 'ask', name, body});
    const step = await take();
    assert.ok(step.kind === 'ask' && step.name === name,
      `${word}: the house was asked ${name}, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise(() => {});
    if (step.error) throw step.error;
    return step.answer as Said<unknown>;
  };
  const takesPart = async (op: 'sign' | 'make', options: object, signal: AbortSignal): Promise<object> => {
    events.push({kind: 'device', op, options});
    signals.push(signal);
    const step = await take();
    assert.ok(step.kind === 'device' && step.op === op, `${word}: ${op}, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise<object>(() => {});
    if (step.error) throw step.error;
    return step.value as object;
  };
  const device: Device = {
    can: async () => {
      events.push({kind: 'device', op: 'can'});
      const step = await take();
      assert.ok(step.kind === 'device' && step.op === 'can',
        `${word}: can(), but the list says ${JSON.stringify(step)}`);
      if (step.never) return new Promise<boolean>(() => {});
      if (step.error) throw step.error;
      return step.yes ?? false;
    },
    sign: (options, signal) => takesPart('sign', options, signal),
    make: (options, signal) => takesPart('make', options, signal),
  };
  const wait = async (milliseconds: number): Promise<unknown> => {
    events.push({kind: 'pause', ms: milliseconds});
    const step = await take();
    assert.ok(step.kind === 'pause' && step.ms === milliseconds,
      `${word}: a pause of ${milliseconds}, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise(() => {});
    return undefined;
  };
  const tell = (shown: Shown): void => {
    if (isDeepStrictEqual(shown, pages.at(-1))) equalTwice = true;
    pages.push(shown);
    events.push({kind: 'page', shown});
    if (shown.page === pressesOn) handle.press();
    if (tellThrows) throw new Error('the page has a problem');
  };
  const tools: GetInTools = {ask: ask as GetInTools['ask'], device, wait};
  const handle = getIn(link, tools, tell);
  return {
    word, events, pages, signals,
    feed: (step: Step) => {
      const resolve = waiting.shift();
      if (resolve) resolve(step);
      else queued.push(step);
    },
    settle: async () => {
      for (let turn = 0; turn < 5; turn += 1) await new Promise((done) => setImmediate(done));
    },
    press: (name?: string) => handle.press(name),
    stop: () => handle.stop(),
    askNames: () => events.filter((event) => event.kind === 'ask').map((event) => event.name),
    askLog: () => events.filter((event) => event.kind === 'ask').map(({name, body}) => [name, body]),
    calls: (op: string) => events.filter((event) => event.kind === 'device' && event.op === op).length,
    secrets: () => SECRETS.filter((secret) => JSON.stringify(pages).includes(secret)),
    equalTwice: () => equalTwice,
  };
}
type Rig = ReturnType<typeof play>;

// A way: a word for it, what the test does and what comes back in order, and the one list of pages it must show.
type Way = {
  word: string;
  link?: string | null;
  drive: Move[];
  pages: Shown[];
  asks?: string[];
  askLog?: [string, unknown][];
  tellThrows?: boolean;
  pressesOn?: string; // a press from inside of tell, on this page
  check?: (rig: Rig) => void;
};

const WAYS: Way[] = [];
const way = (one: Way): void => { WAYS.push(one); };
// Parts of many ways: the page after a link and its press, signing in, and making a key that needs no digits.
const withLink: Move[] = [canYes, look(NAME), press];
const signs: Move[] = [ticket('to-sign-in'), signOk, signInGood];
const brings: Move[] = [ticket('to-bring'), makeOk, bringNull];
const toCompare: Move[] = [...withLink, ticket('to-bring'), makeOk, bringDigits];
const toComparePages: Shown[] = [busy, ready(NAME), busy, compare(DIGITS)];

// 1. Every way from the first page to the last one.
way({
  word: 'signing in without a link: busy, start, busy, in',
  drive: [canYes, press, ...signs],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
  askLog: [['to-sign-in', {}], ['sign-in', {ticket: TICKET, signed: SIGNED}]],
  check: (rig) => {
    const signs = rig.events.flatMap((event) => event.kind === 'device' && event.op === 'sign' ? [event.options] : []);
    assert.deepEqual(signs, [OPTIONS], rig.word);
  },
});
way({
  word: 'the very first person says his name himself: busy, name, busy, accepted, busy, in',
  link: LINK,
  drive: [canYes, look(null), {press: NAME}, ...brings, press, ...signs],
  pages: [busy, namePage, busy, accepted, busy, inPage],
  asks: ['look', 'to-bring', 'bring', 'to-sign-in', 'sign-in'],
  askLog: [
    ['look', {link: LINK}],
    ['to-bring', {link: LINK, name: NAME}],
    ['bring', {link: LINK, ticket: TICKET, made: MADE}],
    ['to-sign-in', {}],
    ['sign-in', {ticket: TICKET, signed: SIGNED}],
  ],
  check: (rig) => {
    assert.equal(rig.signals.length, 2, rig.word);
    assert.ok(rig.signals[0] === rig.signals[1], `${rig.word}: the device gets the same signal each time`);
  },
});
way({
  word: 'a new device with digits: busy, ready, busy, compare, accepted, busy, in',
  link: LINK,
  drive: [...withLink, ticket('to-bring'), makeOk, bringDigits, pause, compared, press, ...signs],
  pages: [busy, ready(NAME), busy, compare(DIGITS), accepted, busy, inPage],
  asks: ['look', 'to-bring', 'bring', 'wait', 'to-sign-in', 'sign-in'],
  askLog: [
    ['look', {link: LINK}],
    ['to-bring', {link: LINK, name: null}],
    ['bring', {link: LINK, ticket: TICKET, made: MADE}],
    ['wait', {link: LINK}],
    ['to-sign-in', {}],
    ['sign-in', {ticket: TICKET, signed: SIGNED}],
  ],
});

// 2. Each question with each answer that is not good, and what a press there asks next.
for (const [kind, answer] of Object.entries(BAD)) {
  const dead = kind === '400' || kind === '403';
  way({
    word: `look answers ${kind} with a link: ${dead ? 'dead-link, a press is nothing' : 'lost, a press asks'}`,
    link: LINK,
    drive: dead ? [canYes, askBad('look', answer), press] : [canYes, askBad('look', answer), press, look(NAME)],
    pages: dead ? [busy, noPage('dead-link', false)] : [busy, noPage('lost', true), busy, ready(NAME)],
    asks: dead ? ['look'] : ['look', 'look'],
  });
}
for (const [kind, answer] of Object.entries(BAD)) {
  way({
    word: `to-sign-in answers ${kind} without a link: lost, and a press asks to-sign-in again`,
    drive: [canYes, press, askBad('to-sign-in', answer), press, ...signs],
    pages: [busy, start, busy, noPage('lost', true), busy, inPage],
    asks: ['to-sign-in', 'to-sign-in', 'sign-in'],
  });
}
for (const [kind, answer] of Object.entries(BAD)) {
  const why: Why = kind === '401' ? 'refused' : 'lost';
  way({
    word: `sign-in answers ${kind} without a link: ${why}, and a press begins with to-sign-in again`,
    drive: [canYes, press, ticket('to-sign-in'), signOk, askBad('sign-in', answer), press, ...signs],
    pages: [busy, start, busy, noPage(why, true), busy, inPage],
    asks: ['to-sign-in', 'sign-in', 'to-sign-in', 'sign-in'],
  });
}
{
  const head: Move[] = [
    ...withLink, ...brings,
    press, ticket('to-sign-in'), signOk, askBad('sign-in', no(401)),
  ];
  const before = [busy, ready(NAME), busy, accepted, busy];
  const asks = ['look', 'to-bring', 'bring', 'to-sign-in', 'sign-in', 'wait'];
  way({
    word: 'a 401 to sign-in with a link asks wait once: a good answer makes refused',
    link: LINK, drive: [...head, waitTrue],
    pages: [...before, noPage('refused', true)], asks,
  });
  way({
    word: 'a 401 to sign-in with a link asks wait once: 403 makes dead-link',
    link: LINK, drive: [...head, askBad('wait', no(403))],
    pages: [...before, noPage('dead-link', false)], asks,
  });
  way({
    word: 'a 401 to sign-in with a link asks wait once: lost makes lost',
    link: LINK, drive: [...head, askBad('wait', LOST)],
    pages: [...before, noPage('lost', true)], asks,
  });
}
for (const [kind, answer] of Object.entries(BAD)) {
  const dead = kind === '403';
  way({
    word: `to-bring answers ${kind}: ${dead ? 'dead-link, a press is nothing' : 'lost, a press asks to-bring again'}`,
    link: LINK,
    drive: dead
      ? [...withLink, askBad('to-bring', answer), press]
      : [...withLink, askBad('to-bring', answer), press, ...brings],
    pages: dead
      ? [busy, ready(NAME), busy, noPage('dead-link', false)]
      : [busy, ready(NAME), busy, noPage('lost', true), busy, accepted],
    asks: dead ? ['look', 'to-bring'] : ['look', 'to-bring', 'to-bring', 'bring'],
    askLog: dead ? undefined : [
      ['look', {link: LINK}],
      ['to-bring', {link: LINK, name: null}],
      ['to-bring', {link: LINK, name: null}],
      ['bring', {link: LINK, ticket: TICKET, made: MADE}],
    ],
  });
}
for (const [kind, answer] of Object.entries(BAD)) {
  way({
    word: `bring answers ${kind} with a link: wait is asked, and a good wait leads to accepted`,
    link: LINK,
    drive: [...withLink, ticket('to-bring'), makeOk, askBad('bring', answer), waitTrue],
    pages: [busy, ready(NAME), busy, accepted],
    asks: ['look', 'to-bring', 'bring', 'wait'],
  });
}
way({
  word: 'a lost bring although the house has it: compare with the digits of wait',
  link: LINK,
  drive: [...withLink, ticket('to-bring'), makeOk, askBad('bring', LOST),
    {kind: 'ask', name: 'wait', answer: good({digits: '654321', accepted: false})}],
  pages: [busy, ready(NAME), busy, compare('654321')],
  asks: ['look', 'to-bring', 'bring', 'wait'],
});
way({
  word: 'a lost bring, and a wait without a yes and without digits: lost, because nobody could compare them',
  link: LINK,
  drive: [...withLink, ticket('to-bring'), makeOk, askBad('bring', LOST),
    {kind: 'ask', name: 'wait', answer: good({digits: null, accepted: false})}],
  pages: [busy, ready(NAME), busy, noPage('lost', true)],
  asks: ['look', 'to-bring', 'bring', 'wait'],
});
way({
  word: 'the very first person with a lost bring: a good wait leads to accepted',
  link: LINK,
  drive: [canYes, look(null), {press: NAME}, ticket('to-bring'), makeOk, askBad('bring', LOST), waitTrue],
  pages: [busy, namePage, busy, accepted],
  asks: ['look', 'to-bring', 'bring', 'wait'],
});
for (const [kind, answer] of Object.entries(BAD)) {
  const retry = kind === 'lost';
  way({
    word: `wait answers ${kind} after a lost bring: look is asked, and a good look makes refused`,
    link: LINK,
    drive: [...withLink, ticket('to-bring'), makeOk, askBad('bring', LOST), askBad('wait', answer), look(NAME),
      ...(retry ? [press, ...brings] : [])],
    pages: retry
      ? [busy, ready(NAME), busy, noPage('refused', true), busy, accepted]
      : [busy, ready(NAME), busy, noPage('refused', true)],
    asks: retry
      ? ['look', 'to-bring', 'bring', 'wait', 'look', 'to-bring', 'bring']
      : ['look', 'to-bring', 'bring', 'wait', 'look'],
  });
}
for (const [kind, answer] of [['403', no(403)], ['401', no(401)]] as const) {
  const dead = kind === '403';
  way({
    word: `wait is lost after a lost bring and look answers ${kind}: ${dead ? 'dead-link' : 'lost, a press asks'}`,
    link: LINK,
    drive: [...withLink, ticket('to-bring'), makeOk, askBad('bring', LOST), askBad('wait', LOST),
      askBad('look', answer), press, look(NAME)],
    pages: [busy, ready(NAME), busy,
      ...(dead ? [noPage('dead-link', false)] : [noPage('lost', true), busy, noPage('refused', true)])],
    asks: ['look', 'to-bring', 'bring', 'wait', 'look', ...(dead ? [] : ['look'])],
  });
}

// compare: the pauses and the questions.
way({
  word: 'compare: accepted after three questions, a lost one in between',
  link: LINK,
  drive: [...toCompare, pause, askBad('wait', LOST), pause, waitFalse, pause, compared],
  pages: [...toComparePages, accepted],
  asks: ['look', 'to-bring', 'bring', 'wait', 'wait', 'wait'],
  check: (rig) => assert.deepEqual(
    rig.events.map((event) => event.kind).filter((kind) => kind === 'ask' || kind === 'pause'),
    ['ask', 'ask', 'ask', 'pause', 'ask', 'pause', 'ask', 'pause', 'ask'], rig.word),
});
for (const [kind, answer] of Object.entries(BAD)) {
  const dead = kind === '403';
  way({
    word: dead
      ? 'compare: a 403 to wait is dead-link'
      : `compare: ${kind} to wait changes nothing, and the next question comes after the next pause`,
    link: LINK,
    drive: dead ? [...toCompare, pause, askBad('wait', answer)] : [...toCompare, pause, askBad('wait', answer), pause,
      compared],
    pages: dead ? [...toComparePages, noPage('dead-link', false)] : [...toComparePages, accepted],
    asks: dead ? ['look', 'to-bring', 'bring', 'wait'] : ['look', 'to-bring', 'bring', 'wait', 'wait'],
  });
}
for (const [kind, digits, accepted] of [['no digits', null, false], ['other digits', '654321', false],
  ['a yes to other digits', '654321', true]] as const) {
  way({
    word: `compare: ${kind} from the house end it, because it speaks of another key`,
    link: LINK,
    drive: [...toCompare, pause, {kind: 'ask', name: 'wait', answer: good({digits, accepted})}],
    pages: [...toComparePages, noPage('dead-link', false)],
    asks: ['look', 'to-bring', 'bring', 'wait'],
  });
}
way({
  word: 'compare: seventy questions without a yes make dead-link',
  link: LINK,
  drive: [...toCompare, ...Array.from({length: 70}, () => [pause, waitFalse] as Move[]).flat()],
  pages: [...toComparePages, noPage('dead-link', false)],
  asks: ['look', 'to-bring', 'bring', ...Array.from({length: 70}, () => 'wait')],
});

// 3. The device.
way({
  word: 'a device that cannot makes no-passkeys even with a link, and the house is asked nothing',
  link: LINK, drive: [canNo, press], pages: [busy, noPage('no-passkeys', false)], asks: [],
});
way({
  word: 'a device whose can rejects makes no-passkeys, and the house is asked nothing',
  drive: [canDown, press], pages: [busy, noPage('no-passkeys', false)], asks: [],
});
const deviceSays = (name: string): unknown => Object.assign(new Error('the device says no'), {name});
const deviceFaults: [string, unknown][] = [
  ['NotAllowedError', deviceSays('NotAllowedError')],
  ['InvalidStateError', deviceSays('InvalidStateError')],
  ['an error of another name', deviceSays('HierarchyRequestError')],
  ['a text', 'the device says no'],
];
for (const [kind, error] of deviceFaults) {
  way({
    word: `the device rejects signing in with ${kind}: stopped, and a press asks to-sign-in again`,
    drive: [canYes, press, ticket('to-sign-in'), {kind: 'device', op: 'sign', error}, press, ...signs],
    pages: [busy, start, busy, noPage('stopped', true), busy, inPage],
    asks: ['to-sign-in', 'to-sign-in', 'sign-in'],
  });
}
for (const [kind, error] of deviceFaults) {
  const known = kind === 'InvalidStateError';
  way({
    word: `the device rejects making a key with ${kind}: ${known ? 'known' : 'stopped, a press asks to-bring again'}`,
    link: LINK,
    drive: known
      ? [...withLink, ticket('to-bring'), {kind: 'device', op: 'make', error}, press]
      : [...withLink, ticket('to-bring'), {kind: 'device', op: 'make', error}, press,
        ...brings],
    pages: known
      ? [busy, ready(NAME), busy, noPage('known', false)]
      : [busy, ready(NAME), busy, noPage('stopped', true), busy, accepted],
    asks: known ? ['look', 'to-bring'] : ['look', 'to-bring', 'to-bring', 'bring'],
  });
}

// 4. The typed name.
for (const [kind, typed] of [['empty', ''], ['too long', 'A'.repeat(61)], ['with a space at its end', `${NAME} `],
  ['none', null]] as const) {
  way({
    word: `a typed name that is ${kind} keeps the name page: no page, no question`,
    link: LINK, drive: [canYes, look(null), {press: typed}], pages: [busy, namePage], asks: ['look'],
  });
}
way({
  word: 'a right name goes out with to-bring',
  link: LINK,
  drive: [canYes, look(null), {press: NAME}, ...brings],
  pages: [busy, namePage, busy, accepted],
  asks: ['look', 'to-bring', 'bring'],
  askLog: [
    ['look', {link: LINK}],
    ['to-bring', {link: LINK, name: NAME}],
    ['bring', {link: LINK, ticket: TICKET, made: MADE}],
  ],
});
way({
  word: 'a press on stopped after to-bring asks to-bring again with the same name',
  link: LINK,
  drive: [canYes, look(null), {press: NAME}, ticket('to-bring'), {kind: 'device', op: 'make',
    error: deviceSays('NotAllowedError')},
    {press: NAME}, ...brings],
  pages: [busy, namePage, busy, noPage('stopped', true), busy, accepted],
  asks: ['look', 'to-bring', 'to-bring', 'bring'],
  askLog: [
    ['look', {link: LINK}],
    ['to-bring', {link: LINK, name: NAME}],
    ['to-bring', {link: LINK, name: NAME}],
    ['bring', {link: LINK, ticket: TICKET, made: MADE}],
  ],
});
way({
  word: 'a name handed in on start does not count',
  drive: [canYes, {press: 'Wrong'}, ...signs],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
  askLog: [['to-sign-in', {}], ['sign-in', {ticket: TICKET, signed: SIGNED}]],
});
way({
  word: 'a name handed in on ready does not count either',
  link: LINK,
  drive: [canYes, look(NAME), {press: 'Wrong'}, ...brings],
  pages: [busy, ready(NAME), busy, accepted],
  asks: ['look', 'to-bring', 'bring'],
  askLog: [
    ['look', {link: LINK}],
    ['to-bring', {link: LINK, name: null}],
    ['bring', {link: LINK, ticket: TICKET, made: MADE}],
  ],
});

// 5. The presses that count and the ones that do not.
way({
  word: 'two quick presses: only the first one counts',
  drive: [canYes, {press: null, twice: true}, ...signs],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
});
way({word: 'a press on busy is nothing', drive: [press, canYes], pages: [busy, start], asks: []});
way({
  word: 'a press on in is nothing',
  drive: [canYes, press, ...signs, press],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
});
way({
  word: 'a press on compare is nothing',
  link: LINK,
  drive: [...toCompare, press, pause, compared],
  pages: [...toComparePages, accepted],
  asks: ['look', 'to-bring', 'bring', 'wait'],
});
way({
  word: 'a press from inside of tell counts',
  drive: [canYes, ...signs],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
  pressesOn: 'start',
});

// 6. stop ends everything.
way({
  word: 'stop before the device answers: nothing is shown or asked any more',
  drive: [{stop: true}, canYes, press], pages: [busy], asks: [],
});
way({
  word: 'stop while to-sign-in is on its way: the late answer changes nothing',
  drive: [canYes, press, {stop: true}, ...signs, press],
  pages: [busy, start, busy],
  asks: ['to-sign-in'],
  check: (rig) => assert.equal(rig.calls('sign'), 0, rig.word),
});
way({
  word: 'stop while the device is signing: the signal is aborted, a second stop and a press are nothing',
  drive: [canYes, press, ticket('to-sign-in'), {kind: 'device', op: 'sign', never: true}, {stop: true}, {stop: true},
    press],
  pages: [busy, start, busy],
  asks: ['to-sign-in'],
  check: (rig) => {
    assert.equal(rig.signals.length, 1, rig.word);
    assert.equal(rig.signals[0].aborted, true, `${rig.word}: the signal is aborted`);
  },
});
way({
  word: 'stop after sign-in was asked but before it is answered: the late answer changes nothing',
  drive: [canYes, press, ticket('to-sign-in'), signOk, {stop: true}, signInGood],
  pages: [busy, start, busy],
  asks: ['to-sign-in', 'sign-in'],
});
way({
  word: 'stop in the pause of compare: no wait is asked any more and the signal is aborted',
  link: LINK,
  drive: [...toCompare, {kind: 'pause', ms: 2000, never: true}, {stop: true}, pause, compared],
  pages: [...toComparePages],
  asks: ['look', 'to-bring', 'bring'],
  check: (rig) => assert.equal(rig.signals[0].aborted, true, `${rig.word}: the signal is aborted`),
});
way({
  word: 'stop after a wait in compare was answered: no pause and no question come any more',
  link: LINK,
  drive: [...toCompare, pause, waitFalse, {stop: true}, pause, compared],
  pages: [...toComparePages],
  asks: ['look', 'to-bring', 'bring', 'wait'],
});

// 7. Nothing throws or rejects to the outside.
way({
  word: 'a tell that throws changes nothing',
  drive: [canYes, press, ...signs],
  pages: [busy, start, busy, inPage],
  asks: ['to-sign-in', 'sign-in'],
  tellThrows: true,
});
way({
  word: 'an ask that rejects is lost, and a press asks again',
  drive: [canYes, press, {kind: 'ask', name: 'to-sign-in', error: new Error('the house is down')}, press, ...signs],
  pages: [busy, start, busy, noPage('lost', true), busy, inPage],
  asks: ['to-sign-in', 'to-sign-in', 'sign-in'],
});

// Every way runs on its own, and every message names the way.
for (const one of WAYS) {
  test(one.word, async () => {
    const rig = play(one.word, one.link ?? null, one.tellThrows, one.pressesOn);
    assert.deepEqual(rig.pages, [busy], `${one.word}: busy before getIn returns`);
    for (const move of one.drive) {
      if ('press' in move) {
        rig.press(move.press ?? undefined);
        if (move.twice) rig.press(move.press ?? undefined);
      } else if ('stop' in move) rig.stop();
      else rig.feed(move);
      await rig.settle();
    }
    await rig.settle();
    const seen = rig.events.length;
    await rig.settle();
    assert.equal(rig.events.length, seen, `${one.word}: nothing goes on by itself`);
    assert.deepEqual(rig.pages, one.pages, one.word);
    if (one.asks) assert.deepEqual(rig.askNames(), one.asks, one.word);
    if (one.askLog) assert.deepEqual(rig.askLog(), one.askLog, one.word);
    assert.equal(rig.calls('can'), 1, `${one.word}: the device is asked can once`);
    assert.equal(rig.equalTwice(), false, `${one.word}: no page twice in a row`);
    assert.deepEqual(rig.secrets(), [], `${one.word}: no link, ticket or device word stands in a page`);
    if (one.check) one.check(rig);
  });
}
