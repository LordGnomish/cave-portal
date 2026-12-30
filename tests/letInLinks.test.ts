// The link, looking again, signing out, and stop.
import assert from 'node:assert/strict';
import type {LetInTools, NewLink, Seen, Trouble, Wish} from '../src/lib/letIn.ts';
import {
  LINK, LINK2, DIGITS, good, no, LOST, BAD, askS, errS, neverS, signOk, signNever, pauseS, pauseNever, meS, peopleS,
  toYesS, yesS, doneS, inviteS, goOn, signOut, inviteW, acceptW, refuseW, takeKeyW, feed, press, stopM, adv, yesFlow,
  ownerP, bobW, bobK, carolP, daveP, P_BOBW, P_QUIET, P_CAROL, M0, M241, OTHER, busy, out, lost, selfP, selfW, lockP,
  ppl, way, playAll, type Move,
} from './letInStage.ts';

// 10. The link.
const inviteHead2: Move[] = [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW(null, 'Carol')), ...yesFlow,
  feed(inviteS('carol1', LINK)), feed(peopleS(P_CAROL()))];
const inviteAsks = ['me', 'people', 'to-yes', 'yes', 'invite', 'people'];
const invitePages = (): Seen[] => [busy, ppl(M0, P_QUIET(), null, false, false, null),
  ppl(M0, P_QUIET(), null, false, true, null), ppl(M0, P_CAROL(), {person: 'carol1', link: LINK}, false, false, null)];
way({word: 'the link goes when a good people says that this person has waits',
  drive: [...inviteHead2, feed(pauseS), feed(peopleS([ownerP(), bobK(), carolP({digits: '654321', accepted: false})]))],
  pages: [...invitePages(),
    ppl(M0, [ownerP(), bobK(), carolP({digits: '654321', accepted: false})], null, false, false, null)],
  asks: [...inviteAsks, 'people']});
way({word: 'the link goes when a good people says that this person does not stand there any more',
  drive: [...inviteHead2, feed(pauseS), feed(peopleS(P_QUIET()))],
  pages: [...invitePages(), ppl(M0, P_QUIET(), null, false, false, null)], asks: [...inviteAsks, 'people']});
way({word: 'the link goes with a good refuse for this person',
  drive: [...inviteHead2, press(refuseW('carol1')), feed(pauseS), feed(doneS('refuse')), feed(peopleS(P_CAROL()))],
  pages: [...invitePages(), ppl(M0, P_CAROL(), {person: 'carol1', link: LINK}, false, true, null),
    ppl(M0, P_CAROL(), null, false, false, null)],
  asks: [...inviteAsks, 'refuse', 'people']});
way({word: 'the next good invite brings the next link',
  drive: [...inviteHead2, press(inviteW(null, 'Dave')), feed(pauseS), ...yesFlow, feed(inviteS('dave1', LINK2)),
    feed(peopleS([ownerP(), bobK(), carolP(), daveP()]))],
  pages: [...invitePages(), ppl(M0, P_CAROL(), {person: 'carol1', link: LINK}, false, true, null),
    ppl(M0, [ownerP(), bobK(), carolP(), daveP()], {person: 'dave1', link: LINK2}, false, false, null)],
  asks: [...inviteAsks, 'to-yes', 'yes', 'invite', 'people'],
  check: (rig) => {
    assert.equal(rig.signals.length, 2, rig.word);
    assert.ok(rig.signals[0] === rig.signals[1], `${rig.word}: the device gets the same signal each time`);
  }});
way({word: 'the link stands at 299999 ms after the invite question and goes at 300000',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), press(inviteW(null, 'Carol')), feed(pauseS), ...yesFlow,
    feed(inviteS('carol1', LINK)), feed(peopleS([...P_BOBW(), carolP()])), adv(240001), feed(pauseS),
    press(takeKeyW('bob01', 'key2')), ...yesFlow, feed(peopleS([...P_BOBW(), carolP()])), feed(doneS('take-key')),
    feed(peopleS([...P_BOBW(), carolP()])), adv(59998), feed(pauseS),
    feed(peopleS([ownerP(), bobW(DIGITS, true), carolP()])), adv(1), feed(pauseS),
    feed(peopleS([ownerP(), bobW(DIGITS, true), carolP()]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [...P_BOBW(), carolP()], {person: 'carol1', link: LINK}, false, false, null),
    ppl(M0, [...P_BOBW(), carolP()], {person: 'carol1', link: LINK}, true, false, null),
    ppl(M0, [...P_BOBW(), carolP()], {person: 'carol1', link: LINK}, true, true, null),
    ppl(M0, [...P_BOBW(), carolP()], {person: 'carol1', link: LINK}, false, false, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true), carolP()], {person: 'carol1', link: LINK}, false, false, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true), carolP()], null, false, false, null)],
  asks: ['me', 'people', 'to-yes', 'yes', 'invite', 'people', 'to-yes', 'yes', 'people', 'take-key', 'people',
    'people', 'people']});

