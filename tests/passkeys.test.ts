import {test} from 'node:test';
import assert from 'node:assert/strict';
import {passkeys} from '../src/lib/passkeys.ts';
import type {Browser} from '../src/lib/passkeys.ts';

const HOST = 'portal.example.test';
const CHALLENGE = `${'aZ09-_'.repeat(7)}A`; // 43 signs for 32 bytes, with every allowed kind.
const SIGNAL = new AbortController().signal;
type Options = Record<string, any>;
type Bag = Record<string, any>;
type Name = 'parseCreation' | 'parseRequest' | 'available' | 'create' | 'get' | 'toJSON';
type Plan = {value?: unknown; error?: unknown; reject?: boolean};
type Plans = Partial<Record<Name, Plan>>;
type Call = {name: Name; self: unknown; args: unknown[]};
type Parts = {browser: Browser; pkc: Bag; credentials: Bag; plans: Plans};

function play(change: (parts: Parts) => void = () => {}) {
  const calls: Call[] = [];
  const plans: Plans = {};
  const note = (name: Name, self: unknown, args: unknown[]): void => { calls.push({name, self, args}); };
  const respond = (name: Name, fallback: unknown): unknown => {
    const plan = plans[name];
    if (plan && 'error' in plan) {
      if (plan.reject) return Promise.reject(plan.error);
      throw plan.error;
    }
    return plan && 'value' in plan ? plan.value : fallback;
  };
  const credential = {
    toJSON(this: unknown, ...args: unknown[]): unknown {
      note('toJSON', this, args);
      return respond('toJSON', {ok: true});
    },
  };
  const pkc: Bag = {
    parseCreationOptionsFromJSON(this: unknown, ...args: unknown[]): unknown {
      note('parseCreation', this, args);
      return respond('parseCreation', {parsed: 'creation'});
    },
    parseRequestOptionsFromJSON(this: unknown, ...args: unknown[]): unknown {
      note('parseRequest', this, args);
      return respond('parseRequest', {parsed: 'request'});
    },
    isUserVerifyingPlatformAuthenticatorAvailable(this: unknown, ...args: unknown[]): Promise<unknown> {
      note('available', this, args);
      return Promise.resolve(respond('available', true));
    },
  };
  const credentials: Bag = {
    create(this: unknown, ...args: unknown[]): Promise<unknown> {
      note('create', this, args);
      return Promise.resolve(respond('create', credential));
    },
    get(this: unknown, ...args: unknown[]): Promise<unknown> {
      note('get', this, args);
      return Promise.resolve(respond('get', credential));
    },
  };
  const browser: Browser = {PublicKeyCredential: pkc, credentials, host: HOST};
  const parts: Parts = {browser, pkc, credentials, plans};
  change(parts);
  return {...parts, calls, credential, device: passkeys(browser)};
}
type Rig = ReturnType<typeof play>;
function only(rig: Rig, name: Name, word: string): Call {
  const found = rig.calls.filter((call) => call.name === name);
  assert.equal(found.length, 1, `${word}: ${name} is called once`);
  return found[0];
}

