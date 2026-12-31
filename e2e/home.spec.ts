// Looks at the page /home in a real browser. The homes come out of inventedHome.ts, so nobody asks a real one.
import {expect, test, type Page, type Request} from '@playwright/test';
import {inventedHome, type Room} from '../src/lib/inventedHome.ts';

const KITCHEN: Room[] = [['Kitchen', [21.5, 45, 612], [['Ceiling', true, 75], ['Stove', true, 25],
  ['Sink', false, 50], ['Shelf', true, 60, 'silent'], ['Door', true, 100, 'strange']]]];
test.use({locale: 'de-DE'}); // The page has no words in this language. So it speaks English.

// Opens the page, in which time stands still. home.open() says what is on its way, and home.wrong has every address that is
// not the one of the test server. That server has no line, so the page gets a 404 for it.
async function visit(page: Page, address: string, answers = inventedHome(KITCHEN).fetcher) {
  const [requests, wrong] = [new Set<Request>(), [] as string[]];
  const ends = (request: Request) => requests.delete(request);
  page.on('request', (request) => requests.add(request)).on('requestfinished', ends).on('requestfailed', ends);
  page.on('request', (request) => request.url().startsWith('http://127.0.0.1:4173/') || wrong.push(request.url()));
  const home = {answers, wrong, open: () => [...requests].map((request) => /\w+(?=\?|$)/.exec(request.url())![0]).sort()};
  await page.route('**/api/home/v2/*?ask=*', async (route) => {
    const {pathname, search} = new URL(route.request().url());
    const answer = await home.answers(pathname + search, {});
    await route.fulfill({status: answer.status, contentType: 'application/json', body: await answer.text()});
  });
  await page.clock.pauseAt('2030-01-01');
  await page.goto(address);
  await expect(page.getByRole('status')).toBeAttached();
  await page.clock.runFor(1); // the line goes out one task after the questions
  return home;
}

// All that sticks out of its parent or of the window, is cut off, lies on its neighbor, or is a text too pale to read.
const flaws = (page: Page) => page.evaluate(() => {
  const lightOf = (color: string) => {
    const most = color.startsWith('rgb') ? 255 : 1; // a mixed color comes as color(srgb 0.5 0.4 0.3)
    const [red, green, blue] = color.match(/\d[\d.]*/g)!.map((one) => ((Number(one) / most + 0.055) / 1.055) ** 2.4);
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue + 0.05;
  };
  const boxOf = (element: Element) => element.getBoundingClientRect();
  const hasFlaw = (element: Element) => {
    const [box, around] = [element, element.parentElement!].map(boxOf);
    const isOut = box.left < around.left - 1 || box.right > around.right + 1 || box.bottom > around.bottom + 1;
    const isCut = element.scrollWidth > element.clientWidth + 1 || element.scrollHeight > element.clientHeight + 1;
    const behind = element.closest('.card:not(.unsure)') ?? document.body;
    const lights = [lightOf(getComputedStyle(element).color), lightOf(getComputedStyle(behind).backgroundColor)];
    const isPale = element.textContent!.trim() !== '' && Math.max(...lights) / Math.min(...lights) < 4.5;
    const others = [...element.parentElement!.children].filter((other) => other !== element).map(boxOf);
    return isOut || isCut || isPale || others.some((other) =>
      box.left < other.right - 1 && other.left < box.right - 1 && box.top < other.bottom - 1 && other.top < box.bottom - 1);
  };
  if (document.documentElement.scrollWidth > innerWidth) return ['the window'];
  const seen = [...document.querySelectorAll('.home *')].filter((element) => element.checkVisibility());
  return seen.filter(hasFlaw).map(({outerHTML}) => outerHTML.slice(0, 90));
});

