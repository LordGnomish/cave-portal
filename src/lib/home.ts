// What a screen knows about a home, and what it may show. The rules are in contracts/home-2.md.
// There is no network in here, no clock and no timer, and nothing in here throws.
import {strictJson} from './strictJson.ts';

const MOST_QUESTIONS = 16;

// Both in milliseconds. Nobody can set the stopwatch, but on some devices it stands still while they sleep.
export type Time = {stopwatch: number; clock: number};
// What came back: the status, the type in the header and the bytes. Or a problem.
export type Answer = {status?: number; type?: string; bytes?: Uint8Array; problem?: 'network' | 'timeout' | 'redirect'};
type No = 'signed_out' | 'not_allowed';
type Values = Record<string, boolean | number | string | null>;
type Place = {id: string; room: string; kind: string};
type Thing = Place & {age: number | null; holds: number | null; values: Values | null; why: string | null};
export type Names = {rooms: {id: string; name: string}[]; things: (Place & {name: string; can: Values})[]};
type Stands = 'new' | 'old' | 'unknown' | 'strange';
export type ShownThing = Place & {stands: Stands; age: number | null; values: Values | null; why: string | null};
export type Shown = {state: 'nothing' | 'good' | 'lost' | No; things: ShownThing[]};

// One for each session, and for one room or for the whole home, which is null.
export class HomeClient {
  readonly site: string;
  readonly room: string | null;
  #no: No | null = null;
  // Every question without an end, also the ones that were given up. At most one of them is open.
  #asked = new Map<string, Time>();
  #open: string | null = null;
  // The last answer that was taken, when its question went out, and how long ago that is.
  #last: {things: Thing[]; sent: Time; gone: number} | null = null;
  #isLost = false;

  constructor(site: string, room: string | null) {
    this.site = site;
    this.room = room;
  }

