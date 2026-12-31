// The owner with a list that can be old. The house says first who is there now, and a wish that does not fit to that is
// not asked.
import type {Said} from '../src/lib/askDoor.ts';
import type {Wish} from '../src/lib/letIn.ts';
import {
  acceptW, adv, askS, bobK, bobW, busy, danP, DIGITS, doneS, endW, feed, goOn, inviteS, inviteW, LINK, lockP, LOST,
  M0, M241, meS, no, out, ownerP, P_ALL, P_BOBW, P_CAROL, P_QUIET, pauseS, peopleS, playAll, ppl, press, refuseW,
  SESS2, SIGNED, signOk, takeKeyW, TICKET, toYesS, way, yesFlow, yesS,
} from './letInStage.ts';

const OLD = 240001;
const bobAlone = () => [ownerP(), {...bobK(), keys: []}];
const withoutTheSession = () => [{...ownerP(), sessions: ownerP().sessions.slice(0, 1)}, bobK()];

const NOT_ANY_MORE: [string, Wish, ReturnType<typeof P_BOBW>, ReturnType<typeof P_BOBW>][] = [
  ['accept, and the digits are others now', acceptW('bob01', DIGITS), P_BOBW(), [ownerP(), bobW('654321', false)]],
  ['accept, and nobody waits any more', acceptW('bob01', DIGITS), P_BOBW(), P_QUIET()],
  ['refuse, and nobody waits any more', refuseW('bob01'), P_BOBW(), P_QUIET()],
  ['take-key, and the key is gone', takeKeyW('bob01', 'key2'), P_QUIET(), bobAlone()],
  ['end, and the session is over', endW(SESS2), P_QUIET(), withoutTheSession()],
  ['invite for somebody who is gone', inviteW('dan01', 'Dan'), [ownerP(), danP()], [ownerP()]],
];
for (const [word, wish, before, after] of NOT_ANY_MORE) {
  // While somebody waits, the page is in a pause between two looks.
  const pause = before.some(({waits}) => waits !== null) ? [feed(pauseS)] : [];
  way({word: `an old list: ${word}: the wish is not asked, and the new list stands there`,
    drive: [feed(meS(M0)), feed(peopleS(before)), adv(OLD), press(wish), ...pause, ...yesFlow,
      feed(peopleS(after))],
    pages: [busy, ppl(M0, before, null, false, false, null), ppl(M0, before, null, false, true, null),
      ppl(M0, after, null, false, false, 'stopped')],
    asks: ['me', 'people', 'to-yes', 'yes', 'people']});
}

way({word: 'an old list: the digits are still the same, so the accept goes',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), adv(OLD), press(acceptW('bob01', DIGITS)), feed(pauseS), ...yesFlow,
    feed(peopleS(P_BOBW())), feed(doneS('accept')), feed(peopleS([ownerP(), bobW(DIGITS, true)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, null)],
  askLog: [['me', {}], ['people', {}], ['to-yes', {}], ['yes', {ticket: TICKET, signed: SIGNED}], ['people', {}],
    ['accept', {person: 'bob01', digits: DIGITS}], ['people', {}]]});

way({word: 'an old list: the house says no to a wish that fits: the new list stands there, and not the old one',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(OLD), press(takeKeyW('bob01', 'key2')), ...yesFlow,
    feed(peopleS(P_CAROL())), feed(askS('take-key', no(403)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_CAROL(), null, true, false, 'refused')],
  asks: ['me', 'people', 'to-yes', 'yes', 'people', 'take-key']});

const NO_LIST: [string, Said<unknown>][] = [['400', no(400)], ['503', no(503)], ['lost', LOST]];
for (const [word, answer] of NO_LIST) {
  way({word: `an old list: the people after the new yes answer ${word}: the wish is not asked`,
    drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(OLD), press(takeKeyW('bob01', 'key2')), ...yesFlow,
      feed(askS('people', answer))],
    pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
      ppl(M0, P_QUIET(), null, false, false, 'lost')],
    asks: ['me', 'people', 'to-yes', 'yes', 'people']});
}
way({word: 'an old list: the people after the new yes answer 401: out, and the wish is not asked',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(OLD), press(takeKeyW('bob01', 'key2')), ...yesFlow,
    feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null), out],
  asks: ['me', 'people', 'to-yes', 'yes', 'people']});
way({word: 'an old list: the people after the new yes answer 403: a new yes is needed, and the wish is not asked',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(OLD), press(takeKeyW('bob01', 'key2')), ...yesFlow,
    feed(askS('people', no(403)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, true, false, 'refused')],
  asks: ['me', 'people', 'to-yes', 'yes', 'people']});

way({word: 'an invite with a young yes and a young list asks for the device, but not for the list once more',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW(null, 'Carol')), ...yesFlow,
    feed(inviteS('carol1', LINK)), feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null), out],
  asks: ['me', 'people', 'to-yes', 'yes', 'invite', 'people']});