// 11. Looking again.
way({word: 'looking again: every 2000 ms while somebody has waits; 400 and lost are said at once; 401 is out',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(peopleS([ownerP(), bobW(DIGITS, true)])),
    feed(pauseS), feed(askS('people', no(400))), feed(pauseS), feed(askS('people', LOST)), feed(pauseS),
    feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, 'lost'), out],
  asks: ['me', 'people', 'people', 'people', 'people', 'people'],
  check: (rig) => assert.deepStrictEqual(rig.events.map((e) => e.kind),
    ['page', 'ask', 'ask', 'page', 'pause', 'ask', 'page', 'pause', 'ask', 'page', 'pause', 'ask', 'pause', 'ask',
      'page'],
    rig.word)});
way({word: 'looking again: a good answer that would show the same page again is not shown twice in a row',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(peopleS(P_BOBW())), feed(pauseS),
    feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), out],
  asks: ['me', 'people', 'people', 'people'], pauses: 2});
way({word: 'looking again: not when there is no link and nobody has waits',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null)], asks: ['me', 'people'], pauses: 0});
way({word: 'looking again: a 403 to the polling people makes the stale refused page, nothing more by itself',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(askS('people', no(403)))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, true, false, 'refused')],
  asks: ['me', 'people', 'people'], pauses: 1});

// 12. Looking again ends when the last yes is too old.
way({word: 'looking again ends when the last yes is too old: stale true, nothing asked, go-on begins it again',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), adv(240001), feed(pauseS), press(goOn), ...yesFlow,
    feed(peopleS([ownerP(), bobW('654321', false)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, true, false, null),
    ppl(M0, P_BOBW(), null, true, true, null), ppl(M0, [ownerP(), bobW('654321', false)], null, false, false, null)],
  asks: ['me', 'people', 'to-yes', 'yes', 'people']});

// 13. An answer that is on its way when a wish begins changes nothing.
way({word: 'a people answer that comes in while a wish works changes nothing, the pauses begin again after it',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), press(acceptW('bob01', DIGITS)),
    feed(peopleS(P_BOBW())), feed(doneS('accept')), feed(peopleS([ownerP(), bobW(DIGITS, true)]))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, true, null),
    ppl(M0, [ownerP(), bobW(DIGITS, true)], null, false, false, null)],
  asks: ['me', 'people', 'people', 'accept', 'people'],
  check: (rig) => assert.deepStrictEqual(rig.events.map((e) => e.kind),
    ['page', 'ask', 'ask', 'page', 'pause', 'ask', 'page', 'ask', 'ask', 'page', 'pause'], rig.word)});

// 14. sign-out from self, locked and people.
way({word: 'sign-out from self: good leads to out',
  drive: [feed(meS(OTHER)), press(signOut), feed(doneS('sign-out'))],
  pages: [busy, selfP(OTHER), selfW(OTHER), out],
  askLog: [['me', {}], ['sign-out', {}]]});
way({word: 'sign-out from self: 401 leads to out',
  drive: [feed(meS(OTHER)), press(signOut), feed(askS('sign-out', no(401)))],
  pages: [busy, selfP(OTHER), selfW(OTHER), out], asks: ['me', 'sign-out']});
for (const kind of ['400', '403', '503', 'lost'] as const) {
  way({word: `sign-out from self answers ${kind}: the page stays with works false and trouble lost`,
    drive: [feed(meS(OTHER)), press(signOut), feed(askS('sign-out', BAD[kind]))],
    pages: [busy, selfP(OTHER), selfW(OTHER), {page: 'self', me: OTHER, works: false, trouble: 'lost'}],
    asks: ['me', 'sign-out']});
}
way({word: 'sign-out from locked: good leads to out',
  drive: [feed(meS(M241)), press(signOut), feed(doneS('sign-out'))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), out], asks: ['me', 'sign-out']});
