// What the screen of a home says. A page calls homeScreen with what the client shows, the names or null, and one
// language out of contracts/home-words.json. The rules and the examples are in contracts/home-screen.json, and the
// app does the same with both files. There is no network in here, no clock and no timer, and nothing throws.
import {called, type Names, type Shown, type ShownThing} from './home.ts';

// A page draws a lamp with its light, and all the rest as plain text. Every kind that is not known here is other.
type Kind = 'lamp' | 'air' | 'other';
// On and level say how a thing was when somebody last knew it. Only what is sure is so now.
export type Row = {id: string; kind: Kind; name: string; sentence: string; on: boolean | null; level: number; sure: boolean};
// The id is null for the group of all things that have no name yet.
export type Room = {id: string | null; name: string; sentence: string; air: string | null; brightness: number; things: Row[]};
type Notice = {title: string; sentence: string};
export type HomeScreen = {headline: string; underline: string; notice: Notice | null; rooms: Room[]};

type Counted = {one: string; other: string};
export type Words = {
  numbers: {counting: string; point: string; percent: string};
  ago: {moment: string; minutes: Counted; hours: Counted; days: Counted};
  reasons: Record<string, string>;
  reason_first: string;
  something_new: string;
  lamp: Record<'now' | 'before', {on: string; off: string; unclear: string}>;
  lamps: {none: string; unsure: Counted; and_unsure: Counted}
    & Record<'now' | 'before', {all_off: string; on: Counted; off: Counted}>;
  air: {temperature: string; humidity: string; co2: string; between: string; before: string};
  two_rooms: string;
  more_rooms: Counted;
  nameless: Record<Kind | 'group', string>;
  empty_room: string;
  notices: Record<Exclude<Shown['state'], 'good'>, Notice>;
};
type Values = NonNullable<ShownThing['values']>;

export function homeScreen({state, things: all}: Shown, names: Names | null, words: Words): HomeScreen {
  const notice = state === 'good' ? null : {...words.notices[state]};
  // Whatever was handed in, nothing of the home may be seen any more.
  if (state === 'signed_out' || state === 'not_allowed') return {headline: '', underline: '', notice, rooms: []};

  const isLost = state === 'lost';
  // Only a good home knows how things are now. HomeClient says the same, but whoever calls this may not.
  const things = state === 'good' ? all : all.map((thing): ShownThing => ({...thing, stands: 'old'}));
  // What stands in the air of a room is not repeated as a row. Without a value there is no line, but a row.
  const hasLine = ({kind, values}: ShownThing) => kind === 'air' && values !== null;
  const room = (id: string | null, name: string, inside: ShownThing[]): Room => {
    const lines = inside.filter(hasLine).map((thing) => sentenceOf(thing, words));
    const rows = inside.filter((thing) => !hasLine(thing)).map((thing) => rowOf(thing, names, words));
    return {
      id,
      name,
      sentence: inside.length > 0 ? aboutLamps(inside, isLost, words) : words.empty_room,
      air: lines.join('\n') || null,
      brightness: Math.max(0, ...rows.map(({sure, level}) => sure ? level : 0)),
      things: rows,
    };
  };
  const nameless = things.filter((thing) => called(names, thing).room === null);
  const rooms = (names?.rooms ?? []).map(({id, name}) =>
    room(id, name, things.filter((thing) => thing.room === id && !nameless.includes(thing))));
  const group = nameless.length > 0 ? [room(null, words.nameless.group, nameless)] : [];
  return {
    headline: state === 'nothing' ? '' : aboutLamps(things, isLost, words),
    underline: roomsWithLight(rooms, words),
    notice,
    rooms: [...rooms, ...group],
  };
}

function aboutLamps(things: ShownThing[], isLost: boolean, words: Words): string {
  const lamps = things.filter(({kind}) => kind === 'lamp');
  if (lamps.length === 0) return words.lamps.none;
  // In a lost home nothing is new. What counts then is what the home stood behind the last time.
  const sure = lamps.filter(({stands, why}) => isLost ? !why : stands === 'new');
  const on = sure.filter(({values}) => values?.on === true).length;
  const off = sure.filter(({values}) => values?.on === false).length;
  const unsure = lamps.length - on - off;
  const say = isLost ? words.lamps.before : words.lamps.now;
  if (off === lamps.length) return say.all_off;
  if (unsure === lamps.length) return counted(words.lamps.unsure, unsure, words);
  const known = on > 0 ? counted(say.on, on, words) : counted(say.off, off, words);
  return unsure > 0 ? counted(words.lamps.and_unsure, unsure, words, {known}) : known;
}

