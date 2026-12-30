// The beginning, a yes, the five wishes, and what counts on which page.
import assert from 'node:assert/strict';
import type {LetInTools, NewLink, Seen, Trouble, Wish} from '../src/lib/letIn.ts';
import type {DoorPerson, Me, Said, Waits} from '../src/lib/askDoor.ts';
import {
  TICKET, OPTIONS, SIGNED, LINK, SESS1, SESS2, SESS_GHOST, DIGITS, good, no, LOST, BAD, askS, errS, signOk, signErr,
  signText, pauseS, meS, peopleS, toYesS, yesS, doneS, inviteS, goOn, signOut, inviteW, acceptW, refuseW, takeKeyW,
  endW, feed, press, adv, yesFlow, ownerP, bobW, bobK, danP, carolP, P_BOBW, P_QUIET, P_CAROL, P_ALL, M0, M240, M241,
  OTHER, busy, out, lost, selfP, lockP, ppl, way, playAll, type Move,
} from './letInStage.ts';

// 1. The beginning.
way({word: 'the beginning: the owner with a yes of 0 seconds comes to people',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null)],
  askLog: [['me', {}], ['people', {}]]});
way({word: 'the beginning: a yes of 240 seconds is still fresh',
  drive: [feed(meS(M240)), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M240, P_QUIET(), null, false, false, null)], asks: ['me', 'people']});
way({word: 'the beginning: a yes of 241 seconds is too old, the owner comes to locked',
  drive: [feed(meS(M241))], pages: [busy, lockP(M241, false, null)], asks: ['me']});
way({word: 'the beginning: a yes of 240 seconds is 240001 ms old one millisecond after the question: locked',
  drive: [adv(1), feed(meS(M240))], pages: [busy, lockP(M240, false, null)], asks: ['me']});
way({word: 'the beginning: somebody who is not the owner comes to self',
  drive: [feed(meS(OTHER))], pages: [busy, selfP(OTHER)], asks: ['me']});
for (const [kind, answer] of Object.entries(BAD)) {
  way({word: `the beginning: me answers ${kind} to ${kind === '401' ? 'out' : 'lost'}`,
    drive: [feed(askS('me', answer))], pages: [busy, kind === '401' ? out : lost], asks: ['me']});
}
way({word: 'the beginning: the me question rejects, that is lost',
  drive: [feed(errS('me', new Error('the house is down')))], pages: [busy, lost], asks: ['me']});
for (const [kind, answer] of Object.entries(BAD)) {
  const page = kind === '401' ? out : kind === '403' ? lockP(M0, false, 'refused') : lost;
  way({word: `the beginning: people answers ${kind}`,
    drive: [feed(meS(M0)), feed(askS('people', answer))], pages: [busy, page], asks: ['me', 'people']});
}

// 2. go-on.
way({word: 'go-on on lost shows busy and begins again from the beginning',
  drive: [feed(meS(M0)), feed(askS('people', no(400))), press(goOn), feed(meS(M0)), feed(peopleS(P_QUIET()))],
  pages: [busy, lost, busy, ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'me', 'people']});
way({word: 'go-on on locked with an old yes gets a new yes and then asks people',
  drive: [feed(meS(M241)), press(goOn), ...yesFlow, feed(peopleS(P_QUIET()))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), ppl(M241, P_QUIET(), null, false, false, null)],
  askLog: [['me', {}], ['to-yes', {}], ['yes', {ticket: TICKET, signed: SIGNED}], ['people', {}]],
  check: (rig) => {
    assert.equal(rig.signals.length, 1, rig.word);
    assert.deepStrictEqual(rig.signOptions(), [OPTIONS], rig.word);
  }});
way({word: 'go-on on people with a young yes asks people without a new yes',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(goOn), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'people']});
way({word: 'go-on on people with an old yes gets a new yes first',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(240001), press(goOn), ...yesFlow, feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'to-yes', 'yes', 'people']});

// 3. The yes: the device rejects, and to-yes and yes with every answer that is not good.
const inviteHead: Move[] = [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW(null, 'Carol'))];
const headPages = (): Seen[] => [busy, ppl(M0, P_QUIET(), null, false, false, null),
  ppl(M0, P_QUIET(), null, false, true, null)];