// A young yes says nothing about the list.
way({word: 'a list of 5000 ms is young enough: the wish goes without another look',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(5000), press(takeKeyW('bob01', 'key2')), feed(doneS('take-key')),
    feed(peopleS(bobAlone()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, bobAlone(), null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'people']});
way({word: 'a list of 5001 ms is looked at again first, without a new yes, and the key is gone',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(5001), press(takeKeyW('bob01', 'key2')),
    feed(peopleS(bobAlone()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, bobAlone(), null, false, false, 'stopped')],
  asks: ['me', 'people', 'people']});
way({word: 'after a look without an answer the next wish looks again first, and the digits are others now',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(askS('people', LOST)),
    press(acceptW('bob01', DIGITS)), feed(pauseS), feed(peopleS([ownerP(), bobW('654321', false)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, false, 'lost'),
    ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), bobW('654321', false)], null, false, false, 'stopped')],
  asks: ['me', 'people', 'people', 'people']});
way({word: 'after a wish whose list got lost the next wish looks again first, and goes when it still fits',
  drive: [feed(meS(M0)), feed(peopleS(P_ALL())), press(refuseW('bob01')), feed(pauseS), feed(doneS('refuse')),
    feed(askS('people', LOST)), press(takeKeyW('bob01', 'key2')), feed(pauseS), feed(peopleS(P_ALL())),
    feed(doneS('take-key')), feed(peopleS([ownerP()]))],
  pages: [busy, ppl(M0, P_ALL(), null, false, false, null), ppl(M0, P_ALL(), null, false, true, null),
    ppl(M0, P_ALL(), null, false, false, 'lost'), ppl(M0, P_ALL(), null, false, true, null),
    ppl(M0, [ownerP()], null, false, false, null)],
  asks: ['me', 'people', 'refuse', 'people', 'people', 'take-key', 'people']});
way({word: 'the age of a list counts from the question and not from the answer',
  drive: [feed(meS(M0)), adv(1), feed(peopleS(P_QUIET())), adv(5000), press(takeKeyW('bob01', 'key2')),
    feed(peopleS(bobAlone()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, bobAlone(), null, false, false, 'stopped')],
  asks: ['me', 'people', 'people']});
for (const [took, goes] of [[5000, true], [5001, false]] as const) {
  way({word: `a new list whose answer took ${took} ms: the wish ${goes ? 'goes' : 'is not asked'}`,
    drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), adv(5001), press(takeKeyW('bob01', 'key2')), adv(took),
      feed(peopleS(P_QUIET())), ...(goes ? [feed(doneS('take-key')), feed(peopleS(bobAlone()))] : [])],
    pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
      goes ? ppl(M0, bobAlone(), null, false, false, null) : ppl(M0, P_QUIET(), null, false, false, 'lost')],
    asks: ['me', 'people', 'people', ...(goes ? ['take-key', 'people'] : [])]});
}
way({word: 'the age of a list that was asked for by hand counts from the question too',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(goOn), adv(3000), feed(peopleS(P_QUIET())), adv(3000),
    press(takeKeyW('bob01', 'key2')), feed(peopleS(bobAlone()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, bobAlone(), null, false, false, 'stopped')],
  asks: ['me', 'people', 'people', 'people']});
way({word: 'the age of a list that came with a look counts from the question too',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), adv(3000), feed(peopleS(P_BOBW())), adv(3000),
    press(acceptW('bob01', DIGITS)), feed(pauseS), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, 'stopped')],
  asks: ['me', 'people', 'people', 'people']});
way({word: 'a look that has got an answer makes the list young again',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), adv(4000), feed(pauseS), feed(peopleS(P_BOBW())), adv(4000),
    press(acceptW('bob01', DIGITS)), feed(pauseS), feed(doneS('accept')),
    feed(peopleS([ownerP(), bobW(DIGITS, true)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, null)],
  asks: ['me', 'people', 'people', 'accept', 'people']});

// The clock.
way({word: 'an invite whose yes took ten seconds looks again first',
  drive: [feed(meS(M0)), feed(peopleS([ownerP(), danP()])), press(inviteW('dan01', 'Dan')), feed(toYesS), adv(10000),
    feed(signOk), feed(yesS), feed(peopleS([ownerP()]))],
  pages: [busy, ppl(M0, [ownerP(), danP()], null, false, false, null),
    ppl(M0, [ownerP(), danP()], null, false, true, null), ppl(M0, [ownerP()], null, false, false, 'stopped')],
  asks: ['me', 'people', 'to-yes', 'yes', 'people']});
way({word: 'a clock that went back by a minute: the yes does not count, and the list is asked anew',
  drive: [feed(meS(M241)), press(goOn), ...yesFlow, feed(peopleS(P_QUIET())), adv(-60000),
    press(takeKeyW('bob01', 'key2')), ...yesFlow, feed(peopleS(P_QUIET())), feed(doneS('take-key')),
    feed(peopleS(bobAlone()))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), ppl(M241, P_QUIET(), null, false, false, null),
    ppl(M241, P_QUIET(), null, false, true, null), ppl(M241, bobAlone(), null, false, false, null)],
  asks: ['me', 'to-yes', 'yes', 'people', 'to-yes', 'yes', 'people', 'take-key', 'people']});

// Looking again.
way({word: 'looking again: no answer is said at once, and the next good one takes it back',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(askS('people', LOST)), feed(pauseS),
    feed(askS('people', no(503))), feed(pauseS), feed(peopleS(P_BOBW()))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, false, 'lost'),
    ppl(M0, P_BOBW(), null, false, false, null)],
  asks: ['me', 'people', 'people', 'people', 'people']});

playAll();