const missing: [string, (parts: Parts) => void][] = [
  ['PublicKeyCredential', (p) => { p.browser.PublicKeyCredential = undefined; }],
  ['parseCreationOptionsFromJSON', (p) => { delete p.pkc.parseCreationOptionsFromJSON; }],
  ['parseRequestOptionsFromJSON', (p) => { delete p.pkc.parseRequestOptionsFromJSON; }],
  ['isUserVerifyingPlatformAuthenticatorAvailable', (p) => {
    delete p.pkc.isUserVerifyingPlatformAuthenticatorAvailable;
  }],
  ['credentials', (p) => { p.browser.credentials = undefined; }],
  ['create', (p) => { delete p.credentials.create; }],
  ['get', (p) => { delete p.credentials.get; }],
];
test('can: a browser with everything can have a passkey', async () => {
  const word = 'can: everything';
  const rig = play();
  assert.equal(await rig.device.can(), true, word);
  const call = only(rig, 'available', word);
  assert.equal(call.self, rig.pkc, `${word}: availability is called on PublicKeyCredential`);
  assert.deepEqual(call.args, [], word);
});
for (const [part, change] of missing) {
  test(`can: ${part} is missing`, async () => {
    const word = `can: missing ${part}`;
    const rig = play(change);
    assert.equal(await rig.device.can(), false, word);
  });
}
const availability: [string, Plan][] = [
  ['says false', {value: false}],
  ['rejects', {error: new Error('not available'), reject: true}],
  ['throws', {error: new Error('not available')}],
];
for (const [kind, plan] of availability) {
  test(`can: platform authenticator check ${kind}`, async () => {
    const word = `can: check ${kind}`;
    const rig = play(({plans}) => { plans.available = plan; });
    assert.equal(await rig.device.can(), false, word);
  });
}

type Op = {
  name: 'sign' | 'make'; parse: Name; act: Name; hostPath: string; verificationPath: string;
  good: () => Options;
};
const OPS: Op[] = [
  {
    name: 'sign', parse: 'parseRequest', act: 'get', hostPath: 'rpId', verificationPath: 'userVerification',
    good: () => ({rpId: HOST, userVerification: 'required', challenge: CHALLENGE}),
  },
  {
    name: 'make', parse: 'parseCreation', act: 'create', hostPath: 'rp.id',
    verificationPath: 'authenticatorSelection.userVerification',
    good: () => ({
      rp: {id: HOST}, challenge: CHALLENGE,
      pubKeyCredParams: [{type: 'public-key', alg: -7}],
      authenticatorSelection: {residentKey: 'required', userVerification: 'required'},
    }),
  },
];
for (const op of OPS) {
  test(`${op.name}: right options use the parsed options and return toJSON's answer`, async () => {
    const word = `${op.name}: right options`;
    const parsed = {parsed: op.name};
    const answer = {answer: op.name};
    const rig = play(({plans}) => {
      plans[op.parse] = {value: parsed};
      plans.toJSON = {value: answer};
    });
    const options = op.good();
    const before = JSON.stringify(options);
    const result = await rig.device[op.name](options, SIGNAL);
    assert.equal(result, answer, word);
    assert.deepEqual(rig.calls.map((call) => call.name), [op.parse, op.act, 'toJSON'], word);
    const parse = only(rig, op.parse, word);
    const act = only(rig, op.act, word);
    assert.equal(parse.args.length, 1, word);
    assert.equal(parse.args[0], options, `${word}: the parser gets the options`);
    assert.equal(parse.self, rig.pkc, `${word}: the parser keeps its this`);
    assert.equal(act.self, rig.credentials, `${word}: ${op.act} keeps its this`);
    assert.deepEqual(act.args, [{publicKey: parsed, signal: SIGNAL}], word);
    const serialized = only(rig, 'toJSON', word);
    assert.equal(serialized.self, rig.credential, `${word}: toJSON keeps its this`);
    assert.deepEqual(serialized.args, [], word);
    assert.equal(JSON.stringify(options), before, `${word}: options are unchanged by the letter`);
  });
}

const MISSING = Symbol('missing');
type Bad = {op: Op; word: string; field: string; path: string; value: unknown};
const bad = (op: Op, word: string, field: string, path: string, value: unknown): Bad =>
  ({op, word, field, path, value});