for (const [label, step] of [['an error', signErr], ['a text', signText]] as const) {
  way({word: `the yes: the device rejects with ${label}: stopped, and the wish is not asked`,
    drive: [...inviteHead, feed(toYesS), feed(step)],
    pages: [...headPages(), ppl(M0, P_QUIET(), null, false, false, 'stopped')],
    asks: ['me', 'people', 'to-yes']});
}
for (const [kind, answer] of Object.entries(BAD)) {
  way({word: `the yes: to-yes answers ${kind} to ${kind === '401' ? 'out' : 'lost'}, the wish is not asked`,
    drive: [...inviteHead, feed(askS('to-yes', answer))],
    pages: [...headPages(), kind === '401' ? out : ppl(M0, P_QUIET(), null, false, false, 'lost')],
    asks: ['me', 'people', 'to-yes']});
}
for (const [kind, answer] of Object.entries(BAD)) {
  const trouble = kind === '403' ? 'refused' : 'lost';
  way({word: `the yes: yes answers ${kind} to ${kind === '401' ? 'out' : trouble}, the wish is not asked`,
    drive: [...inviteHead, feed(toYesS), feed(signOk), feed(askS('yes', answer))],
    pages: [...headPages(), kind === '401' ? out : ppl(M0, P_QUIET(), null, false, false, trouble as Trouble)],
    asks: ['me', 'people', 'to-yes', 'yes']});
}
way({word: 'the yes: go-on on locked whose to-yes is lost stays on locked with trouble lost',
  drive: [feed(meS(M241)), press(goOn), feed(askS('to-yes', LOST))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), lockP(M241, false, 'lost')],
  asks: ['me', 'to-yes']});

// 4. The clock: the age of a yes, counted from the moment before the question.
way({word: 'the clock: a yes that is 240000 ms old, counted before the question yes, is still fresh',
  drive: [feed(meS(M241)), press(goOn), ...yesFlow, feed(peopleS(P_QUIET())), adv(240000),
    press(takeKeyW('bob01', 'key2')), feed(peopleS(P_QUIET())), feed(doneS('take-key')), feed(peopleS(P_QUIET()))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), ppl(M241, P_QUIET(), null, false, false, null),
    ppl(M241, P_QUIET(), null, false, true, null), ppl(M241, P_QUIET(), null, false, false, null)],
  asks: ['me', 'to-yes', 'yes', 'people', 'people', 'take-key', 'people']});
way({word: 'the clock: a yes that is 240001 ms old gets a new one before the wish',
  drive: [feed(meS(M241)), press(goOn), ...yesFlow, feed(peopleS(P_QUIET())), adv(240001),
    press(takeKeyW('bob01', 'key2')), ...yesFlow, feed(peopleS(P_QUIET())), feed(doneS('take-key')),
    feed(peopleS(P_QUIET()))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), ppl(M241, P_QUIET(), null, false, false, null),
    ppl(M241, P_QUIET(), null, false, true, null), ppl(M241, P_QUIET(), null, false, false, null)],
  asks: ['me', 'to-yes', 'yes', 'people', 'to-yes', 'yes', 'people', 'take-key', 'people'],
  check: (rig) => {
    assert.equal(rig.signals.length, 2, rig.word);
    assert.ok(rig.signals[0] === rig.signals[1], `${rig.word}: the device gets the same signal each time`);
  }});
way({word: 'the clock: the moment of a yes is the moment before the question yes, not the answer',
  drive: [feed(meS(M241)), press(goOn), feed(toYesS), feed(signOk), adv(1), feed(yesS),
    feed(peopleS(P_QUIET())), adv(240000), press(takeKeyW('bob01', 'key2')), ...yesFlow,
    feed(peopleS(P_QUIET())), feed(doneS('take-key')), feed(peopleS(P_QUIET()))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), ppl(M241, P_QUIET(), null, false, false, null),
    ppl(M241, P_QUIET(), null, false, true, null), ppl(M241, P_QUIET(), null, false, false, null)],
  asks: ['me', 'to-yes', 'yes', 'people', 'to-yes', 'yes', 'people', 'take-key', 'people']});

// 5. The five wishes with a good answer.
way({word: 'invite with a good answer: a new yes even when the last one is young, then the link stands',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW(null, 'Carol')), ...yesFlow,
    feed(inviteS('carol1', LINK)), feed(peopleS(P_CAROL()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_CAROL(), {person: 'carol1', link: LINK}, false, false, null)],
  askLog: [['me', {}], ['people', {}], ['to-yes', {}], ['yes', {ticket: TICKET, signed: SIGNED}],
    ['invite', {person: null, name: 'Carol'}], ['people', {}]],
  pauses: 1});
