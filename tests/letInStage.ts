// The stage for the ways of the owner: it plays the house, the device, the pauses and the clock. letIn.test.ts and
// letInLinks.test.ts have the ways.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {letIn} from '../src/lib/letIn.ts';
import type {LetInTools, NewLink, Seen, Trouble, Wish} from '../src/lib/letIn.ts';
import type {Device} from '../src/lib/getIn.ts';
import type {DoorPerson, Me, Said, Waits} from '../src/lib/askDoor.ts';

// Words that must never stand in a page that is shown.
export const TICKET = 't'.repeat(43);
export const OPTIONS = {challenge: 'the-options-secret'};
export const SIGNED = {signed: 'the-signed-secret'};
export const SECRETS = [TICKET, 'the-options-secret', 'the-signed-secret'];
// The link of an invite does stand in the page, but only in link.
export const LINK = 'l'.repeat(43);
export const LINK2 = 'm'.repeat(43);
export const SESS1 = 'a'.repeat(64);
export const SESS2 = 'c'.repeat(64);
export const SESS_GHOST = 'b'.repeat(64);
export const DIGITS = '123456';

// Answers of the house, and the steps of a way.
export const good = (value: unknown): Said<unknown> => ({is: 'good', value});
export const no = (status: 400 | 401 | 403 | 503): Said<unknown> => ({is: 'no', status});
export const LOST: Said<unknown> = {is: 'lost'};
export const BAD: Record<string, Said<unknown>> = {400: no(400), 401: no(401), 403: no(403), 503: no(503), lost: LOST};

export type Step = {kind: 'ask'; name: string; answer?: Said<unknown>; error?: unknown; never?: true}
  | {kind: 'device'; op: 'sign'; value?: unknown; error?: unknown; never?: true}
  | {kind: 'pause'; ms: number; never?: true};
export type Move = {feed: Step} | {press: Wish} | {stop: true} | {advance: number};

export const askS = (name: string, answer: Said<unknown>): Step => ({kind: 'ask', name, answer});
export const errS = (name: string, error: unknown): Step => ({kind: 'ask', name, error});
export const neverS = (name: string): Step => ({kind: 'ask', name, never: true});
export const signOk: Step = {kind: 'device', op: 'sign', value: SIGNED};
export const signErr: Step = {kind: 'device', op: 'sign', error: new Error('the device says no')};
export const signText: Step = {kind: 'device', op: 'sign', error: 'the device says no'};
export const signNever: Step = {kind: 'device', op: 'sign', never: true};
export const pauseS: Step = {kind: 'pause', ms: 2000};
export const pauseNever: Step = {kind: 'pause', ms: 2000, never: true};
export const meS = (me: Me): Step => askS('me', good(me));
export const peopleS = (people: DoorPerson[]): Step => askS('people', good({people}));
export const toYesS: Step = askS('to-yes', good({ticket: TICKET, options: OPTIONS}));
export const yesS: Step = askS('yes', good({}));
export const doneS = (name: string): Step => askS(name, good({}));
export const inviteS = (person: string, link: string): Step => askS('invite', good({person, link}));

// Wishes and moves.
export const goOn: Wish = {do: 'go-on'};
export const signOut: Wish = {do: 'sign-out'};
export const inviteW = (person: string | null, name: string): Wish => ({do: 'invite', person, name});
export const acceptW = (person: string, digits: string): Wish => ({do: 'accept', person, digits});
export const refuseW = (person: string): Wish => ({do: 'refuse', person});
export const takeKeyW = (person: string, key: string): Wish => ({do: 'take-key', person, key});
export const endW = (session: string): Wish => ({do: 'end', session});
export const feed = (step: Step): Move => ({feed: step});
export const press = (wish: Wish): Move => ({press: wish});
export const stopM: Move = {stop: true};
export const adv = (ms: number): Move => ({advance: ms});
export const yesFlow: Move[] = [feed(toYesS), feed(signOk), feed(yesS)];

// People of the home and the pages.
export const meOf = (yes: number, owner = true): Me =>
  ({person: owner ? 'owner1' : 'other1', name: owner ? 'Ola' : 'Ula', owner, yes, new_owner_key: null});
export const ownerP = (): DoorPerson => ({person: 'owner1', name: 'Ola', owner: true, waits: null,
  keys: [{key: 'k1', made: 1, syncs: true}],
  sessions: [{session: SESS1, key: 'k1', began: 1, used: 1, here: true},
    {session: SESS2, key: 'k1', began: 5, used: 2, here: false}]});
