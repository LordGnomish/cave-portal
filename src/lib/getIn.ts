// How somebody gets into the home: he signs in with his passkey, or he brings a new device with a link. The page shows
// one thing at a time and has one button. This says what it shows, asks the house, and asks the device for a passkey.
import {type DoorAnswers, type Said} from './askDoor.ts';
import {isName} from './home.ts';

export type Why = 'no-passkeys' | 'dead-link' | 'stopped' | 'known' | 'refused' | 'lost';
export type Shown =
  | {page: 'busy'} | {page: 'start'} | {page: 'name'}
  | {page: 'ready'; name: string} | {page: 'compare'; digits: string}
  | {page: 'accepted'} | {page: 'in'} | {page: 'no'; why: Why; again: boolean};
export type Device = {
  can: () => Promise<boolean>;
  make: (options: object, signal: AbortSignal) => Promise<object>;
  sign: (options: object, signal: AbortSignal) => Promise<object>;
};
export type GetInTools = {
  ask: <N extends keyof DoorAnswers>(name: N, body: object) => Promise<Said<DoorAnswers[N]>>;
  device: Device;
  wait: (milliseconds: number) => Promise<unknown>;
};

const PAUSE_MS = 2000;
const MOST_QUESTIONS = 70;
type Way = () => Promise<void>;

export function getIn(
  link: string | null, tools: GetInTools, tell: (shown: Shown) => void,
): {press: (name?: string) => void; stop: () => void} {
  const stopper = new AbortController();
  let page: Shown = {page: 'busy'};
  let again: Way | null = null; // where a press on a no begins

  function show(next: Shown, retry: Way | null = null): void {
    if (stopper.signal.aborted) return;
    [page, again] = [next, retry];
    try { tell(next); } catch {}
  }

  function no(why: Why, retry: Way | null = null): void {
    show({page: 'no', why, again: retry !== null}, retry);
  }

  // After stop nobody gets an answer any more, so whatever was on its way ends here.
  async function ask<N extends keyof DoorAnswers>(name: N, body: object): Promise<Said<DoorAnswers[N]>> {
    stopper.signal.throwIfAborted();
    const said = await tools.ask(name, body).catch((): Said<DoorAnswers[N]> => ({is: 'lost'}));
    stopper.signal.throwIfAborted();
    return said;
  }

  function wayFrom(name: string | undefined): Way | null {
    if (page.page === 'start' || page.page === 'accepted') return signIn;
    if (page.page === 'ready') return () => bring(null);
    if (page.page === 'name' && isName(name)) return () => bring(name as string);
    return page.page === 'no' ? again : null;
  }

  function press(name?: string): void {
    const way = wayFrom(name);
    if (way === null) return;
    show({page: 'busy'}); // from now on a second press is nothing
    go(way);
  }

  function go(way: Way): void {
    way().catch(() => {}); // only stop ends a way like this
  }

  async function open(): Promise<void> {
    if (!await tools.device.can().catch(() => false)) return no('no-passkeys');
    return link === null ? show({page: 'start'}) : look();
  }

  // With a way back the link is asked after a bring that did not work, and otherwise at the beginning.
  async function look(back: Way | null = null): Promise<void> {
    const said = await ask('look', {link});
    if (said.is === 'no' && (said.status === 400 || said.status === 403)) return no('dead-link');
    if (said.is !== 'good') return no('lost', () => look(back));
    if (back !== null) return no('refused', back);
    const {name} = said.value;
    show(name === null ? {page: 'name'} : {page: 'ready', name});
  }

  async function signIn(): Promise<void> {
    const first = await ask('to-sign-in', {});
    if (first.is !== 'good') return no('lost', signIn);
    const {ticket, options} = first.value;
    let signed: object;
    try {
      signed = await tools.device.sign(options, stopper.signal);
    } catch {
      return no('stopped', signIn);
    }
    const said = await ask('sign-in', {ticket, signed});
    if (said.is === 'good') return show({page: 'in'});
    if (said.is !== 'no' || said.status !== 401) return no('lost', signIn);
    // With a link the key may be fine and the link over. Only the house knows that.
    const waits = link === null ? null : await ask('wait', {link});
    if (waits === null || waits.is === 'good') return no('refused', signIn);
    if (waits.is === 'no' && waits.status === 403) return no('dead-link');
    no('lost', signIn);
  }

  async function bring(name: string | null): Promise<void> {
    const back = () => bring(name);
    const first = await ask('to-bring', {link, name});
    if (first.is === 'no' && first.status === 403) return no('dead-link');
    if (first.is !== 'good') return no('lost', back);
    const {ticket, options} = first.value;
    let made: object;
    try {
      made = await tools.device.make(options, stopper.signal);
    } catch (error) {
      const hasKey = (error as Error | null)?.name === 'InvalidStateError';
      return hasKey ? no('known') : no('stopped', back);
    }
    const said = await ask('bring', {link, ticket, made});
    // The very first person has no digits, because nobody is there who could compare them.
    if (said.is === 'good') return said.value.digits === null ? show({page: 'accepted'}) : compare(said.value.digits);
    // It can have got through all the same, and then the house has the digits.
    const waits = await ask('wait', {link});
    if (waits.is !== 'good') return look(back);
    if (waits.value.accepted) return show({page: 'accepted'});
    return waits.value.digits === null ? no('lost', back) : compare(waits.value.digits);
  }

  async function compare(digits: string): Promise<void> {
    show({page: 'compare', digits});
    for (let count = 0; count < MOST_QUESTIONS; count += 1) {
      await tools.wait(PAUSE_MS);
      const said = await ask('wait', {link});
      if (said.is === 'no' && said.status === 403) break;
      if (said.is !== 'good') continue;
      if (said.value.digits !== digits) break; // the house speaks of another key than the page
      if (said.value.accepted) return show({page: 'accepted'});
    }
    no('dead-link');
  }

  show(page);
  go(open);
  return {press, stop: () => stopper.abort()};
}
