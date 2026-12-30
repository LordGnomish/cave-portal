// Asks the house one of the sixteen questions of its door: signing in, bringing a new device, and what the owner does with
// people and keys. What comes back has exactly the form of the contract cave-door-1, or it is a no, or it is lost.
// Nothing is shown and nothing is kept here, and it never throws.
import {readBody} from './askHome.ts';
import {hasOnly, isId, isName, isObject} from './home.ts';
import {strictJson} from './strictJson.ts';

const ADDRESS = '/api/door/v1/';
const TIME_FOR_ANSWER_MS = 10000;

export type Waits = {digits: string | null; accepted: boolean};
export type DoorKey = {key: string; made: number; syncs: boolean};
export type DoorSession = {session: string; key: string; began: number; used: number; here: boolean};
export type DoorPerson = {
  person: string; name: string; owner: boolean; waits: Waits | null; keys: DoorKey[]; sessions: DoorSession[];
};
export type Me = {person: string; name: string; owner: boolean; yes: number; new_owner_key: number | null};
export type Ticket = {ticket: string; options: object};
export type Done = Record<string, never>;

export type DoorAnswers = {
  'to-sign-in': Ticket;
  'sign-in': Done;
  'sign-out': Done;
  look: {name: string | null};
  'to-bring': Ticket;
  bring: {digits: string | null};
  wait: Waits;
  me: Me;
  'to-yes': Ticket;
  yes: Done;
  people: {people: DoorPerson[]};
  invite: {person: string; link: string};
  accept: Done;
  refuse: Done;
  'take-key': Done;
  end: Done;
};

export type Said<T> = {is: 'good'; value: T} | {is: 'no'; status: 400 | 401 | 403 | 503} | {is: 'lost'};
export type DoorTools = {
  fetcher: (address: string, init: RequestInit) => Promise<Response>;
  wait: (milliseconds: number) => Promise<unknown>;
};

export async function askDoor<N extends keyof DoorAnswers>(
  name: N, body: object, tools: DoorTools,
): Promise<Said<DoorAnswers[N]>> {
  const stopper = new AbortController();
  try {
    const tooLate = tools.wait(TIME_FOR_ANSWER_MS).then((): Said<DoorAnswers[N]> => ({is: 'lost'}));
    const question = readAnswer(name, body, tools.fetcher, stopper.signal);
    return await Promise.race([question, tooLate]);
  } catch {
    return {is: 'lost'};
  } finally {
    stopper.abort(); // whatever is still on its way is not wanted any more
  }
}

async function readAnswer<N extends keyof DoorAnswers>(
  name: N, body: object, fetcher: DoorTools['fetcher'], signal: AbortSignal,
): Promise<Said<DoorAnswers[N]>> {
  const response = await fetcher(ADDRESS + name, {
    method: 'POST',
    headers: {'content-type': 'application/json'},
    body: JSON.stringify(body),
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    signal,
  });
  if (response.type === 'opaqueredirect') return {is: 'lost'};
  const {status} = response;
  if (isNo(status)) return {is: 'no', status};
  if (status !== 200 || !isJson(response)) return {is: 'lost'};
  const read = strictJson(await readBody(response, signal));
  if (!read.ok || !hasForm(name, read.value)) return {is: 'lost'};
  return {is: 'good', value: read.value as DoorAnswers[N]};
}

function isNo(status: number): status is 400 | 401 | 403 | 503 {
  return status === 400 || status === 401 || status === 403 || status === 503;
}

function isJson(response: Response): boolean {
  const type = response.headers.get('content-type') ?? '';
  return type.split(';')[0].trim().toLowerCase() === 'application/json';
}

type Rule = (value: any) => boolean;
const text = (pattern: RegExp): Rule => (value) => typeof value === 'string' && pattern.test(value);
const isTicketText = text(/^[A-Za-z0-9_-]{43}$/);
const isKeyText = text(/^[A-Za-z0-9_-]{2,171}$/);
const isSessionText = text(/^[0-9a-f]{64}$/);
const isDigits: Rule = (value) => value === null || (typeof value === 'string' && /^[0-9]{6}$/.test(value));
const isFlag: Rule = (value) => typeof value === 'boolean';
const isTime: Rule = (value) => Number.isInteger(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
const allDifferent = (values: string[]) => new Set(values).size === values.length;

function isList(value: any, most: number, rule: Rule): boolean {
  return Array.isArray(value) && value.length <= most && value.every(rule);
}

const isDone: Rule = (value) => hasOnly(value);
const isLook: Rule = (value) => hasOnly(value, 'name') && (value.name === null || isName(value.name));
const isBring: Rule = (value) => hasOnly(value, 'digits') && isDigits(value.digits);

function isTicket(value: any): boolean {
  return hasOnly(value, 'ticket', 'options') && isTicketText(value.ticket) && isObject(value.options);
}

function isWaits(value: any): boolean {
  return hasOnly(value, 'digits', 'accepted') && isDigits(value.digits) && isFlag(value.accepted);
}

function isMe(value: any): boolean {
  return hasOnly(value, 'person', 'name', 'owner', 'yes', 'new_owner_key')
    && isId(value.person) && isName(value.name) && isFlag(value.owner) && isTime(value.yes)
    && (value.new_owner_key === null || isTime(value.new_owner_key));
}

function isKey(value: any): boolean {
  return hasOnly(value, 'key', 'made', 'syncs')
    && isKeyText(value.key) && isTime(value.made) && isFlag(value.syncs);
}

function isSession(value: any): boolean {
  return hasOnly(value, 'session', 'key', 'began', 'used', 'here')
    && isSessionText(value.session) && isKeyText(value.key) && isTime(value.began) && isTime(value.used)
    && isFlag(value.here) && value.began >= value.used;
}

function isPerson(value: any): boolean {
  return hasOnly(value, 'person', 'name', 'owner', 'waits', 'keys', 'sessions')
    && isId(value.person) && isName(value.name) && isFlag(value.owner)
    && (value.waits === null || isWaits(value.waits))
    && isList(value.keys, 8, isKey) && isList(value.sessions, 16, isSession);
}

function isInvite(value: any): boolean {
  return hasOnly(value, 'person', 'link') && isId(value.person) && isTicketText(value.link);
}

function isPeople(value: any): boolean {
  if (!hasOnly(value, 'people') || !isList(value.people, 20, isPerson)) return false;
  const people = value.people as DoorPerson[];
  const keys = people.flatMap((person) => person.keys.map((key) => key.key));
  const sessions = people.flatMap((person) => person.sessions);
  return allDifferent(people.map((person) => person.person)) && allDifferent(keys)
    && allDifferent(sessions.map((session) => session.session))
    && people.filter((person) => person.owner).length === 1
    && sessions.filter((session) => session.here).length === 1;
}

const FORMS: Record<keyof DoorAnswers, Rule> = {
  'to-sign-in': isTicket,
  'sign-in': isDone,
  'sign-out': isDone,
  look: isLook,
  'to-bring': isTicket,
  bring: isBring,
  wait: isWaits,
  me: isMe,
  'to-yes': isTicket,
  yes: isDone,
  people: isPeople,
  invite: isInvite,
  accept: isDone,
  refuse: isDone,
  'take-key': isDone,
  end: isDone,
};

function hasForm(name: keyof DoorAnswers, value: unknown): boolean {
  return Object.hasOwn(FORMS, name) && FORMS[name](value);
}
