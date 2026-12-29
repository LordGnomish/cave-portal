// Asks the home: always with GET, and always the one from which the page itself came.
import {isId, judged, type Answer, type HomeClient, type Names, type Time} from './home.ts';
import {MOST_BYTES} from './strictJson.ts';

const VALUES = '/api/home/v2/values';
const NAMES = '/api/home/v2/names';
const TIME_FOR_ANSWER_MS = 10000;

export type Tools = {
  fetcher: (address: string, init: RequestInit) => Promise<Response>;
  wait: (milliseconds: number) => Promise<unknown>;
  now: () => Time;
  chance: (bytes: Uint8Array<ArrayBuffer>) => Uint8Array; // fills them and gives them back, as crypto.getRandomValues
};

// What came back is in the client. False means that nobody was asked, because the client did not want it.
export async function askValues(client: HomeClient, tools: Tools): Promise<boolean> {
  const {room} = client;
  if (room !== null && !isId(room)) return false;
  const word = newWord(tools);
  if (!client.asks(word, tools.now())) return false;
  const address = `${VALUES}?ask=${word}` + (room === null ? '' : `&room=${room}`);
  client.hears(word, await answerTo(address, tools));
  return true;
}

// Null means that there are no new names. A no ends the client, and then the values too.
export async function askNames(client: HomeClient, tools: Tools): Promise<Names | null> {
  if (client.isOver) return null;
  const word = newWord(tools);
  return client.hearsNames(word, await answerTo(`${NAMES}?ask=${word}`, tools));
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
    // Whatever is still on its way is not wanted any more.
    stopper.abort();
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
  if (response.type === 'opaqueredirect') return {problem: 'redirect'};
  const head = {status: response.status, type: response.headers.get('content-type') ?? ''};
  // A no does not wait for its body, because the body may never end.
  if (judged(head).no) return head;
  return {...head, bytes: await readBody(response, signal)};
}

async function readBody(response: Response, signal: AbortSignal): Promise<Uint8Array> {
  // One byte more than allowed is enough for strictJson to refuse the body.
  const bytes = new Uint8Array(MOST_BYTES + 1);
  let size = 0;
  const reader = response.body?.getReader();
  // The signal ends the reading too, whoever made this body.
  signal.addEventListener('abort', () => reader?.cancel().catch(() => {}));
  while (reader && size < bytes.length) {
    const {done, value} = await reader.read();
    if (done) break;
    const piece = value.subarray(0, bytes.length - size);
    bytes.set(piece, size);
    size += piece.length;
  }
  return bytes.subarray(0, size);
}
