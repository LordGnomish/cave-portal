import {test,expect} from '@playwright/test';
test('HEMS shadow sequence hides rejected and stale modeled bounds',async({page,context})=>{
 const extra:string[]=[]; await context.route('**/*',r=>{if(new URL(r.request().url()).origin==='http://127.0.0.1:4173')return r.continue();extra.push(r.request().url());return r.abort()});
 await page.goto('/');await page.getByRole('link',{name:'Energy plan'}).click();
 const select=page.getByRole('combobox',{name:'Shadow scenario'});
 const panel=page.getByRole('region',{name:'Shadow decision'});
 await expect(panel.getByRole('status')).toHaveText('Shadow admission only');
 await expect(panel.getByText('1872–2039 Wh',{exact:true})).toBeVisible();
 for(let i=1;i<7;i++){
  await select.selectOption({value:String(i)});
  await expect(panel.getByRole('status')).toHaveText(i===1||i===3?'Physical phase or reserve constraint':'Policy or safety precondition failed');
  await expect(panel.getByRole('heading',{name:'Modeled battery energy interval'})).toHaveCount(0);
  await expect(panel.getByRole('heading',{name:'Modeled phase current upper bounds'})).toHaveCount(0);
  await expect(panel.getByText('Bounds unavailable.',{exact:false})).toBeVisible();
 }
 await select.selectOption({value:'0'});await expect(panel.getByText('1872–2039 Wh',{exact:true})).toBeVisible();
 await expect(page.getByRole('switch')).toHaveCount(0);await expect(page.getByRole('button')).toHaveCount(0);expect(extra).toEqual([]);
});

test('SMA and IDM fictional observations distinguish freshness, direction and zero',async({page,context})=>{
 const external:string[]=[]; await context.route('**/*',r=>{if(new URL(r.request().url()).origin==='http://127.0.0.1:4173')return r.continue();external.push(r.request().url());return r.abort()});
 await page.goto('/');await page.getByRole('link',{name:'Energy plan'}).click();
 const panel=page.getByRole('region',{name:'Synthetic energy observations'});
 const selection=panel.getByRole('combobox',{name:'Observation scenario'});
 await expect(panel.getByText('+120 W · Import',{exact:true})).toBeVisible();
 await expect(panel.getByText('130–131 W · Electrical input',{exact:true})).toBeVisible();
 await expect(panel.getByText('Last observation: 2026-01-01 11:59:35 UTC',{exact:true})).toBeVisible();
 await selection.selectOption('1');await expect(panel.getByText('−250 W · Export',{exact:true})).toBeVisible();
 await selection.selectOption('2');
 await expect(panel.getByText('Stale synthetic',{exact:true})).toBeVisible();
 await expect(panel.getByText('Unknown',{exact:true})).toBeVisible();
 await expect(panel.getByText('Unavailable',{exact:true})).toHaveCount(2);
 await expect(panel.getByText('730 W',{exact:false})).toHaveCount(0);
 await expect(panel.getByText('Last observation: 2026-01-01 11:59:59 UTC',{exact:true})).toBeVisible();
 await expect(panel.getByText('Last observation: None reported',{exact:true})).toBeVisible();
 await selection.selectOption('3');
 await expect(panel.getByText('0 W · Balanced',{exact:true})).toBeVisible();
 await expect(panel.getByText('0–0 W · Electrical input',{exact:true})).toBeVisible();
 await selection.selectOption('4');await expect(panel.getByText('Unsupported role',{exact:true})).toBeVisible();
 await expect(panel.getByText('125–130 W · Electrical input',{exact:true})).toBeVisible();
 await expect(panel.getByText('thermal output unavailable',{exact:false})).toBeVisible();
 await expect(panel.getByRole('button')).toHaveCount(0);await expect(panel.getByRole('switch')).toHaveCount(0);expect(external).toEqual([]);
});
