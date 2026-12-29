// An invented home, to look at the page without a real one. It answers as contracts/home-2.md says.
// Every four seconds the next lamp is switched, as if somebody lived there.
import type {Tools} from './askHome.ts';

// A lamp: its name, if it is on, and how bright. What has no name is new, and the names do not know it yet.
type Lamp = [name: string | null, isOn: boolean, brightness: number, odd?: 'silent' | 'nobody knows it'];
// A room: its name, its air (temperature, humidity and CO2), and its lamps.
export type Room = [name: string, air: [number, number, number | null] | null, lamps: Lamp[]];

const HOUSE: Room[] = [
  ['Salon', [21.5, 44, 612], [['Tavan', true, 72], ['Köşe', true, 38], ['Kitaplık', false, 50], ['Pencere', true, 18]]],
  ['Mutfak', [20.8, 48, null], [['Tavan', false, 100], ['Tezgâh', true, 85], [null, true, 30]]],
  ['Yatak odası', [18.4, 46, null], [['Tavan', false, 60], ['Sol başucu', false, 25], ['Sağ başucu', false, 25, 'silent']]],
  ['Çalışma odası', [20.1, 41, null], [['Tavan', true, 100], ['Masa', true, 60]]],
  ['Banyo', [22.6, 57, null], [['Tavan', false, 80], ['Ayna', false, 70]]],
  ['Koridor', null, [['Tavan', false, 40], [null, false, 0, 'nobody knows it']]],
];

// What comes back stands in the place of fetch. A test may give a house of its own.
export function inventedHome(house = HOUSE): Tools['fetcher'] {
  const start = Date.now();
  const switches = () => Math.floor((Date.now() - start) / 4000);
  const rooms = house.map(([name], index) => ({id: `room-${index + 1}`, name}));
  const lamps = house.flatMap(([, , inside], index) => inside.map((lamp) => ({room: rooms[index].id, lamp})));
  const airs = house.flatMap(([, air], index) => air ? [{room: rooms[index].id, air}] : []);

  const things = () => [
    ...lamps.map(({room, lamp: [name, isOn, brightness, odd]}, index) => {
      const isSwitched = !odd && Math.ceil((switches() - index) / lamps.length) % 2 === 1;
      const age = odd === 'silent' ? 720 + switches() * 4 : 1;
      const values = {on: isOn !== isSwitched, brightness};
      return thing(`lamp-${index + 1}`, room, odd === 'nobody knows it' ? 'door' : 'lamp', name, age, values);
    }),
    ...airs.map(({room, air: [temperature, humidity, co2]}, index) =>
      thing(`air-${index + 1}`, room, 'air', 'Hava', 1, {temperature, humidity, co2})),
  ];

  return async (address, init) => {
    const [path, query] = address.split('?');
    const question = new URLSearchParams(query);
    const [ask, room] = [question.get('ask') ?? '', question.get('room')];
    const head = {contract: 'cave-home-2', site: 'site-1', ask};
    if (path === '/api/home/v2/changes') return openLine(switches, lamps, init?.signal);
    if (!/^[\w-]{22,64}$/.test(ask)) return new Response(null, {status: 400});
    if (room !== null && !rooms.some(({id}) => id === room)) return new Response(null, {status: 403});
    const named = things().map(({named}) => named).filter(({name}) => name !== null);
    if (path === '/api/home/v2/names') return Response.json({...head, rooms, things: named});
    const said = things().map(({said}) => said).filter((one) => room === null || one.room === room);
    return Response.json({...head, room, things: said});
  };
}

// What stands about one thing in the names and in the values. What was not heard for so long is silent.
const thing = (id: string, room: string, kind: string, name: string | null, age: number, values: object) => ({
  named: {id, room, kind, name, can: kind === 'lamp' ? {dim_from: 1, dim_step: 1} : {}},
  said: {id, room, kind, age, holds: 60, values, why: age > 60 ? 'silent' : null},
});

// The line that stays open. It says which room is different, and every 15 seconds that it is still there.
function openLine(switches: () => number, lamps: {room: string}[], signal?: AbortSignal | null): Response {
  let heard = switches();
  let seconds = 0;
  let timer: ReturnType<typeof setInterval>;
  const line = new ReadableStream<string>({
    start(out) {
      const says = (event: string, data: object) => out.enqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      timer = setInterval(() => {
        if (switches() > heard) says('changed', {rooms: [lamps[heard++ % lamps.length].room]});
        if (++seconds % 15 === 0) says('here', {});
      }, 1000);
    },
    cancel: () => clearInterval(timer),
  });
  const bytes = line.pipeThrough(new TextEncoderStream(), {signal: signal ?? undefined});
  return new Response(bytes, {headers: {'content-type': 'text/event-stream'}});
}