way({word: 'invite for a person who stands there carries his person in the question',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW('bob01', 'Bobby')), ...yesFlow,
    feed(inviteS('bob01', LINK)), feed(peopleS([ownerP(), bobK()]))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, [ownerP(), bobK()], {person: 'bob01', link: LINK}, false, false, null)],
  asks: ['me', 'people', 'to-yes', 'yes', 'invite', 'people'],
  askLog: [['me', {}], ['people', {}], ['to-yes', {}], ['yes', {ticket: TICKET, signed: SIGNED}],
    ['invite', {person: 'bob01', name: 'Bobby'}], ['people', {}]]});
way({word: 'accept with a good answer: the digits go out, then people, then the page',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), press(acceptW('bob01', DIGITS)), feed(pauseS),
    feed(doneS('accept')), feed(peopleS([ownerP(), bobW(DIGITS, true)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, null)],
  askLog: [['me', {}], ['people', {}], ['accept', {person: 'bob01', digits: DIGITS}], ['people', {}]]});
way({word: 'refuse with a good answer: the person goes out, then people',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), press(refuseW('bob01')), feed(pauseS), feed(doneS('refuse')),
    feed(peopleS([ownerP(), danP()]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), danP()], null, false, false, null)],
  asks: ['me', 'people', 'refuse', 'people'],
  askLog: [['me', {}], ['people', {}], ['refuse', {person: 'bob01'}], ['people', {}]]});
way({word: 'take-key with a good answer: person and key go out, then people',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(doneS('take-key')),
    feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  askLog: [['me', {}], ['people', {}], ['take-key', {person: 'bob01', key: 'key2'}], ['people', {}]],
  pauses: 0});
way({word: 'end with a good answer: the session goes out, then people',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(endW(SESS2)), feed(doneS('end')), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  askLog: [['me', {}], ['people', {}], ['end', {session: SESS2}], ['people', {}]]});
way({word: 'after a wish the people is asked without a new yes even when the last one has gone old',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), adv(300000),
    feed(doneS('take-key')), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'people']});

// 6. The five wishes with every answer that is not good, and a people after them that is not good.
const wishList: [string, Wish, string, boolean][] = [
  ['invite', inviteW(null, 'Carol'), 'invite', false],
  ['accept', acceptW('bob01', DIGITS), 'accept', true],
  ['refuse', refuseW('bob01'), 'refuse', true],
  ['take-key', takeKeyW('bob01', 'key2'), 'take-key', false],
  ['end', endW(SESS2), 'end', false],
];
const peopleBad: [string, Said<unknown>][] = [['lost', LOST], ['400', no(400)], ['503', no(503)]];
let badIx = 0;
for (const [label, wish, name, loopPage] of wishList) {
  const people = loopPage ? P_BOBW() : P_QUIET();
  const base: Move[] = [feed(meS(M0)), feed(peopleS(people)), press(wish)];
  if (label === 'invite') base.push(...yesFlow);
  if (loopPage) base.push(feed(pauseS));
  const headP = ppl(M0, people, null, false, false, null);
  const worksP = ppl(M0, people, null, false, true, null);
  const pre = label === 'invite' ? ['me', 'people', 'to-yes', 'yes'] : ['me', 'people'];
  for (const [kind, answer] of Object.entries(BAD)) {
    if (kind === '401') {
      way({word: `${label} answers 401: out, and no people is asked after it`,
        drive: [...base, feed(askS(name, answer))], pages: [busy, headP, worksP, out], asks: [...pre, name]});
    } else if (kind === '403') {
      way({word: `${label} answers 403: people with stale true and trouble refused, nothing more by itself`,
        drive: [...base, feed(askS(name, answer))],
        pages: [busy, headP, worksP, ppl(M0, people, null, true, false, 'refused')],
        asks: [...pre, name], pauses: loopPage ? 1 : 0});
    } else {
      const [plabel, pBad] = peopleBad[badIx++ % 3];
      way({word: `${label} answers ${kind} and the people after it answers ${plabel}: old people, trouble lost`,
        drive: [...base, feed(askS(name, answer)), feed(askS('people', pBad))],
        pages: [busy, headP, worksP, ppl(M0, people, null, false, false, 'lost')],
        asks: [...pre, name, 'people']});
    }
  }
  const [plabel, pBad] = peopleBad[badIx++ % 3];
  const goodAns = label === 'invite' ? inviteS('carol1', LINK) : doneS(name);
  const link = label === 'invite' ? {person: 'carol1', link: LINK} : null;
  way({word: `${label} is good but the people after it answers ${plabel}: old people, trouble lost` +
    `${label === 'invite' ? ', but the link stands' : ''}`,
    drive: [...base, feed(goodAns), feed(askS('people', pBad))],
    pages: [busy, headP, worksP, ppl(M0, people, link, false, false, 'lost')],
    asks: [...pre, name, 'people']});
}
way({word: 'take-key is good but the people after it answers 401: out',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(doneS('take-key')),
    feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null), out],
  asks: ['me', 'people', 'take-key', 'people']});
