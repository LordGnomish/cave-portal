import {type Device} from './getIn.ts';

export type Browser = {PublicKeyCredential: any; credentials: any; host: string};

// The house makes 32 bytes. That is 43 signs, and the last one has two bits left over that are always 0.
const CHALLENGE = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

function fail(field: string): never {
  throw new Error(field);
}

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object') fail(field);
  if (value === null) fail(field);
  return value as Record<string, unknown>;
}

function checkChallenge(options: Record<string, unknown>): void {
  const challenge = options.challenge;
  if (typeof challenge !== 'string') fail('challenge');
  if (!CHALLENGE.test(challenge)) fail('challenge');
}

function checkSign(options: object, host: string): void {
  const o = asRecord(options, 'options');
  if (o.rpId !== host) fail('rpId');
  if (o.userVerification !== 'required') fail('userVerification');
  checkChallenge(o);
}

function checkMake(options: object, host: string): void {
  const o = asRecord(options, 'options');
  const rp = asRecord(o.rp, 'rp.id');
  if (rp.id !== host) fail('rp.id');
  checkChallenge(o);
  const params = o.pubKeyCredParams;
  if (!Array.isArray(params)) fail('pubKeyCredParams');
  if (params.length !== 1) fail('pubKeyCredParams');
  const param = asRecord(params[0], 'pubKeyCredParams');
  if (param.type !== 'public-key') fail('pubKeyCredParams.type');
  if (param.alg !== -7) fail('pubKeyCredParams.alg');
  const selection = asRecord(o.authenticatorSelection, 'authenticatorSelection');
  if (selection.residentKey !== 'required') fail('authenticatorSelection.residentKey');
  if (selection.userVerification !== 'required') fail('authenticatorSelection.userVerification');
}

function answer(credential: unknown): object {
  const made = asRecord(credential, 'credential');
  if (typeof made.toJSON !== 'function') fail('credential');
  return (made as {toJSON: () => object}).toJSON();
}

export function passkeys(browser: Browser): Device {
  const host = browser.host;

  async function can(): Promise<boolean> {
    try {
      const pkc = browser.PublicKeyCredential;
      const credentials = browser.credentials;
      if (!pkc) return false;
      if (typeof pkc.parseCreationOptionsFromJSON !== 'function') return false;
      if (typeof pkc.parseRequestOptionsFromJSON !== 'function') return false;
      if (typeof pkc.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') return false;
      if (!credentials) return false;
      if (typeof credentials.create !== 'function') return false;
      if (typeof credentials.get !== 'function') return false;
      return (await pkc.isUserVerifyingPlatformAuthenticatorAvailable()) === true;
    } catch {
      return false;
    }
  }

  async function sign(options: object, signal: AbortSignal): Promise<object> {
    checkSign(options, host);
    const publicKey = browser.PublicKeyCredential.parseRequestOptionsFromJSON(options);
    const credential = await browser.credentials.get({publicKey, signal});
    return answer(credential);
  }

  async function make(options: object, signal: AbortSignal): Promise<object> {
    checkMake(options, host);
    const publicKey = browser.PublicKeyCredential.parseCreationOptionsFromJSON(options);
    const credential = await browser.credentials.create({publicKey, signal});
    return answer(credential);
  }

  return {can, make, sign};
}
