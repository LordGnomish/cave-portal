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