function place(options: Options, path: string, value: unknown): void {
  const parts = path.split('.');
  const key = parts.pop() as string;
  let owner = options;
  for (const part of parts) owner = owner[part] as Options;
  if (value === MISSING) delete owner[key];
  else owner[key] = value;
}
async function rejection(promise: Promise<object>, word: string): Promise<unknown> {
  return promise.then(() => assert.fail(`${word}: it resolved`), (error: unknown) => error);
}
const BAD: Bad[] = [];
for (const op of OPS) {
  BAD.push(
    bad(op, 'host is missing', op.hostPath, op.hostPath, MISSING),
    bad(op, 'host has another value', op.hostPath, op.hostPath, 'other.example'),
    bad(op, 'host has another kind', op.hostPath, op.hostPath, 42),
    bad(op, 'host has a point behind it', op.hostPath, op.hostPath, `${HOST}.`),
    bad(op, 'host has another case', op.hostPath, op.hostPath, HOST.toUpperCase()),
    bad(op, 'host is a parent of our name', op.hostPath, op.hostPath, 'example.test'),
    bad(op, 'host contains our name as a part', op.hostPath, op.hostPath, `login.${HOST}`),
    bad(op, 'userVerification is missing', 'userVerification', op.verificationPath, MISSING),
    bad(op, 'userVerification has another value', 'userVerification', op.verificationPath, 'preferred'),
    bad(op, 'userVerification has another kind', 'userVerification', op.verificationPath, false),
    bad(op, 'challenge is missing', 'challenge', 'challenge', MISSING),
    bad(op, 'challenge has another kind', 'challenge', 'challenge', false),
    bad(op, 'challenge has 42 signs', 'challenge', 'challenge', CHALLENGE.slice(1)),
    bad(op, 'challenge has 44 signs', 'challenge', 'challenge', `a${CHALLENGE}`),
    bad(op, 'challenge has a plus', 'challenge', 'challenge', `+${CHALLENGE.slice(1)}`),
    bad(op, 'challenge has an equals sign', 'challenge', 'challenge', `${CHALLENGE}=`),
    bad(op, 'challenge has a line end', 'challenge', 'challenge', `${CHALLENGE}\n`),
    bad(op, 'challenge has bits that belong to no byte', 'challenge', 'challenge', `${CHALLENGE.slice(0, 42)}B`),
  );
  if (op.name === 'make') {
    BAD.push(
      bad(op, 'rp is missing', 'rp', 'rp', MISSING),
      bad(op, 'rp has another kind', 'rp', 'rp', HOST),
      bad(op, 'pubKeyCredParams is missing', 'pubKeyCredParams', 'pubKeyCredParams', MISSING),
      bad(op, 'pubKeyCredParams has another kind', 'pubKeyCredParams', 'pubKeyCredParams', {}),
      bad(op, 'pubKeyCredParams has no entry', 'pubKeyCredParams', 'pubKeyCredParams', []),
      bad(op, 'pubKeyCredParams has two entries', 'pubKeyCredParams', 'pubKeyCredParams',
        [{type: 'public-key', alg: -7}, {type: 'public-key', alg: -7}]),
      bad(op, 'alg is missing', 'alg', 'pubKeyCredParams.0.alg', MISSING),
      bad(op, 'alg has another value', 'alg', 'pubKeyCredParams.0.alg', -8),
      bad(op, 'alg has another kind', 'alg', 'pubKeyCredParams.0.alg', null),
      bad(op, 'type is missing', 'type', 'pubKeyCredParams.0.type', MISSING),
      bad(op, 'type has another value', 'type', 'pubKeyCredParams.0.type', 'other-kind'),
      bad(op, 'type has another kind', 'type', 'pubKeyCredParams.0.type', 7),
      bad(op, 'authenticatorSelection is missing', 'authenticatorSelection', 'authenticatorSelection', MISSING),
      bad(op, 'authenticatorSelection has another kind', 'authenticatorSelection', 'authenticatorSelection', 'yes'),
      bad(op, 'residentKey is missing', 'residentKey', 'authenticatorSelection.residentKey', MISSING),
      bad(op, 'residentKey has another value', 'residentKey', 'authenticatorSelection.residentKey', 'preferred'),
      bad(op, 'residentKey has another kind', 'residentKey', 'authenticatorSelection.residentKey', true),
    );
  }
}
for (const one of BAD) {
  test(`${one.op.name}: refusal because ${one.word}`, async () => {
    const word = `${one.op.name}: ${one.word}`;
    const rig = play();
    const options = one.op.good();
    place(options, one.path, one.value);
    const before = JSON.stringify(options);
    const error = await rejection(rig.device[one.op.name](options, SIGNAL), word);
    assert.ok(error instanceof Error, `${word}: refusal is an Error`);
    const names = [one.field, one.field.split('.').at(-1) as string];
    assert.ok(names.some((name) => error.message.includes(name)), `${word}: message names the field`);
    if (['string', 'number', 'boolean'].includes(typeof one.value)) {
      assert.ok(!error.message.includes(String(one.value)), `${word}: message does not contain the value`);
    }
    assert.deepEqual(rig.calls, [], `${word}: the browser is not asked at all`);
    assert.equal(JSON.stringify(options), before, `${word}: options are unchanged by the letter`);
  });
}

