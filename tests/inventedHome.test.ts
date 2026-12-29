import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inventedHome} from '../src/lib/inventedHome.ts';

const WORD = 'ask=a-word_with_22_letters';
const asks = async ({fetcher}: ReturnType<typeof inventedHome>, question: string): Promise<any> =>
  (await fetcher(`/api/home/v2/${question}`, {})).json();

test('it has six rooms, air, a lamp that is silent, one without a name, and something that nobody knows', async () => {
  const home = inventedHome();
  const [names, values] = [await asks(home, `names?${WORD}`), await asks(home, `values?${WORD}`)];
  const kinds = values.things.map(({id, kind, why}: any) =>
    `${kind} ${why ?? 'good'} ${names.things.some((one: any) => one.id === id) ? 'named' : 'new'}`);
  assert.equal(names.rooms.length, 6);
  assert.deepEqual([...new Set(kinds)].sort(),
    ['air good named', 'door good new', 'lamp good named', 'lamp good new', 'lamp silent named']);
});

test('every four seconds the next lamp is switched, and the line says so. It says here at once and every 15 seconds', async ({mock}) => {
  mock.timers.enable({apis: ['Date', 'setInterval']});
  const home = inventedHome();
  const lit = async () => (await asks(home, `values?${WORD}`)).things.flatMap(({id, values}: any) => values.on ? [id] : []);
  const heard: (string | null)[] = [];
  const close = home.listen('/api/home/v2/changes', (word) => heard.push(word));
  assert.deepEqual((await lit()).slice(0, 4), ['lamp-1', 'lamp-2', 'lamp-4', 'lamp-6']);
  for (let second = 0; second < 15; second += 1) mock.timers.tick(1000);
  assert.deepEqual((await lit()).slice(0, 4), ['lamp-3', 'lamp-4', 'lamp-6', 'lamp-7']);
  close();
  mock.timers.tick(15000);
  assert.deepEqual(heard, ['here', 'changed', 'changed', 'changed', 'here']);
});

test('it answers for one room, and says no to a room that is not there and to a question without a word', async () => {
  const home = inventedHome();
  const {things} = await asks(home, `values?${WORD}&room=room-6`);
  assert.deepEqual(things.map(({id}: any) => id), ['lamp-15', 'lamp-16']);
  const statusOf = async (question: string) => (await home.fetcher(`/api/home/v2/${question}`, {})).status;
  assert.deepEqual([await statusOf(`values?${WORD}&room=room-7`), await statusOf('values')], [403, 400]);
});
