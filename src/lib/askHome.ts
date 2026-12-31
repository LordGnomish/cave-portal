// Asks the home: always with GET, and always the one from which the page itself came.
import {isId, judged, type Answer, type HomeClient, type Names, type Time} from './home.ts';
import {MOST_BYTES} from './strictJson.ts';

const VALUES = '/api/home/v2/values';
const NAMES = '/api/home/v2/names';
const TIME_FOR_ANSWER_MS = 10000;
const askingNames = new WeakSet<HomeClient>(); // the clients with a question for the names on its way

export type Tools = {
  fetcher: (address: string, init: RequestInit) => Promise<Response>;
  wait: (milliseconds: number) => Promise<unknown>;
  now: () => Time;
  chance: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array; // fills them and gives them back, as crypto.getRandomValues
};

// What came back is in the client. False means that nobody was asked: an answer is still waited for, or the
// client does not want this question. Whoever cannot wait calls client.givesUp() first.
export async function askValues(client: HomeClient, tools: Tools): Promise<boolean> {
  const {room} = client;
  if (client.isAsking || (room !== null && !isId(room))) return false;
  const word = newWord(tools);
  if (!client.asks(word, tools.now())) return false;
  const address = `${VALUES}?ask=${word}` + (room === null ? '' : `&room=${room}`);
  client.hears(word, await answerTo(address, tools));
  return true;
}

// Null means that there are no new names, or that an answer is still waited for. A no ends the client.
export async function askNames(client: HomeClient, tools: Tools): Promise<Names | null> {
  if (client.isOver || askingNames.has(client)) return null;
  const word = newWord(tools);
  askingNames.add(client);
  const names = client.hearsNames(word, await answerTo(`${NAMES}?ask=${word}`, tools));
  askingNames.delete(client);
  return names;
}

// 16 bytes are 128 bits. As hexadecimal digits they are 32 signs, and all of them may stand in an address.
function newWord({chance}: Tools): string {
  const bytes = chance(new Uint8Array(16));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

// Every question ends here, also one that was given up: with an answer or with a problem, and never with an error.
async function answerTo(address: string, {fetcher, wait}: Tools): Promise<Answer> {
  const stopper = new AbortController();
  try {
    const tooLate = wait(TIME_FOR_ANSWER_MS).then((): Answer => ({problem: 'timeout'}));
    return await Promise.race([readAnswer(address, fetcher, stopper.signal), tooLate]);
  } catch {
    return {problem: 'network'};
  } finally {
    stopper.abort(); // whatever is still on its way is not wanted any more
  }
}

async function readAnswer(address: string, fetcher: Tools['fetcher'], signal: AbortSignal): Promise<Answer> {
  const response = await fetcher(address, {
    method: 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    redirect: 'manual',
    signal,
  });
  const head = headOf(response);
  // A no does not wait for its body, because the body may never end.
  if (judged(head).no) return head;
  return {...head, bytes: await readBody(response, signal)};
}

// What comes before the body is enough to see a no, also when it comes in the place of the open line.
export const headOf = (response: Response): Answer => response.type === 'opaqueredirect' ? {problem: 'redirect'}
  : {status: response.status, type: response.headers.get('content-type') ?? ''};

export async function readBody(response: Response, signal: AbortSignal): Promise<Uint8Array> {
  const bytes = new Uint8Array(MOST_BYTES + 1); // one byte too many is enough for strictJson to refuse the body
  let size = 0;
  const reader = response.body?.getReader();
  signal.addEventListener('abort', () => reader?.cancel().catch(() => {})); // this ends the reading too
  while (reader && size < bytes.length) {
    const {done, value} = await reader.read();
    if (done) break;
    bytes.set(value.subarray(0, bytes.length - size), size);
    size += value.length;
  }
  return bytes.subarray(0, size);
}