for (const width of [390, 1280]) for (const colorScheme of ['dark', 'light'] as const) for (const locale of ['tr-TR', 'en-US']) {
  test(`the invented home: ${width} pixels, ${colorScheme}, ${locale}`, async ({browser}) => {
    const isTurkish = locale === 'tr-TR';
    const headline = isTurkish ? '7 lamba açık, 1 lambadan haber yok' : '7 lamps are on, no word from 1 lamp';
    const silent = isTurkish ? 'Cevap vermiyor. 12 dakika önce kapalıydı.' : 'It does not answer. 12 minutes ago it was off.';
    const about = isTurkish ? '2 lamba kapalı, 1 lambadan haber yok 18,4°, %46 nem' : '2 lamps are off, no word from 1 lamp 18.4°, 46% humidity';
    const page = await browser.newPage({viewport: {width, height: width === 390 ? 844 : 820}, colorScheme, locale});
    const {wrong} = await visit(page, '/home?invented');
    const tile = page.getByRole('link', {name: `Yatak odası ${about}`, exact: true});
    const name = page.getByRole('heading', {name: 'Yatak odası'});
    await expect(page.getByText(isTurkish ? 'Bu uydurma bir ev.' : 'This is an invented home.')).toBeVisible();
    await expect(page).toHaveTitle(headline);
    await expect(page.locator('.tile')).toHaveCount(7);
    await expect(page.locator('html')).toHaveAttribute('lang', locale.slice(0, 2));
    await expect(page.locator('.tiles')).toHaveCSS('grid-template-columns', width === 390 ? /^\S+ \S+$/ : /^\S+ \S+ \S+$/);
    expect(await flaws(page)).toEqual([]);
    await page.clock.runFor(5000); // after four seconds the first lamp is switched, and the line says so
    await expect(page).toHaveTitle(headline.replace('7', '6'));
    for (const _ of ['Salon', 'Mutfak', 'Yatak odası']) await page.keyboard.press('Tab');
    await expect(tile).toHaveCSS('outline-style', 'solid'); // the focus is there, and everybody sees it
    await page.keyboard.press('Enter');
    await expect(name).toBeFocused();
    await expect(page).toHaveTitle('Yatak odası');
    await expect(page.getByText(silent)).toBeVisible();
    await expect(page.locator('.room .quiet')).toHaveText(/^18[.,]4°/);
    await expect(tile).toBeVisible({visible: width === 1280}); // the room is beside it, or in its place
    await expect(page.locator('.rooms')).toHaveCSS('display', width === 1280 ? 'grid' : 'block');
    expect(await flaws(page)).toEqual([]);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(isTurkish ? 'Geri' : 'Back');
    await page.keyboard.press('Enter');
    await expect(tile).toBeFocused();
    await page.goBack();
    await expect(name).toBeFocused();
    await expect(page.locator('button, input, [role]:not([role=status])')).toHaveCount(0);
    const errors = (await page.consoleMessages()).filter((message) => message.type() === 'error');
    expect([...wrong, ...errors, ...await page.pageErrors()].map(String)).toEqual([]);
  });
}

for (const [name, house] of [
  ['a room whose name has 60 signs', [['W'.repeat(60), [21.5, 45, 612], [['L'.repeat(60), true, 100]]], ['Bath', null, []]]],
  ['a room with 40 lamps', [['Hall', null, Array.from({length: 40}, (_, index) => [`Lamp ${index}`, index % 2 === 0, index])]]],
  ['a home with one room', [['Attic', [5, 80, null], [['Lamp', false, 50]]]]],
  ['a home with none', []],
] as [string, Room[]][]) {
  test(`${name}: nothing overlaps and nothing is cut off, also with letters twice as large`, async ({page}) => {
    await visit(page, '/home', inventedHome(house).fetcher);
    await expect(page.locator('h1, .tile, .bar')).toHaveCount(1 + house.length + house.flatMap(([, , lamps]) => lamps).length);
    for (const address of ['', '#room-1']) for (const width of [320, 390, 1280]) for (const letters of ['100%', '200%']) {
      await page.setViewportSize({width, height: 800});
      await page.evaluate(([address, letters]) => {
        location.hash = address;
        document.documentElement.style.fontSize = letters;
      }, [address, letters]);
      await expect(page.locator('.room')).toHaveCount(address && house.length > 0 ? 1 : 0);
      expect(await flaws(page), `${address} ${width} ${letters}`).toEqual([]);
    }
  });
}

