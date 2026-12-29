// Looks at the page /home in a real browser. The homes come out of inventedHome.ts, so nobody asks a real one.
import {execFileSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, renameSync} from 'node:fs';
import {expect, test, type Page} from '@playwright/test';
import {inventedHome, type Room} from '../src/lib/inventedHome.ts';

const KITCHEN: Room[] = [['Kitchen', [21.5, 45, 612], [['Ceiling', true, 100], ['Shelf', true, 60, 'silent']]]];
let headers: Record<string, string>;

// deployment/headers.py makes the rule for the content of a page, and refuses a style in it. It knows only the name
// index.html, and the server of the tests does not know /home. So the page comes out of the build, with its own rule.
test.beforeAll(() => {
  const copy = mkdtempSync('/tmp/home-');
  cpSync('build', copy, {recursive: true});
  renameSync(`${copy}/home.html`, `${copy}/index.html`);
  execFileSync('python3', ['-I', 'deployment/headers.py', 'generate', copy, `${copy}.json`]);
  headers = {...JSON.parse(readFileSync(`${copy}.json`, 'utf8')).headers, 'content-type': 'text/html'};
});

// Opens the page. A test may change home.answers later. What the browser does not like stands in home.wrong.
async function visit(page: Page, address: string, answers = inventedHome(KITCHEN)) {
  const home = {answers, wrong: [] as string[]};
  page.on('console', (message) => message.type() === 'error' && home.wrong.push(message.text()));
  page.on('pageerror', ({message}) => home.wrong.push(message));
  page.on('request', (request) => request.url().startsWith('http://127.0.0.1:') || home.wrong.push(request.url()));
  await page.route('**/home*', (route) => route.fulfill({path: 'build/home.html', headers}));
  await page.route('**/api/home/v2/*', async (route) => {
    const {pathname, search} = new URL(route.request().url());
    const answer = await home.answers(pathname + search, {});
    await route.fulfill({status: answer.status, contentType: 'application/json', body: await answer.text()});
  });
  await page.clock.install();
  await page.goto(address);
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
  const seen = [...document.querySelectorAll('.home *')].filter((element) => element.checkVisibility());
  const isWide = document.documentElement.scrollWidth > innerWidth;
  return [isWide && 'the window', ...seen.filter(hasFlaw).map(({outerHTML}) => outerHTML.slice(0, 90))].filter(Boolean);
});

// Every way to take one out of each list.
const ways = (...lists: any[][]) =>
  lists.reduce((all, list) => all.flatMap((way) => list.map((one) => [...way, one])), [[]] as any[][]);

for (const [width, colorScheme, locale] of ways([390, 1280], ['dark', 'light'], ['tr-TR', 'en-US'])) {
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
    await expect(page.locator('html')).toHaveAttribute('lang', locale.slice(0, 2));
    await expect(page.locator('.tiles')).toHaveCSS('grid-template-columns', width === 390 ? /^\S+ \S+$/ : /^\S+ \S+ \S+$/);
    expect(await flaws(page)).toEqual([]);
    for (const _ of ['Salon', 'Mutfak', 'Yatak odası']) await page.keyboard.press('Tab');
    await expect(tile).toHaveCSS('outline-style', 'solid'); // the focus is there, and everybody sees it
    await page.keyboard.press('Enter');
    await expect(name).toBeFocused();
    await expect(page).toHaveTitle('Yatak odası');
    await expect(page.getByText(silent)).toBeVisible();
    await expect(tile).toBeVisible({visible: width === 1280}); // the room is beside it, or in its place
    await expect(page.locator('.rooms')).toHaveCSS('display', width === 1280 ? 'grid' : 'block');
    expect(await flaws(page)).toEqual([]);
    await page.keyboard.press('Shift+Tab');
    await expect(page.locator(':focus')).toHaveAccessibleName(headline);
    await page.keyboard.press('Enter');
    await expect(tile).toBeFocused();
    await page.goBack();
    await expect(name).toBeFocused();
    await expect(page.locator('button, input, [role]:not([role=status])')).toHaveCount(0);
    expect(wrong).toEqual([]);
  });
}

