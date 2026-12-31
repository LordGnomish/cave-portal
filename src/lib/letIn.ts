// What the owner of a home does with the people in it: he lets somebody in with a link, compares six digits, takes a
// key away, and ends a session. Somebody who is not the owner sees only himself. This says what the page shows, asks
// the house, and asks the device for a passkey when the house needs a new yes.
import {type DoorAnswers, type DoorPerson, type Me, type Said} from './askDoor.ts';
import {type Device, type GetInTools} from './getIn.ts';
import {isName} from './home.ts';

export type Trouble = 'stopped' | 'refused' | 'lost';
export type NewLink = {person: string; link: string};
export type Seen =
  | {page: 'busy'} | {page: 'out'} | {page: 'lost'}
  | {page: 'self'; me: Me; works: boolean; trouble: Trouble | null}
  | {page: 'locked'; me: Me; works: boolean; trouble: Trouble | null}
  | {
    page: 'people'; me: Me; people: DoorPerson[]; link: NewLink | null;
    stale: boolean; works: boolean; trouble: Trouble | null;
  };
export type Wish =
  | {do: 'go-on'} | {do: 'sign-out'}
  | {do: 'invite'; person: string | null; name: string}
  | {do: 'accept'; person: string; digits: string}
  | {do: 'refuse'; person: string} | {do: 'take-key'; person: string; key: string}
  | {do: 'end'; session: string};
export type LetInTools = {
  ask: GetInTools['ask'];
  device: Device;
  wait: (milliseconds: number) => Promise<unknown>;
  now: () => number;
};

const FRESH_MS = 240000;
const LIST_MS = 5000;
const LINK_MS = 300000;
const PAUSE_MS = 2000;
type Known = Extract<Seen, {me: Me}>;
type People = Extract<Seen, {page: 'people'}>;