export const bobW = (digits: string | null, accepted: boolean): DoorPerson =>
  ({
  person: 'bob01', name: 'Bob', owner: false, waits: {digits, accepted}, keys: [{key: 'key2', made: 2, syncs: false}], sessions: []});
export const bobK = (): DoorPerson => ({person: 'bob01', name: 'Bob', owner: false, waits: null,
  keys: [{key: 'key2', made: 2, syncs: false}], sessions: []});
export const danP = (): DoorPerson =>
  ({person: 'dan01', name: 'Dan', owner: false, waits: null, keys: [], sessions: []});
export const carolP = (waits: Waits | null = null): DoorPerson =>
  ({person: 'carol1', name: 'Carol', owner: false, waits, keys: [], sessions: []});
export const daveP = (): DoorPerson =>
  ({person: 'dave1', name: 'Dave', owner: false, waits: null, keys: [], sessions: []});
export const P_BOBW = (): DoorPerson[] => [ownerP(), bobW(DIGITS, false)];
export const P_QUIET = (): DoorPerson[] => [ownerP(), bobK()];
export const P_CAROL = (): DoorPerson[] => [ownerP(), bobK(), carolP()];
export const P_ALL = (): DoorPerson[] =>
  [ownerP(), bobW(DIGITS, false), carolP({digits: '999999', accepted: true}), danP()];

export const M0 = meOf(0);
export const M240 = meOf(240);
export const M241 = meOf(241);
export const OTHER = meOf(0, false);
export const busy: Seen = {page: 'busy'};
export const out: Seen = {page: 'out'};
export const lost: Seen = {page: 'lost'};
export const selfP = (me: Me): Seen => ({page: 'self', me, works: false, trouble: null});
export const selfW = (me: Me): Seen => ({page: 'self', me, works: true, trouble: null});
export const lockP = (me: Me, works: boolean, trouble: Trouble | null): Seen => ({page: 'locked', me, works, trouble});
export const ppl = (me: Me, people: DoorPerson[], link: NewLink | null, stale: boolean, works: boolean,
  trouble: Trouble | null): Seen => ({page: 'people', me, people, link, stale, works, trouble});

// One event of the play: a page, a question, a device call or a pause, in their order.
export type Event = {kind: 'page'; shown: Seen} | {kind: 'ask'; name: string; body: unknown}
  | {kind: 'device'; op: string; options?: object} | {kind: 'pause'; ms: number};