function roomsWithLight(rooms: Room[], words: Words): string {
  const [first = '', second = '', ...more] = rooms.filter(({brightness}) => brightness > 0).map(({name}) => name);
  if (more.length > 0) return counted(words.more_rooms, more.length, words, {first, second});
  return second ? filled(words.two_rooms, {first, second}) : first;
}

function rowOf(thing: ShownThing, names: Names | null, words: Words): Row {
  const {id, stands, values} = thing;
  const kind = thing.kind === 'lamp' || thing.kind === 'air' ? thing.kind : 'other';
  const on = kind === 'lamp' && typeof values?.on === 'boolean' ? values.on : null;
  return {
    id,
    kind,
    name: called(names, thing).name ?? words.nameless[kind],
    sentence: sentenceOf(thing, words),
    on,
    level: on ? light(values?.brightness) : 0,
    sure: stands === 'new' && on !== null,
  };
}

// What is on is never at 0. When nobody knows how bright it is, it is drawn with full light.
const light = (brightness: unknown) => typeof brightness === 'number' ? Math.max(1, Math.round(brightness)) : 100;
const percent = (value: number, {numbers}: Words) => filled(numbers.percent, {n: String(Math.round(value))});

function sentenceOf({kind, stands, age, values, why}: ShownThing, words: Words): string {
  if (kind !== 'lamp' && kind !== 'air') return words.something_new;
  // Every object has a part with the name "constructor", but that is no reason.
  const reason = why ? words.reasons[Object.hasOwn(words.reasons, why) ? why : 'other'] : '';
  if (!values) return reason || words.something_new;
  const ago = stands === 'new' ? null : agoOf(age!, words); // where there is a value, there is an age too
  const sentence = kind === 'lamp' ? aboutLamp(values, ago, words) : aboutAir(values, ago, words);
  return reason ? filled(words.reason_first, {reason, sentence}) : sentence;
}

// How it is, or how it was some time ago.
function aboutLamp({on, brightness}: Values, ago: string | null, words: Words): string {
  const word = on === true ? 'on' : on === false ? 'off' : 'unclear';
  if (ago !== null) return filled(words.lamp.before[word], {ago});
  return on === true && typeof brightness === 'number' ? percent(light(brightness), words) : words.lamp.now[word];
}

function aboutAir({temperature, humidity, co2}: Values, ago: string | null, words: Words): string {
  const parts: string[] = [];
  if (typeof temperature === 'number') parts.push(filled(words.air.temperature, {n: oneDigit(temperature, words)}));
  if (typeof humidity === 'number') parts.push(filled(words.air.humidity, {percent: percent(humidity, words)}));
  if (typeof co2 === 'number') parts.push(filled(words.air.co2, {n: String(Math.round(co2))}));
  if (parts.length === 0) return words.something_new;
  const air = parts.join(words.air.between);
  return ago === null ? air : filled(words.air.before, {ago, air});
}

// What is left over is not said: 119 seconds are 1 minute.
function agoOf(seconds: number, words: Words): string {
  const [minutes, hours, days] = [60, 3600, 86400].map((unit) => Math.floor(seconds / unit));
  if (days > 0) return counted(words.ago.days, days, words);
  if (hours > 0) return counted(words.ago.hours, hours, words);
  return minutes > 0 ? counted(words.ago.minutes, minutes, words) : words.ago.moment;
}

// The amount is rounded without its sign, because languages differ in how they round a half below zero.
function oneDigit(value: number, {numbers}: Words): string {
  const tenths = Math.round(Math.abs(value) * 10);
  const sign = value < 0 && tenths > 0 ? '-' : '';
  return `${sign}${Math.floor(tenths / 10)}${numbers.point}${tenths % 10}`;
}

// The words name the rule for counting. This version knows one of them.
function counted(forms: Counted, n: number, {numbers}: Words, places: Record<string, string> = {}): string {
  const isOne = numbers.counting === 'one-other' && n === 1;
  return filled(isOne ? forms.one : forms.other, {...places, n: String(n)});
}

// All places in one go. So a name with a brace stays as it is, and is never taken for a place.
function filled(text: string, places: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (_, place) => places[place]);
}