const ERROR_NAMES = ['NotAllowedError', 'InvalidStateError', 'AbortError'];
const MALFORMED: [string, unknown][] = [
  ['null', null], ['an object without toJSON', {}], ['a non-function toJSON', {toJSON: 7}],
];
for (const op of OPS) {
  for (const name of ERROR_NAMES) {
    test(`${op.name}: browser ${name} comes through as the same object`, async () => {
      const word = `${op.name}: ${name}`;
      const error = Object.assign(new Error('the browser refused'), {name});
      const rig = play(({plans}) => { plans[op.act] = {error, reject: true}; });
      assert.equal(await rejection(rig.device[op.name](op.good(), SIGNAL), word), error, word);
    });
  }
  test(`${op.name}: a parser exception comes through as the same object`, async () => {
    const word = `${op.name}: parser exception`;
    const error = new Error('the parser refused');
    const rig = play(({plans}) => { plans[op.parse] = {error}; });
    assert.equal(await rejection(rig.device[op.name](op.good(), SIGNAL), word), error, word);
  });
  for (const [kind, credential] of MALFORMED) {
    test(`${op.name}: ${kind} is an Error rejection`, async () => {
      const word = `${op.name}: ${kind}`;
      const rig = play(({plans}) => { plans[op.act] = {value: credential}; });
      const error = await rejection(rig.device[op.name](op.good(), SIGNAL), word);
      assert.ok(error instanceof Error, word);
    });
  }
  test(`${op.name}: a throwing toJSON rejects`, async () => {
    const word = `${op.name}: toJSON throws`;
    const error = new Error('toJSON failed');
    const rig = play(({plans}) => { plans.toJSON = {error}; });
    assert.equal(await rejection(rig.device[op.name](op.good(), SIGNAL), word), error, word);
  });
}

test('nothing is kept: availability, parsing and credential operations happen afresh', async () => {
  const word = 'nothing is kept between calls';
  const rig = play();
  assert.equal(await rig.device.can(), true, word);
  rig.plans.available = {value: false};
  assert.equal(await rig.device.can(), false, word);
  const expected: Name[] = ['available', 'available'];
  for (const op of OPS) {
    for (let count = 0; count < 2; count += 1) {
      const options = op.good();
      if (count === 1) options.challenge = `${'_-90Za'.repeat(7)}8`;
      await rig.device[op.name](options, SIGNAL);
      expected.push(op.parse, op.act, 'toJSON');
    }
  }
  assert.deepEqual(rig.calls.map((call) => call.name), expected, word);
});
test('nothing is logged', async (t) => {
  const written: string[] = [];
  for (const method of ['debug', 'error', 'info', 'log', 'warn'] as const) {
    t.mock.method(console, method, () => { written.push(method); });
  }
  const rig = play();
  await rig.device.can();
  for (const op of OPS) await rig.device[op.name](op.good(), SIGNAL);
  await rejection(rig.device.sign({}, SIGNAL), 'nothing is logged');
  assert.deepEqual(written, [], 'nothing is logged on success or refusal');
});
