import {test,expect} from '@playwright/test';
test('all native charging projections remain read-only in browser',async({page,context})=>{
 const extra:string[]=[]; await context.route('**/*',r=>{if(new URL(r.request().url()).origin==='http://127.0.0.1:4173')return r.continue();extra.push(r.request().url());return r.abort()});
 await page.goto('/');await page.getByRole('link',{name:'Charging'}).click();
 const select=page.getByRole('combobox',{name:'Charging scenario'});
 const rows=[['16 A','80 %','0 pp'],['0 A','80 %','0 pp'],['Not reported','80 %','0 pp'],['16 A','0 %','20 pp'],['16 A','Not reported','Not reported'],['16 A','Not reported','Not reported'],['16 A','Not reported','Not reported'],['Not reported','15 %','5 pp'],['Not reported','Not reported','Not reported']];
 const list=page.getByRole('region',{name:'Charging status'}).getByRole('listitem');
 for(let i=0;i<rows.length;i++){await select.selectOption({value:String(i)});await expect(list).toHaveCount(3);for(let j=0;j<3;j++)await expect(list.nth(j).locator('strong')).toHaveText(rows[i][j]);await expect(page.getByRole('switch')).toHaveCount(0);await expect(page.getByRole('button')).toHaveCount(0);}
 await expect(page.getByText('Commands disabled.',{exact:false})).toBeVisible();expect(extra).toEqual([]);
});