// Plays the house, the device, the pauses and the clock for one way. Every call of the module takes the next
// step of the list; every question, page, device call and pause is written down in order. The clock stands
// still until a move of the way moves it.
export function play(word: string, tellThrows: boolean, insideTell: Wish | null) {
  const events: Event[] = [];
  const pages: Seen[] = [];
  const snaps: string[] = [];
  const signals: AbortSignal[] = [];
  let twice = false;
  let time = 0;
  const queued: Step[] = [];
  const waiting: ((step: Step) => void)[] = [];
  const take = (): Promise<Step> => {
    const step = queued.shift();
    if (step) return Promise.resolve(step);
    return new Promise<Step>((resolve) => waiting.push(resolve));
  };
  const ask = async (name: string, body: object): Promise<Said<unknown>> => {
    events.push({kind: 'ask', name, body});
    const step = await take();
    assert.ok(step.kind === 'ask' && step.name === name,
      `${word}: the house was asked ${name}, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise<Said<unknown>>(() => {});
    if (step.error) throw step.error;
    return step.answer as Said<unknown>;
  };
  const sign = async (options: object, signal: AbortSignal): Promise<object> => {
    events.push({kind: 'device', op: 'sign', options});
    signals.push(signal);
    const step = await take();
    assert.ok(step.kind === 'device' && step.op === 'sign',
      `${word}: the device was asked to sign, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise<object>(() => {});
    if (step.error) throw step.error;
    return step.value as object;
  };
  const device: Device = {
    can: async () => {
      events.push({kind: 'device', op: 'can'});
      return false;
    },
    make: async () => {
      events.push({kind: 'device', op: 'make'});
      return {};
    },
    sign,
  };
  const wait = async (ms: number): Promise<unknown> => {
    events.push({kind: 'pause', ms});
    const step = await take();
    assert.ok(step.kind === 'pause' && step.ms === ms,
      `${word}: a pause of ${ms}, but the list says ${JSON.stringify(step)}`);
    if (step.never) return new Promise<unknown>(() => {});
    return undefined;
  };
  const tell = (shown: Seen): void => {
    if (isDeepStrictEqual(shown, pages.at(-1))) twice = true;
    pages.push(shown);
    snaps.push(JSON.stringify(shown));
    events.push({kind: 'page', shown});
    if (insideTell && shown.page === 'people' && shown.works) handle.press(insideTell);
    if (tellThrows) throw new Error('the page has a problem');
  };
  const tools: LetInTools = {ask: ask as LetInTools['ask'], device, wait, now: () => time};
  const handle = letIn(tools, tell);
  return {
    word, events, pages, signals,
    feed: (step: Step): void => {
      const resolve = waiting.shift();
      if (resolve) resolve(step);
      else queued.push(step);
    },
    press: (wish: Wish): void => handle.press(wish),
    stop: (): void => handle.stop(),
    advance: (ms: number): void => {
      time += ms;
    },
    settle: async (): Promise<void> => {
      for (let turn = 0; turn < 8; turn += 1) await new Promise((done) => setImmediate(done));
    },
    askNames: (): string[] => events.filter((e) => e.kind === 'ask').map((e) => e.name),
    askLog: (): [string, unknown][] => events.filter((e) => e.kind === 'ask').map((e) => [e.name, e.body]),
    calls: (op: string): number => events.filter((e) => e.kind === 'device' && e.op === op).length,
    signOptions: (): unknown[] => events.filter((e) => e.kind === 'device' && e.op === 'sign')
      .map((e) => (e.kind === 'device' ? e.options : undefined)),
    pauses: (): number => events.filter((e) => e.kind === 'pause').length,
    twice: (): boolean => twice,
    secrets: (): string[] => SECRETS.filter((s) => JSON.stringify(pages).includes(s)),
    linkOnly: (): boolean => pages.filter((p) => JSON.stringify(p).includes(LINK))
      .every((p) => p.page === 'people' && p.link !== null && p.link.link === LINK),
    fresh: (): boolean => pages.every((p, i) => JSON.stringify(p) === snaps[i]),
  };
}
export type Rig = ReturnType<typeof play>;

// A way: a word for it, what the test does, and the one list of pages it must show.
export type Way = {
  word: string;
  drive: Move[];
  pages: Seen[];
  asks?: string[];
  askLog?: [string, unknown][];
  pauses?: number;
  tellThrows?: boolean;
  insideTell?: Wish;
  check?: (rig: Rig) => void;
};
export const WAYS: Way[] = [];
export const way = (one: Way): void => {
  WAYS.push(one);
};

// Every way runs on its own, and every message names the way.
export function playAll(): void {
  for (const one of WAYS) {
    test(one.word, async () => {
      const rig = play(one.word, one.tellThrows ?? false, one.insideTell ?? null);
      assert.deepStrictEqual(rig.pages, [busy], `${one.word}: busy before letIn returns`);
      await rig.settle();
      for (const move of one.drive) {
        if ('feed' in move) rig.feed(move.feed);
        else if ('press' in move) rig.press(move.press);
        else if ('stop' in move) rig.stop();
        else rig.advance(move.advance);
        await rig.settle();
      }
      await rig.settle();
      const count = rig.events.length;
      await rig.settle();
      assert.equal(rig.events.length, count, `${one.word}: nothing goes on by itself`);
      assert.deepStrictEqual(rig.pages, one.pages, one.word);
      if (one.askLog) assert.deepStrictEqual(rig.askLog(), one.askLog, one.word);
      else assert.deepStrictEqual(rig.askNames(), one.asks ?? [], one.word);
      if (one.pauses !== undefined) assert.equal(rig.pauses(), one.pauses, `${one.word}: the pauses`);
      assert.equal(rig.calls('can'), 0, `${one.word}: can is never called`);
      assert.equal(rig.calls('make'), 0, `${one.word}: make is never called`);
      assert.equal(rig.twice(), false, `${one.word}: no page twice in a row with the same JSON text`);
      assert.deepStrictEqual(rig.secrets(), [], `${one.word}: no ticket or device word stands in a page`);
      assert.ok(rig.linkOnly(), `${one.word}: the link stands only in link of the page people`);
      assert.ok(rig.fresh(), `${one.word}: a page that was handed out is not changed afterwards`);
      if (one.check) one.check(rig);
    });
  }
}