export function letIn(
  tools: LetInTools, tell: (seen: Seen) => void,
): {press: (wish: Wish) => void; stop: () => void} {
  const stopper = new AbortController();
  let seen: Seen = {page: 'busy'};
  let told = '';
  let yesAt = -Infinity; // when the owner has said yes the last time
  let listAt = -Infinity; // when the house was asked for the people on the page
  let linkAt = 0; // when the house was asked for the link of the page
  let looking = 0; // only the looking with this number goes on

  function show(next: Seen): void {
    if (stopper.signal.aborted) return;
    const isOver = tools.now() - linkAt >= LINK_MS;
    seen = next.page === 'people' && isOver ? {...next, link: null} : next;
    const text = JSON.stringify(seen);
    if (text === told) return;
    told = text;
    try { tell(seen); } catch {}
  }

  // After stop nobody gets an answer any more, and after a 401 nobody is signed in here. Both end what is on its way.
  async function ask<N extends keyof DoorAnswers>(name: N, body: object): Promise<Said<DoorAnswers[N]>> {
    stopper.signal.throwIfAborted();
    const said = await tools.ask(name, body).catch((): Said<DoorAnswers[N]> => ({is: 'lost'}));
    stopper.signal.throwIfAborted();
    if (!isNo(said, 401)) return said;
    show({page: 'out'});
    throw new Error('nobody is signed in here');
  }

  // A clock that went back does not make anything new again.
  function isYoung(at: number, limit: number): boolean {
    const age = tools.now() - at;
    return age >= 0 && age <= limit;
  }

  const isFresh = () => isYoung(yesAt, FRESH_MS);

  // Gets a yes of the owner. What comes back is the trouble with it.
  async function getYes(): Promise<Trouble | null> {
    const first = await ask('to-yes', {});
    if (first.is !== 'good') return 'lost';
    const {ticket, options} = first.value;
    let signed: object;
    try {
      signed = await tools.device.sign(options, stopper.signal);
    } catch {
      return 'stopped';
    }
    const askedAt = tools.now();
    const said = await ask('yes', {ticket, signed});
    if (said.is === 'good') yesAt = askedAt;
    if (said.is === 'good') return null;
    return isNo(said, 403) ? 'refused' : 'lost';
  }

  async function begin(): Promise<void> {
    const askedAt = tools.now();
    const said = await ask('me', {});
    if (said.is !== 'good') return show({page: 'lost'});
    const me = said.value;
    if (!me.owner) return show({page: 'self', me, works: false, trouble: null});
    yesAt = askedAt - me.yes * 1000;
    const locked: Seen = {page: 'locked', me, works: false, trouble: null};
    if (!isFresh()) return show(locked);
    listAt = tools.now();
    const people = await ask('people', {});
    if (isNo(people, 403)) return refuse(locked);
    if (people.is !== 'good') return show({page: 'lost'});
    ends(withPeople(me, people.value.people, null), null);
  }

  function press(wish: Wish): void {
    if (stopper.signal.aborted || !counts(wish, seen)) return;
    looking += 1; // an answer to it that is still on its way changes nothing any more
    if (!('me' in seen)) {
      show({page: 'busy'});
      return go(begin());
    }
    const page = seen;
    show({...page, works: true, trouble: null});
    go(does(wish, page));
  }

  async function does(wish: Wish, page: Known): Promise<void> {
    if (wish.do === 'sign-out') {
      const said = await ask('sign-out', {});
      return said.is === 'good' ? show({page: 'out'}) : ends(page, 'lost');
    }
    // Whoever lets somebody in has to be there himself.
    const trouble = wish.do === 'invite' || !isFresh() ? await getYes() : null;
    if (trouble !== null) return ends(page, trouble);
    if (wish.do === 'go-on' || page.page !== 'people') return asksPeople(page, null);
    if (!isYoung(listAt, LIST_MS)) {
      // The house says first who is there now, and the wish has to fit to that.
      const people = await reads(page);
      if (people === null) return;
      // An answer that was long on its way is as old as its question.
      if (!isYoung(listAt, LIST_MS)) return ends(people, 'lost');
      if (!counts(wish, people)) return ends(people, 'stopped');
      page = people;
    }
    const {do: name, ...body} = wish;
    const askedAt = tools.now();
    const said = await ask(name, body);
    if (isNo(said, 403)) return refuse(page);
    if (said.is !== 'good') return asksPeople(page, 'lost');
    if (wish.do === 'invite') linkAt = askedAt;
    const isRefused = wish.do === 'refuse' && page.link?.person === wish.person;
    const link = wish.do === 'invite' ? said.value as NewLink : isRefused ? null : page.link;
    return asksPeople({...page, link}, null);
  }

  // The people as the house sees them now. Null when the house has not said it, and then the page says so already.
  async function reads(page: Known): Promise<People | null> {
    const askedAt = tools.now();
    const said = await ask('people', {});
    listAt = said.is === 'good' ? askedAt : -Infinity;
    if (said.is === 'good') {
      return withPeople(page.me, said.value.people, page.page === 'people' ? page.link : null);
    }
    if (isNo(said, 403)) refuse(page); else ends(page, 'lost');
    return null;
  }

  // `trouble` is what the question before has left behind.
  async function asksPeople(page: Known, trouble: Trouble | null): Promise<void> {
    const people = await reads(page);
    if (people !== null) ends(people, trouble);
  }

  // The house has said no to the owner, so before the next question he needs a new yes, and the page a new list.
  function refuse(page: Known): void {
    yesAt = -Infinity;
    listAt = -Infinity;
    const no = {works: false, trouble: 'refused'} as const;
    show(page.page === 'people' ? {...page, ...no, stale: true} : {page: 'locked', me: page.me, ...no});
  }

  function ends(page: Known, trouble: Trouble | null): void {
    show({...page, works: false, trouble});
    looking += 1;
    go(look(looking));
  }

  // As long as a link lives or somebody waits, the house is asked again and again who is there.
  async function look(mine: number): Promise<void> {
    while (isExpecting(seen)) {
      await tools.wait(PAUSE_MS);
      if (mine !== looking) return;
      show(seen); // by now the link can be over
      if (!isExpecting(seen)) return;
      if (!isFresh()) return show({...seen, stale: true});
      const askedAt = tools.now();
      const said = await tools.ask('people', {}).catch(() => null);
      if (mine !== looking) return;
      listAt = said?.is === 'good' ? askedAt : -Infinity;
      if (said?.is === 'no' && said.status === 401) return show({page: 'out'});
      if (said?.is === 'no' && said.status === 403) return refuse(seen);
      // Without a good answer the page says at once that it may be old, and goes on asking.
      show(said?.is === 'good' ? withPeople(seen.me, said.value.people, seen.link) : {...seen, trouble: 'lost'});
    }
  }

  function stop(): void {
    looking += 1;
    stopper.abort();
  }

  show(seen);
  go(begin());
  return {press, stop};
}

// Only stop and a 401 end a way like this, and both have been shown already.
function go(way: Promise<void>): void {
  way.catch(() => {});
}

function isNo(said: Said<unknown>, status: number): boolean {
  return said.is === 'no' && said.status === status;
}

function isExpecting(page: Seen): page is People {
  return page.page === 'people' && !page.stale
    && (page.link !== null || page.people.some(({waits}) => waits !== null));
}

// A link has done its work when its person waits with a key, or when nobody expects him any more.
function withPeople(me: Me, people: DoorPerson[], link: NewLink | null): People {
  const his = people.find(({person}) => person === link?.person);
  return {
    page: 'people', me, people, link: his?.waits === null ? link : null, stale: false, works: false, trouble: null,
  };
}

// Nothing else may be on its way, and what a wish names has to stand on the page.
function counts(wish: Wish, page: Seen): boolean {
  if (page.page === 'lost') return wish.do === 'go-on';
  if (page.page === 'busy' || page.page === 'out' || page.works) return false;
  if (wish.do === 'sign-out') return true;
  if (page.page === 'self') return false;
  if (wish.do === 'go-on') return true;
  if (page.page === 'locked') return false;
  const sessions = page.people.flatMap((one) => one.sessions);
  if (wish.do === 'end') return sessions.some(({session}) => session === wish.session);
  const his = page.people.find(({person}) => person === wish.person);
  if (wish.do === 'invite') return isName(wish.name) && (wish.person === null || his !== undefined);
  if (wish.do === 'accept') return his?.waits?.digits === wish.digits && !his.waits.accepted;
  if (wish.do === 'refuse') return Boolean(his?.waits) || page.link?.person === wish.person;
  return his?.keys.some(({key}) => key === wish.key) ?? false;
}