for (const [name, house] of [
  ['a room whose name has 60 signs', [['W'.repeat(60), [21.5, 45, 612], [['L'.repeat(60), true, 100]]], ['Bath', null, []]]],
  ['a room with 40 lamps', [['Hall', null, Array.from({length: 40}, (_, index) => [`Lamp ${index}`, true, index])]]],
  ['a home with one room', KITCHEN],
  ['a home with none', []],
] as [string, Room[]][]) {
  test(`${name}: nothing overlaps and nothing is cut off, also with letters twice as large`, async ({page}) => {
    await visit(page, '/home', inventedHome(house));
    await expect(page.locator('.tile')).toHaveCount(house.length);
    await expect(page.locator('.bar')).toHaveCount(house.flatMap(([, , lamps]) => lamps).length);
    for (const [address, width, letters] of ways(['', '#room-1'], [320, 390, 1280], ['100%', '200%'])) {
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
  await visit(page, '/home#room-1', inventedHome([['<b>Kitchen</b>', null, [['<i>Ceiling</i>', true, 72]]]]));
  await expect(page.getByText('<b>Kitchen</b>')).toHaveCount(3); // under the headline, on the tile and in the room
  await expect(page.getByText('<i>Ceiling</i>')).toBeVisible();
});
test('a lamp that is on has a bar, a light and a warm color, and an old one that was on has none of them', async ({page}) => {
  await visit(page, '/home#room-1');
  await expect(page.locator('.bar').first()).toHaveCSS('height', /^33[.]9/);
  await expect(page.locator('.light')).toHaveCSS('width', '352px');
  const looks = await page.locator('.card').evaluateAll((cards) => cards.map((card) =>
    [card.getAttribute('style'), getComputedStyle(card).backgroundColor, getComputedStyle(card).color].join(' ')));
  const on = '--level: 100; color(srgb 0.977569 0.851608 0.661804) rgb(22, 33, 27)'; // 44% of the lamp in the white
  expect(looks).toEqual([on, on, '--level: 0; rgba(0, 0, 0, 0) rgb(76, 94, 84)']); // the tile and both rows
});
test('nobody answers at /api: there is no word from the home yet, no room and no light', async ({page}) => {
  await visit(page, '/home', async () => new Response(null, {status: 404}));
  await expect(page.getByRole('status')).toHaveText('No word from the home yet Trying to reach it, please wait a moment.');
  await expect(page.locator('h1, .tile, .bar, .light')).toHaveCount(0);
});
test('signed out while a room is open: no room, no name and no value is left', async ({page}) => {
  const home = await visit(page, '/home#room-1');
  await expect(page.getByText('100%')).toBeVisible();
  home.answers = async () => new Response(null, {status: 401});
  await page.clock.fastForward(5000);
  await expect(page.getByRole('status')).toContainText('You are signed out');
  expect(await page.content()).not.toMatch(/Kitchen|Ceiling|Shelf|lamp|%|°|--level/i);
});
test('the home is lost when somebody comes back to the page: everything looks old, and nothing has light', async ({page}) => {
  const home = await visit(page, '/home#room-1', inventedHome([...KITCHEN, ['Bath', [20, 50, null], []]]));
  await expect(page.getByText('100%')).toBeVisible();
  home.answers = () => new Promise(() => {}); // the question stays open
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('status')).toContainText('The home cannot be reached');
  await expect(page.locator('.card:not(.unsure), .light')).toHaveCount(0);
});
test('the names come later than the values: the rooms get them, and nothing jumps back to the start', async ({page}) => {
  const answers = inventedHome(KITCHEN);
  const home = await visit(page, '/home#room-1', async (address, init) =>
    address.includes('/names') ? new Response(null, {status: 502}) : answers(address, init));
  await page.getByRole('link', {name: 'No name yet'}).click();
  await expect(page.getByText('It does not answer.')).toBeVisible();
  await page.goBack();
  home.answers = answers;
  await page.clock.fastForward(5000);
  await expect(page.getByRole('heading', {name: 'Kitchen'})).toBeVisible();
  await expect(page.getByRole('status')).toBeEmpty();
});
test('the address of a room that is not there shows the home', async ({page}) => {
  await visit(page, '/home#room-99');
  await expect(page.getByRole('heading')).toHaveText('1 lamp is on, no word from 1 lamp');
  await expect(page.getByRole('link', {name: 'Kitchen'})).toBeVisible();
});
test('a browser without color: old and new can still be told apart', async ({page}) => {
  await page.emulateMedia({forcedColors: 'active'});
  await visit(page, '/home#room-1');
  await expect(page.locator('.room .card', {hasText: 'Ceiling'})).toHaveCSS('border-top-style', 'solid');
  await expect(page.locator('.room .card', {hasText: 'Shelf'})).toHaveCSS('border-top-style', 'dashed');
});
