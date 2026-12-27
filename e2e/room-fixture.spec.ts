import { test, expect } from '@playwright/test';
const values = [
  ['Measured','21 °C','Measured'],
  ['Measured zero','0 °C','Measured'],
  ['Estimated','21 °C','Estimated'],
  ['Missing','Not reported','Missing'],
  ['Unsupported','Not supported','Unsupported'],
  ['Contradictory','Value withheld','Conflicting readings'],
  ['Expired','Not reported','Missing'],
  ['Hue On','On','Measured'],
  ['Hue Off','Off','Measured'],
  ['Hue unknown','Not reported','Missing']
] as const;

test('all ten native snapshots render in a real browser without external requests', async ({page,context}) => {
  const unexpected:string[]=[];
  const errors:string[]=[];
  page.on('pageerror', e => errors.push(e.message));
  await context.route('**/*', route => {
    const url=new URL(route.request().url());
    if (url.origin==='http://127.0.0.1:4173') return route.continue();
    unexpected.push(url.origin);
    return route.abort();
  });
  await page.goto('/');
  const select=page.getByRole('combobox',{name:'Native fixture scenario'});
  const region=page.getByRole('region',{name:'Room status'});
  await expect(region.getByRole('heading',{name:'Native room fixture'})).toBeVisible();
  await expect(select.getByRole('option')).toHaveText(values.map(x=>x[0]));
  for (const [label,value,status] of values) {
    await select.selectOption({label});
    const card=region.getByRole('listitem');
    await expect(card).toHaveCount(1);
    await expect(card.getByText(label.startsWith('Hue ')?'Light':'Temperature',{exact:true})).toBeVisible();
    await expect(card.getByText(value,{exact:true})).toBeVisible();
    await expect(card.getByText(status,{exact:true})).toBeVisible();
    if(label==='Expired') await expect(region.getByRole('status')).toHaveText('Stale data — values may be out of date.');
    else await expect(region.getByRole('status')).toHaveCount(0);
  }
  const home=page.getByRole('button',{name:'Home',exact:true});
  await home.focus();
  await page.keyboard.press('Enter');
  await expect(home).toHaveAttribute('aria-pressed','true');
  await expect(region.getByRole('heading',{name:'Home (demo)'})).toBeVisible();
  await expect(region.getByRole('status')).toHaveText('Offline — values may be out of date.');
  await expect(region.getByText('Grid import',{exact:true})).toBeVisible();
  await expect(region.getByText('Last known value',{exact:true})).toBeVisible();
  await expect(page.getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.getByRole('switch')).toHaveCount(0);
  await page.getByRole('button',{name:'Room',exact:true}).click();
  await expect(region.getByRole('heading',{name:'Native room fixture'})).toBeVisible();
  await expect(select).toBeVisible();
  expect(unexpected).toEqual([]);
  expect(errors).toEqual([]);
});
