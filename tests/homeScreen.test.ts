import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {HomeClient} from '../src/lib/home.ts';
import {homeScreen} from '../src/lib/homeScreen.ts';

const read = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const words = JSON.parse(read('contracts/home-words.json'));
const {names, things, screens} = JSON.parse(read('contracts/home-screen.json'));
const shownIn = (example: string) => screens.find(({name}: any) => name.startsWith(example)).shown;

// Every text in a value, with the way to it.
function textsIn(value: any, way = ''): [string, string][] {
  if (typeof value === 'string') return [[way, value]];
  return Object.entries(value ?? {}).flatMap(([key, part]) => textsIn(part, `${way}/${key}`));
}

test('the contract is the one of the house, and the words and the examples of the screen are the same as in the app', () => {
  const sumOf = (name: string) => createHash('sha256').update(read(name)).digest('hex');
  assert.equal(sumOf('contracts/home-2.md'), '5492a820787167a70363b1b339ee1ad38b237f800317feda3d8e0fb1e0642b91');
  assert.equal(sumOf('contracts/home-2.json'), 'ecc273b63a954ef2b577d7e4e1591c62e4462426a6d155e838344d7d5c898f76');
  assert.equal(sumOf('contracts/home-words.json'), '256e6af7ce036a91f5ae14ef8f4bf6b8e54e1a43ffd77be34c2a885ad936d67c');
  assert.equal(sumOf('contracts/home-screen.json'), 'f629654aef50fbbcfd5d9e7d35a194e74d2bca716faef02bc0e15c13262f82e8');
});

test('every example of contracts/home-screen.json, in both lists', () => {
  const wrong: string[] = [];
  for (const {name, thing, says, row} of things) {
    for (const [language, sentence] of Object.entries(says)) {
      const [{air, things: rows}] = homeScreen({state: 'good', things: [thing]}, null, words[language]).rooms;
      const right = row ? [null, [{id: thing.id, name: words[language].nameless[row.kind], sentence, ...row}]] : [sentence, []];
      if (!isDeepStrictEqual([air, rows], right)) wrong.push(`things: ${name}, in ${language}`);
    }
  }
  for (const example of screens) {
    const screen = homeScreen(example.shown, names[example.names] ?? null, words[example.language]);
    const rooms = screen.rooms.map((room) => ({...room, things: room.things.map((row) => `${row.name}: ${row.sentence}`)}));
    if (!isDeepStrictEqual({...screen, rooms}, example.says)) wrong.push(`screens: ${example.name}`);
  }
  assert.deepEqual(wrong, []);
});

test('every language has the same keys and the same places, and none has HTML or a word of a machine', () => {
  const [first, ...others] = Object.values(words).map((language) =>
    textsIn(language).map(([way, text]) => [way, text.match(/\{\w+\}/g)?.sort()]));
  for (const other of others) assert.deepEqual(other, first);
  for (const [way, text] of textsIn(words)) {
    assert.match(text.replace(/\{\w+\}/g, ''), /^[^<>&{}]+$/, way);
    assert.doesNotMatch(text, /device|entity|sensor|status|error|cihaz|sensör|durum|hata/i, way);
  }
});

test('the things are changed after the call, and what came back stays as it was', () => {
  const [shown, called, language]: any[] = structuredClone([shownIn('The home is lost: how many'), names.mutfak, words.tr]);
  const screen = homeScreen(shown, called, language);
  const right = structuredClone(screen);
  shown.things[0].values.on = false;
  shown.things.pop();
  called.rooms[0].name = 'changed';
  language.notices.lost.title = 'changed';
  assert.deepEqual(screen, right);
});

test('a kind, a why and a value that nobody knows today do not end the program and are not hidden: '
  + 'every good answer of contracts/home-2.json is on the screen', () => {
  // Every thing says its sentence once: in the air of its room, or in a row.
  const sentencesFor = (shown: any) => homeScreen(shown, null, words.en).rooms.flatMap(({air, things}) =>
    [...(air?.split('\n') ?? []), ...things.map(({sentence}) => sentence)]);
  const {texts, values} = JSON.parse(read('contracts/home-2.json'));
  const time = {stopwatch: 0, clock: 0};
  for (const {name, text, room = 'room-1'} of values.filter(({good}: any) => good)) {
    const client = new HomeClient('site-1', room);
    client.asks('word', time);
    const bytes = Buffer.from(texts[text].replace('@ASK@', 'word'));
    client.hears('word', {status: 200, type: 'application/json', bytes});
    const shown = client.shows(time);
    assert.deepEqual([shown.state, sentencesFor(shown).filter(Boolean).length], ['good', shown.things.length], name);
  }
  // The client may learn a kind or a value before the screen does.
  const [air] = shownIn('Two things measure').things;
  for (const later of [{...air, kind: 'door'}, {...air, values: {pressure: 1013}}]) {
    assert.deepEqual(sentencesFor({state: 'good', things: [later]}), [words.en.something_new]);
  }
});

test('a room without a name: what is in it stands at the end, with the name that it has', () => {
  const {rooms} = homeScreen(shownIn('One lamp'), {...names.kitchen, rooms: []}, words.en);
  assert.deepEqual(rooms.map(({id, name, things}) => [id, name, things[0].name]), [[null, 'No name yet', 'Ceiling']]);
});

test('in a home that is not good nothing is new, also when a thing still says so: no word of now comes out', () => {
  const {things} = shownIn('One lamp');
  for (const [state, sentence] of [['lost', '1 lamp was on'], ['nothing', 'No word from 1 lamp']]) {
    const {underline, rooms: [room]} = homeScreen({state, things} as any, names.kitchen, words.en);
    const [lamp] = room.things;
    assert.deepEqual([room.sentence, room.brightness, underline, lamp.sentence, lamp.sure, room.air],
      [sentence, 0, '', 'A moment ago it was on.', false, 'A moment ago it was 21.5°, 45% humidity, CO2 612.']);
  }
});

test('a rule for counting that nobody knows today takes the form other', () => {
  const later = {...words.en, numbers: {...words.en.numbers, counting: 'one-few-many'}};
  assert.equal(homeScreen(shownIn('One lamp'), null, later).headline, '1 lamps are on');
});

test('it has no network, no clock and no timer, and no word of its own', () => {
  const code = read('src/lib/homeScreen.ts');
  assert.deepEqual(code.match(/from '.*'/g), ["from './home.ts'"]);
  assert.doesNotMatch(code, /fetch|Date|performance|setTimeout|setInterval|throw |Intl|toLocale|console/);
  // In a language of dots, only dots, numbers and names may be left on the screen.
  const dots = JSON.parse(JSON.stringify(words.en), (_key, value) =>
    typeof value === 'string' ? value.replace(/[^{}]+(?=\{|$)/g, '·') : value);
  const numbered = JSON.parse(JSON.stringify(names.ev), (key, value) => key === 'name' ? '7' : value);
  for (const {shown} of screens) {
    const texts = textsIn(homeScreen(shown, numbered, dots)).filter(([way]) => !/\/(id|kind)$/.test(way));
    for (const [way, text] of texts) assert.match(text, /^[·\d\n-]*$/, way);
  }
});