  // After a no this client is of no use any more. Whoever signs in again begins with a new one.
  get isOver(): boolean { return this.#no !== null; }
  // If the answer to the open question is still waited for.
  get isAsking(): boolean { return this.#open !== null; }

  // False means that this question must not go out. With an old word an old answer would fit it.
  asks(word: string, time: Time): boolean {
    if (this.isOver || this.#asked.size >= MOST_QUESTIONS || this.#asked.has(word)) return false;
    this.#asked.set(word, {...time});
    this.#open = word;
    return true;
  }

  // Somebody wants to ask anew. The values of the open question do not count then, and nothing else changes.
  givesUp(): void { this.#open = null; }

  // The page was hidden, or the device slept. Nobody knows for sure how long.
  wasAway(): void {
    this.givesUp();
    this.#isLost = true;
  }

  hears(word: string, answer: Answer): void {
    const sent = this.#asked.get(word);
    if (!sent) return;
    this.#asked.delete(word);
    const {no, value} = judged(answer);
    if (no) this.#ends(no);
    if (this.#open !== word) return;
    this.#open = null;
    const isTaken = areValues(value, this.site, this.room, word);
    if (isTaken) this.#last = {things: value.things, sent, gone: 0};
    this.#isLost = !isTaken;
  }

  // Names do not get old, so watchHome.ts keeps them. Null means that there are no new ones.
  hearsNames(word: string, answer: Answer): Names | null {
    const {no, value} = judged(answer);
    if (no) this.#ends(no);
    return !this.isOver && areNames(value, this.site, word) ? value : null;
  }

  shows(time: Time): Shown {
    const last = this.#last;
    if (!last) return {state: this.#no ?? 'nothing', things: []};
    // This never gets shorter. So what is old stays old, whatever somebody does to the clock.
    last.gone = Math.max(last.gone, time.stopwatch - last.sent.stopwatch, time.clock - last.sent.clock);
    const things = last.things.map((thing) => shown(thing, last.gone, this.#isLost));
    return {state: this.#isLost ? 'lost' : 'good', things};
  }

  // A no is about the session and not about one question. The first one stays, and nothing counts after it.
  #ends(no: No): void {
    this.#no ??= no;
    this.#open = null;
    this.#last = null;
  }
}

function shown({id, room, kind, age, holds, values, why}: Thing, gone: number, isLost: boolean): ShownThing {
  const known = KINDS.get(kind);
  if (!known) return {id, room, kind, stands: 'strange', age: null, values: null, why: null};
  const said = Object.fromEntries(Object.keys(known).map((name) => [name, values?.[name] ?? null]));
  if (!saysSomething(said)) return {id, room, kind, stands: 'unknown', age: null, values: null, why};
  const old = 1000 * age! + gone; // where there is a value, there are an age and a time too
  const isNew = !isLost && why === null && old < 1000 * holds!;
  return {id, room, kind, stands: isNew ? 'new' : 'old', age: Math.floor(old / 1000), values: said, why};
}

// The name of a thing and of its room. Both are null when the names know something else under this id.
export function called(names: Names | null, {id, room, kind}: Place): {name: string | null; room: string | null} {
  const thing = names?.things.find((one) => one.id === id && one.room === room && one.kind === kind);
  const place = names?.rooms.find((one) => one.id === thing?.room);
  return {name: thing?.name ?? null, room: place?.name ?? null};
}

// What is the same for values and for names: it is a no, or there is a value to look at, or neither.
export function judged({status, type = '', bytes, problem}: Answer): {no?: No; value?: unknown} {
  const plainType = type.split(';')[0].trim().toLowerCase();
  if (status === 403) return {no: 'not_allowed'};
  const isPage = status === 200 && plainType === 'text/html';
  if (status === 401 || problem === 'redirect' || isPage) return {no: 'signed_out'};
  if (status !== 200 || plainType !== 'application/json' || !bytes) return {};
  const read = strictJson(bytes);
  return read.ok ? {value: read.value} : {};
}

// From here on stand the forms of the contract. A rule may get anything, and says if it is right.
type Rule = (value: any) => boolean;
const text = (pattern: RegExp): Rule => (value) => typeof value === 'string' && pattern.test(value);
const number = (least: number, most: number): Rule => (one) => typeof one === 'number' && one >= least && one <= most;
const whole = (least: number, most: number): Rule => (value) => Number.isInteger(value) && number(least, most)(value);
export const isObject: Rule = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
export const isId = text(/^[a-z0-9][a-z0-9._-]{0,63}$/);
const isWord = text(/^[a-z]{1,32}$/);
const isField = text(/^[a-z][a-z0-9_]{0,31}$/);
// Signs that nobody can see. Two are allowed: the ordinary space, and what only changes the sign before it.
const hasUnseen = text(/(?![ \p{VS}])[\p{Cc}\p{Z}\p{DI}]/u);
const signsIn = (value: string) => [...value].length; // as Unicode counts them, and not as JavaScript does
const isPlace: Rule = ({id, room, kind}) => isId(id) && isId(room) && isWord(kind);
const saysSomething = (values: Values) => Object.values(values).some((value) => value !== null);

// The kinds that this client knows. This is a Map, because an object would also know the kind "constructor".
const KINDS = new Map<string, Record<string, Rule>>([
  ['lamp', {on: (value) => typeof value === 'boolean', brightness: number(0, 100)}],
  ['air', {temperature: number(-60, 100), humidity: number(0, 100), co2: number(0, 20000)}],
]);

function areValues(answer: any, site: string, room: string | null, word: string): answer is {things: Thing[]} {
  return isAnswer(answer, site, word, 'room', 'things') && answer.room === room
    && isList(answer.things, 256, (thing) => isThing(thing) && (room === null || thing.room === room));
}

function areNames(answer: any, site: string, word: string): answer is Names {
  return isAnswer(answer, site, word, 'rooms', 'things')
    && isList(answer.rooms, 64, (room) => hasOnly(room, 'id', 'name') && isId(room.id) && isName(room.name))
    && isList(answer.things, 256, isNamedThing)
    && answer.things.every((thing: Place) => answer.rooms.some((room: Place) => room.id === thing.room));
}

function isAnswer(answer: any, site: string, word: string, ...more: string[]): boolean {
  return hasOnly(answer, 'contract', 'site', 'ask', ...more)
    && answer.contract === 'cave-home-2' && answer.site === site && answer.ask === word;
}

function isThing(thing: any): boolean {
  if (!hasOnly(thing, 'id', 'room', 'kind', 'age', 'holds', 'values', 'why') || !isPlace(thing)) return false;
  const {kind, age, holds, values, why} = thing;
  if (why !== null && !isWord(why)) return false;
  if (values === null) return age === null && holds === null && why !== null;
  return whole(0, 1000000000)(age) && whole(1, 86400)(holds) && isPlain(values) && saysSomething(values)
    && Object.entries(KINDS.get(kind) ?? {}).every(([name, rule]) => values[name] === null || rule(values[name]));
}

function isNamedThing(thing: any): boolean {
  if (!hasOnly(thing, 'id', 'room', 'kind', 'name', 'can') || !isPlace(thing)) return false;
  if (!isName(thing.name) || !isPlain(thing.can)) return false;
  const dims = [thing.can.dim_from, thing.can.dim_step];
  return thing.kind !== 'lamp' || dims.every((one) => one === null) || dims.every((one) => number(0, 100)(one) && one > 0);
}

// Single values and not too many: no list, no object, no long text.
function isPlain(values: any): boolean {
  const isSingle: Rule = (one) => typeof one === 'string' ? signsIn(one) <= 64 : one === null || typeof one !== 'object';
  return isObject(values) && Object.keys(values).length <= 32
    && Object.entries(values).every(([name, value]) => isField(name) && isSingle(value));
}

export function isName(value: any): boolean {
  return typeof value === 'string' && value !== '' && value === value.trim()
    && !hasUnseen(value) && signsIn(value) <= 60;
}

function isList(list: any, most: number, rule: Rule): boolean {
  return Array.isArray(list) && list.length <= most && list.every(rule)
    && new Set(list.map(({id}) => id)).size === list.length;
}

export function hasOnly(value: any, ...names: string[]): boolean {
  return isObject(value) && Object.keys(value).length === names.length && names.every((name) => Object.hasOwn(value, name));
}
