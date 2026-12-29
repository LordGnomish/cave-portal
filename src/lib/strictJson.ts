// Reads the bytes of an answer, more strictly than JSON.parse does. See rule 3 in contracts/home-2.md.
export const MOST_BYTES = 262144;

export type Result = {ok: true; value: unknown} | {ok: false; reason: string};

export function strictJson(bytes: Uint8Array): Result {
  if (bytes.length > MOST_BYTES) return {ok: false, reason: 'too many bytes'};
  try {
    // ignoreBOM leaves a byte order mark in the text, and then JSON.parse refuses it.
    const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
    const value = JSON.parse(text);
    const reason = notSeenByParse(text);
    return reason === null ? {ok: true, value} : {ok: false, reason};
  } catch {
    // The message of the error quotes the answer, so it stays here.
    return {ok: false, reason: 'not one JSON value in right UTF-8'};
  }
}

// The text is right JSON already. So these are all of its strings, brackets and numbers,
// and a string is a name when a colon stands behind it.
const PIECES = /("[^"\\]*(?:\\.[^"\\]*)*")(\s*:)?|[[\]{}]|-?\d[\d.eE+-]*/g;

function notSeenByParse(text: string): string | null {
  const open: Set<string>[] = []; // the names in every object that is not closed yet. A list has none
  for (const [piece, string, colon] of text.matchAll(PIECES)) {
    if (string) {
      const read = JSON.parse(string);
      if (/\p{Cs}/u.test(read)) return 'half of a character';
      if (colon && open[open.length - 1].has(read)) return 'a name twice in one object';
      if (colon) open[open.length - 1].add(read);
    } else if (piece === '{' || piece === '[') {
      open.push(new Set());
    } else if (piece === '}' || piece === ']') {
      open.pop();
    } else {
      const isWhole = /^-?\d+$/.test(piece);
      if (isWhole && !Number.isSafeInteger(Number(piece))) return 'a whole number that is too large';
      if (!Number.isFinite(Number(piece))) return 'a number that is not finite';
    }
  }
  return null;
}
