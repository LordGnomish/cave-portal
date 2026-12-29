// An invented home, to look at the page without a real one. It answers as contracts/home-2.md says.
// Every four seconds the next lamp is switched, as if somebody lived there.
import type {WatchTools} from './watchHome.ts';

// What has no name is new, and the names do not know it yet.
type Lamp = [name: string | null, isOn: boolean, brightness: number, odd?: 'silent' | 'strange'];
export type Room = [name: string, air: [temperature: number, humidity: number, co2: number | null] | null, lamps: Lamp[]];

const HOUSE: Room[] = [
  ['Salon', [21.5, 44, 612], [['Tavan', true, 72], ['Köşe', true, 38], ['Kitaplık', false, 50], ['Pencere', true, 18]]],
  ['Mutfak', [20.8, 48, null], [['Tavan', false, 100], ['Tezgâh', true, 85], [null, true, 30]]],
  ['Yatak odası', [18.4, 46, null], [['Tavan', false, 60], ['Sol başucu', false, 25], ['Sağ başucu', false, 25, 'silent']]],
  ['Çalışma odası', [20.1, 41, null], [['Tavan', true, 100], ['Masa', true, 60]]],
  ['Banyo', [22.6, 57, null], [['Tavan', false, 80], ['Ayna', false, 70]]],
  ['Koridor', null, [['Tavan', false, 40], [null, false, 0, 'strange']]],
];

// What comes back stands in the place of the two tools that ask a real home. A test may give a house of its own.
export function inventedHome(house = HOUSE): Pick<WatchTools, 'fetcher' | 'listen'> {
  const start = Date.now();
  const switches = () => Math.trunc((Date.now() - start) / 4000);
  const rooms = house.map(([name], index) => ({id: `room-${index + 1}`, name}));
  const lamps = house.flatMap(([, , inside], index) => inside.map((lamp) => ({room: rooms[index].id, lamp})));
  const airs = house.flatMap(([, air], index) => air ? [{room: rooms[index].id, air}] : []);

  const things = () => [
    ...lamps.map(({room, lamp: [name, isOn, brightness, odd]}, index) => {
      const isSwitched = !odd && Math.ceil((switches() - index) / lamps.length) % 2 === 1;
      const age = odd === 'silent' ? 720 + switches() * 4 : 1;
      const values = {on: isOn !== isSwitched, brightness};
      return thing(`lamp-${index + 1}`, room, odd === 'strange' ? 'door' : 'lamp', name, age, values);
    }),
    ...airs.map(({room, air: [temperature, humidity, co2]}, index) =>
      thing(`air-${index + 1}`, room, 'air', 'Hava', 1, {temperature, humidity, co2})),
  ];

  return {
    async fetcher(address) {
      const {pathname, searchParams} = new URL(address, 'http://home');
      const [ask, room] = [searchParams.get('ask') ?? '', searchParams.get('room')];
      const head = {contract: 'cave-home-2', site: 'site-1', ask};
      if (!/^[\w-]{22,64}$/.test(ask)) return new Response(null, {status: 400});
      if (room !== null && !rooms.some(({id}) => id === room)) return new Response(null, {status: 403});
      const named = things().map(({named}) => named).filter(({name}) => name !== null);
      if (pathname === '/api/home/v2/names') return Response.json({...head, rooms, things: named});
      const said = things().map(({said}) => said).filter((one) => room === null || one.room === room);
      return Response.json({...head, room, things: said});
    },
    // It says here when it is opened and every 15 seconds, and changed when a lamp was switched.
    listen(_address, hears) {
      let said = switches();
      const look = () => { if (switches() > said) { said += 1; hears('changed'); } };
      const timers = [setInterval(look, 1000), setInterval(() => hears('here'), 15000)];
      hears('here');
      return () => timers.forEach(clearInterval);
    },
  };
}

// What stands about one thing in the names and in the values. What was not heard for so long is silent.
const thing = (id: string, room: string, kind: string, name: string | null, age: number, values: object) => ({
  named: {id, room, kind, name, can: kind === 'lamp' ? {dim_from: 1, dim_step: 1} : {}},
  said: {id, room, kind, age, holds: 60, values, why: age > 60 ? 'silent' : null},
});