way({word: 'sign-out from locked answers 503: the page stays with trouble lost',
  drive: [feed(meS(M241)), press(signOut), feed(askS('sign-out', no(503)))],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null), lockP(M241, false, 'lost')],
  asks: ['me', 'sign-out']});
way({word: 'sign-out from people: good leads to out',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(signOut), feed(doneS('sign-out'))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null), out],
  asks: ['me', 'people', 'sign-out']});
way({word: 'sign-out from people answers 400: the page stays with trouble lost',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(signOut), feed(askS('sign-out', no(400)))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, 'lost')],
  asks: ['me', 'people', 'sign-out']});

// 15. stop ends everything.
way({word: 'stop before the first answer: nothing more is shown or asked, a press and a second stop are nothing',
  drive: [stopM, feed(meS(M0)), press(goOn), stopM], pages: [busy], asks: ['me']});
way({word: 'stop while people is on its way: the late answer changes nothing',
  drive: [feed(meS(M0)), stopM, feed(peopleS(P_QUIET())), press(goOn)], pages: [busy], asks: ['me', 'people']});
way({word: 'stop while to-yes is on its way',
  drive: [feed(meS(M241)), press(goOn), stopM, feed(toYesS), feed(signOk), feed(yesS)],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null)], asks: ['me', 'to-yes']});
way({word: 'stop while the device asks: the signal is aborted',
  drive: [feed(meS(M241)), press(goOn), feed(toYesS), feed(signNever), stopM, feed(signOk), press(goOn)],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null)], asks: ['me', 'to-yes'],
  check: (rig) => {
    assert.equal(rig.signals.length, 1, rig.word);
    assert.equal(rig.signals[0].aborted, true, `${rig.word}: the signal is aborted`);
  }});
way({word: 'stop while yes is on its way: the late answer changes nothing',
  drive: [feed(meS(M241)), press(goOn), feed(toYesS), feed(signOk), feed(neverS('yes')), stopM, feed(yesS)],
  pages: [busy, lockP(M241, false, null), lockP(M241, true, null)], asks: ['me', 'to-yes', 'yes']});
way({word: 'stop while a wish question is on its way',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(neverS('take-key')),
    stopM, feed(doneS('take-key'))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null)],
  asks: ['me', 'people', 'take-key']});
way({word: 'stop in a pause: no question comes any more',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseNever), stopM, feed(pauseS), feed(peopleS(P_BOBW()))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null)], asks: ['me', 'people'], pauses: 1});
way({word: 'stop in a pause after the device has signed: the signal is aborted, no page comes any more',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(inviteW(null, 'Carol')), ...yesFlow,
    feed(inviteS('carol1', LINK)), feed(peopleS(P_CAROL())), feed(pauseNever), stopM, feed(pauseS)],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_CAROL(), {person: 'carol1', link: LINK}, false, false, null)],
  asks: inviteAsks, pauses: 1,
  check: (rig) => assert.equal(rig.signals[0]?.aborted, true, `${rig.word}: the signal is aborted`)});

// 16. Nothing throws or rejects to the outside.
way({word: 'a tell that throws changes nothing',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')), feed(doneS('take-key')),
    feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, null)],
  asks: ['me', 'people', 'take-key', 'people'], tellThrows: true});
way({word: 'an ask that rejects on me is lost',
  drive: [feed(errS('me', new Error('the house is down')))], pages: [busy, lost], asks: ['me']});
way({word: 'an ask that rejects on a wish question is lost, and people is asked after it',
  drive: [feed(meS(M0)), feed(peopleS(P_QUIET())), press(takeKeyW('bob01', 'key2')),
    feed(errS('take-key', new Error('the house is down'))), feed(peopleS(P_QUIET()))],
  pages: [busy, ppl(M0, P_QUIET(), null, false, false, null), ppl(M0, P_QUIET(), null, false, true, null),
    ppl(M0, P_QUIET(), null, false, false, 'lost')],
  asks: ['me', 'people', 'take-key', 'people']});
way({word: 'an ask that rejects in the looking again is lost, and the pauses go on',
  drive: [feed(meS(M0)), feed(peopleS(P_BOBW())), feed(pauseS), feed(errS('people', new Error('down'))),
    feed(pauseS), feed(askS('people', no(401)))],
  pages: [busy, ppl(M0, P_BOBW(), null, false, false, null), ppl(M0, P_BOBW(), null, false, false, 'lost'), out],
  asks: ['me', 'people', 'people', 'people']});

playAll();