test('a name with <b> in it is shown as it is', async ({page}) => {
  await visit(page, '/home#room-1', inventedHome([['<b>Kitchen</b>', null, [['<i>Ceiling</i>', true, 72]]]]).fetcher);
  await expect(page.getByText('<b>Kitchen</b>')).toHaveCount(3); // under the headline, on the tile and in the room
  await expect(page.getByText('<i>Ceiling</i>')).toBeVisible();
});
test('the brighter a lamp is, the more light and warmth it has. An old one that was on has none, and no fill', async ({page}) => {
  await visit(page, '/home#room-1');
  const looks = (selector: string, property: string) => page.locator(selector).evaluateAll((all, property) =>
    all.map((one) => getComputedStyle(one).getPropertyValue(property)), property);
  const [warm, mild, lamp] = ['color(srgb 0.981392 0.876902 0.719451)', 'color(srgb 0.989039 0.92749 0.834745)', 'rgb(184, 111, 12)'];
  const [white, none, ink, soft] = ['color(srgb 1 1 1)', 'rgba(0, 0, 0, 0)', 'rgb(22, 33, 27)', 'rgb(76, 94, 84)'];
  await expect.poll(() => looks('.light', 'width')).toEqual(['264px', '88px', '0px']); // waits until they are there
  expect(await looks('.bar', 'height')).toEqual(['27.75px', '15.25px', '9px', '9px']);
  expect(await looks('.bar', 'background-color')).toEqual([lamp, lamp, expect.stringContaining('/ 0.35'), none]);
  expect(await looks('.card', '--level')).toEqual(['75', '75', '25', '0', '0', '0']); // the tile, and a row for each thing
  expect(await looks('.card', 'background-color')).toEqual([warm, warm, mild, white, none, none]);
  expect(await looks('.card', 'color')).toEqual([ink, ink, ink, ink, soft, soft]);
  expect(await looks('.quiet', 'white-space')).toEqual(['pre-line', 'pre-line']); // air that is measured twice has two lines
});
test('nobody answers at /api: there is no word from the home yet, no room and no light', async ({page}) => {
  await visit(page, '/home', async () => new Response(null, {status: 404}));
  await expect(page.locator('main')).toHaveText('No word from the home yet Trying to reach it, please wait a moment.');
  await expect(page).toHaveTitle('No word from the home yet');
  await expect(page.locator('h1, .tile, .bar, .light')).toHaveCount(0);
});
const NO_ANSWER = () => new Promise<Response>(() => {}); // the question stays open. So a no can only come on the line
for (const [name, title, line, answers] of [
  ['signed out while a room is open', 'You are signed out', {status: 404}, async () => new Response(null, {status: 401})],
  ['the line gets a 401', 'You are signed out', {status: 401}, NO_ANSWER],
  ['the line gets a 403', 'You cannot see this', {status: 403}, NO_ANSWER],
  ['the line is sent somewhere else', 'You are signed out', {status: 302, headers: {location: 'https://example.com/'}}, NO_ANSWER],
  ['the line gets a page of HTML', 'You are signed out', {contentType: 'Text/HTML; charset=utf-8', body: 'Sign in'}, NO_ANSWER],
] as const) test(`${name}: no room, no name and no value is left`, async ({page}) => {
  const home = await visit(page, '/home#room-1');
  await expect(page.getByText('75%')).toBeVisible();
  let lines = 0;
  await page.route('**/changes', (route) => { lines += 1; return route.fulfill(line); });
  home.answers = answers;
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true}))); // it asks for everything anew
  await page.clock.runFor(1);
  await expect(page.getByRole('status')).toContainText(title);
  expect(await page.content()).not.toMatch(/Kitchen|Ceiling|Stove|Sink|Shelf|Door|lamp|%|°|--level/i);
  await page.clock.runFor(60000);
  expect([home.open(), home.wrong, lines < 2]).toEqual([[], [], true]);
});
test('the home is lost when somebody comes back to the page: everything looks old, and nothing has light', async ({page}) => {
  const home = await visit(page, '/home#room-1', inventedHome([...KITCHEN, ['Bath', [20, 50, null], []]]).fetcher);
  await expect(page.getByText('75%')).toBeVisible();
  home.answers = NO_ANSWER;
  for (const [isHidden, status] of [[true, /^\s*$/], [false, /The home cannot be reached/]] as const) {
    await page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', {value, configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
      dispatchEvent(new PageTransitionEvent('pageshow')); // as after every start, and that is no pause
    }, isHidden);
    await expect(page.getByRole('status')).toHaveText(status);
  }
  await expect(page.locator('.card:not(.unsure), .light')).toHaveCount(0);
});
test('the home never answers: the page says so, each question ends after ten seconds, and at most two are open', async ({page}) => {
  const home = await visit(page, '/home', NO_ANSWER);
  await expect(page.getByRole('status')).toContainText('No word from the home yet');
  for (let turn = 0; turn < 15; turn += 1) { // for a minute, the page comes out of the memory of the browser every four seconds
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', {persisted: true})));
    await expect.poll(() => home.open().filter((kind) => kind === 'values')).toHaveLength(2);
    await page.clock.fastForward(4000);
  }
  await page.clock.fastForward(10000);
  await expect.poll(home.open).toEqual([]);
});
for (const [name, line] of [
  ['the line breaks', {contentType: 'text/event-stream', body: 'retry: 1\nevent: here\ndata: {}\n\n'}],
  ['the server answers the line with 404', {status: 404}],
] as const) test(`${name}: the browser does not open it again, the page does after a second, and the values go on`, async ({page}) => {
  let lines = 0;
  await page.route('**/changes', (route) => { lines += 1; return route.fulfill(line); });
  const home = await visit(page, '/home');
  await expect(page.getByRole('heading')).toHaveText('2 lamps are on, no word from 1 lamp');
  await expect.poll(home.open).toEqual([]);
  await page.clock.fastForward(999);
  await page.waitForTimeout(100); // an EventSource would have opened it again by itself after one millisecond
  expect(lines).toBe(1);
  home.answers = inventedHome([]).fetcher;
  await page.clock.runFor(2); // the second is over, and one task later the line goes out
  await expect(page.getByRole('heading')).toHaveText('There is no lamp here');
  expect(lines).toBe(2);
});
test('the page is left while it asks: the questions and the line end at once, and a late answer changes nothing', async ({page}) => {
  const late = Promise.withResolvers<void>();
  await page.route('**/changes', () => {}); // this line stays open
  const home = await visit(page, '/home', (...question) => late.promise.then(() => inventedHome().fetcher(...question)));
  await expect.poll(home.open).toEqual(['changes', 'names', 'values']);
  await page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<a href="/">Away</a>'));
  await page.getByText('Away').click();
  await page.clock.runFor(1000); // SvelteKit waits a moment before it goes
  await expect(page).toHaveTitle('Cave Portal — local demo');
  await expect.poll(home.open).toEqual([]);
  late.resolve();
  await page.clock.runFor(60000);
  expect([home.open(), home.wrong, await page.pageErrors()]).toEqual([[], [], []]);
});
test('the names come later than the values: the rooms get them, and nothing jumps back to the start', async ({page}) => {
  const answers = inventedHome(KITCHEN).fetcher;
  const home = await visit(page, '/home#room-1', async (address, init) =>
    address.includes('/names') ? new Response(null, {status: 502}) : answers(address, init));
  await page.getByRole('link', {name: 'No name yet'}).click();
  await expect(page.getByText('It does not answer.')).toBeVisible();
  await page.goBack();
  home.answers = answers;
  await page.clock.fastForward(1000);
  await expect(page.getByRole('heading', {name: 'Kitchen'})).toBeVisible();
  await expect(page.getByRole('link', {name: 'Kitchen'})).toBeFocused(); // still the tile that had no name
  await expect(page.getByRole('status')).toBeEmpty();
});
test('the address of a room that is not there shows the home', async ({page}) => {
  await visit(page, '/home#room-99');
  await expect(page.getByRole('heading')).toHaveText('2 lamps are on, no word from 1 lamp');
  await expect(page.getByRole('link', {name: 'Kitchen'})).toBeVisible();
});
test('a browser without color: old and new can still be told apart', async ({page}) => {
  await page.emulateMedia({forcedColors: 'active'});
  await visit(page, '/home#room-1');
  await expect(page.locator('.room .card', {hasText: 'Ceiling'})).toHaveCSS('border-top-style', 'solid');
  await expect(page.locator('.room .card', {hasText: 'Shelf'})).toHaveCSS('border-top-style', 'dashed');
});
