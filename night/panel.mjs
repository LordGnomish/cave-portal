import readline from 'node:readline';
import {HomeClient} from '../src/lib/home.ts';

const time = (pair) => ({stopwatch: pair[0], clock: pair[1]});
const lines = readline.createInterface({input: process.stdin, crlfDelay: Infinity});

for await (const line of lines) {
  if (!line.trim()) continue;
  const one = JSON.parse(line);
  const client = new HomeClient(one.site, one.room);
  const trace = [];
  for (const step of one.steps) {
    if (step.do === 'ask') {
      trace.push(client.asks(step.word, time(step.time)));
    } else if (step.do === 'hear') {
      const answer = {...step.answer};
      if (Object.hasOwn(answer, 'bytes')) answer.bytes = Buffer.from(answer.bytes, 'base64');
      client.hears(step.word, answer);
    } else if (step.do === 'show') {
      trace.push(client.shows(time(step.time)));
    } else if (step.do === 'away') {
      client.wasAway();
    } else if (step.do === 'giveUp') {
      client.givesUp();
    }
  }
  const result = {
    n: one.n, place: one.place, kind: one.kind, answer: one.answer, trace,
    over: client.isOver, asking: client.isAsking,
  };
  process.stdout.write(JSON.stringify(result) + '\n');
}
