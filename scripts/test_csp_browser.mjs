import { chromium, expect } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const origin='http://127.0.0.1:4173';
const build=fileURLToPath(new URL('../build',import.meta.url));
const pages=readdirSync(build).filter(f=>f.endsWith('.html')).sort()
  .map(f=>f==='index.html'?'/':'/'+f.slice(0,-'.html'.length));
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage();
  const blocked=[],errors=[];
  page.on('pageerror', e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    window.caveCspViolations=[];
    document.addEventListener('securitypolicyviolation', e=>window.caveCspViolations.push({
      directive:e.violatedDirective,
      blockedKind:e.blockedURI==='inline'?'inline':e.blockedURI==='eval'?'eval':'other',
      sourcePath:e.sourceFile?.startsWith(location.origin)?new URL(e.sourceFile).pathname:'other',
      line:e.lineNumber,column:e.columnNumber,targetTag:e.target?.tagName??'unknown'
    }));
  });
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin!==origin){blocked.push(route.request().url());return route.abort();}
    return route.continue();
  });
  for(const path of pages){
    const response=await page.goto(origin+path,{waitUntil:'networkidle'});
    if(!response||!response.ok())throw Error('not there: '+path);
    if(path==='/'){
      await expect(page.getByText('ROOM MODE',{exact:true})).toBeVisible();
      await expect(page.locator('body > div.cave-root')).toHaveCSS('display','contents');
      const inlineStyles=await page.locator('[style]').evaluateAll(nodes=>nodes.map(el=>({tag:el.tagName,id:el.id||null})));
      if(inlineStyles.length)throw Error(JSON.stringify({inlineStyles,violations:await page.evaluate(()=>window.caveCspViolations)}));
      const announcer=page.locator('#svelte-announcer');
      await expect(announcer).toHaveCount(1);
      await expect(announcer).toHaveAttribute('aria-live','assertive');
      await expect(announcer).toHaveAttribute('aria-atomic','true');
      await expect(announcer).toHaveCSS('position','absolute');
      await expect(announcer).toHaveCSS('width','1px');
      await expect(announcer).toHaveCSS('height','1px');
      await expect(announcer).toHaveCSS('overflow','hidden');
      await expect(announcer).toHaveCSS('clip-path','inset(50%)');
      await page.getByRole('button',{name:'Home',exact:true}).click();
      await expect(page.getByText('HOME MODE',{exact:true})).toBeVisible();
      await page.getByRole('button',{name:'Room',exact:true}).click();
      await expect(page.getByText('ROOM MODE',{exact:true})).toBeVisible();
      await page.waitForTimeout(100);
      await expect(page.locator('[style]')).toHaveCount(0);
    }
    await page.waitForTimeout(100);
    const violations=await page.evaluate(()=>window.caveCspViolations);
    if(violations.length||blocked.length||errors.length)throw Error(JSON.stringify({page:path,violations,blocked:blocked.length,errors}));
  }
  console.log(JSON.stringify({pages:pages.length,hydrated:true,roomHomeRoom:true,cspViolations:0,externalRequests:0}));
} finally { await browser.close(); }