way({word: 'take-key answers 400 and the people after it answers 403: stale refused page',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(askS('take-key', no(400))),
    feed(askS('people', no(403)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, true, false, 'refused')],
  asks: ['me', 'people', 'take-key', 'people']});

// 7. After a 403 the next wish begins with a new yes although the last one was young.
way({word: 'after a 403 the next wish begins with a new yes although the last one was young, nothing by itself',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), press(takeKeyW('bob01', 'key2')), feed(pauseS),
    feed(askS('take-key', no(403))), press(takeKeyW('bob01', 'key2')), ...yesFlow, feed(peopleS(P_BOBW())),
    feed(doneS('take-key')), feed(peopleS([ownerP(), bobK()]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, P_BOBW(), null, true, false, 'refused'), ppl(M0, P_BOBW(), null, true, true, null),
    ppl(M0, [ownerP(), bobK()], null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'to-yes', 'yes', 'people', 'take-key', 'people'],
  pauses: 1,
  check: (rig) => assert.equal(rig.signals.length, 1, rig.word)});

// 8. Wishes that do not count, and wishes that name what does not stand there.
way({word: 'on self only sign-out counts: the other wishes are nothing',
  drive: [feed(meS(OTHER)), press(goOn), press(inviteW(null, 'Anna')), press(acceptW('other1', DIGITS)),
    press(refuseW('other1')), press(takeKeyW('other1', 'k1')), press(endW(SESS1))],
  pages: [busy, selfP(OTHER)], asks: ['me']});
way({word: 'on locked only go-on and sign-out count: the five wishes are nothing',
  drive: [feed(meS(M241)), press(inviteW(null, 'Anna')), press(acceptW('bob01', DIGITS)), press(refuseW('bob01')),
    press(takeKeyW('bob01', 'key2')), press(endW(SESS2))],
  pages: [busy, lockP(M241, false, null)], asks: ['me']});
way({word: 'on lost only go-on counts: sign-out and the five wishes are nothing',
  drive: [feed(askS('me', no(400))), press(signOut), press(inviteW(null, 'Anna')), press(acceptW('bob01', DIGITS)),
    press(refuseW('bob01')), press(takeKeyW('bob01', 'key2')), press(endW(SESS2))],
  pages: [busy, lost], asks: ['me']});
way({word: 'on out nothing counts any more',
  drive: [feed(askS('me', no(401))), press(goOn), press(signOut), press(inviteW(null, 'Anna'))],
  pages: [busy, out], asks: ['me']});
way({word: 'on busy, before the first answer, a press is nothing',
  drive: [press(goOn), feed(meS(OTHER))], pages: [busy, selfP(OTHER)], asks: ['me']});
way({word: 'wishes that name what does not stand on the page are nothing',
  drive: [feed(meS(M0)), feed(peopleS(P_ALL())), press(inviteW(null, 'Anna ')), press(inviteW(null, '')),
    press(inviteW(null, 'A'.repeat(61))), press(inviteW('ghost', 'Anna')), press(acceptW('ghost', DIGITS)),
    press(acceptW('bob01', '654321')), press(acceptW('carol1', '999999')), press(acceptW('dan01', DIGITS)),
    press(refuseW('dan01')), press(takeKeyW('bob01', 'k1')), press(takeKeyW('ghost', 'key2')), press(endW(SESS_GHOST)),
    press(acceptW('bob01', DIGITS)), feed(pauseS), feed(doneS('accept')),
    feed(peopleS([ownerP(), bobW(DIGITS, true), carolP({digits: '999999', accepted: true}), danP()]))],
  pages: [busy, ppl(M0, P_ALL(), null, false, false, null), ppl(M0, P_ALL(), null, false, true, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true), carolP({digits: '999999', accepted: true}), danP()], null, false, false,
      null)],
  asks: ['me', 'people', 'accept', 'people']});

// 9. Two wishes in a row, and one from inside of tell.
way({word: 'two wishes in a row: only the first one counts',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), press(endW(SESS2)),
    feed(doneS('take-key')), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'people']});
way({word: 'a wish pressed from inside of tell while a wish works is nothing',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(doneS('take-key')),
    feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'people'], insideTell: endW(SESS2)});

playAll();
