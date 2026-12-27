import { chromium, expect } from '@playwright/test';
const origin='http://127.0.0.1:4173';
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
  await page.goto(origin+'/',{waitUntil:'networkidle'});
  await expect(page.getByText('ROOM MODE',{exact:true})).toBeVisible();
  await expect(page.locator('body > div.cave-root')).toHaveCSS('display','contents');
  await expect(page.locator('[style]')).toHaveCount(0);
  await page.getByRole('button',{name:'Home',exact:true}).click();
  await expect(page.getByText('HOME MODE',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Room',exact:true}).click();
  await expect(page.getByText('ROOM MODE',{exact:true})).toBeVisible();
  await page.waitForTimeout(100);
  const violations=await page.evaluate(()=>window.caveCspViolations);
  if(violations.length||blocked.length||errors.length)throw Error(JSON.stringify({violations,blocked:blocked.length,errors}));
  console.log(JSON.stringify({hydrated:true,roomHomeRoom:true,cspViolations:0,externalRequests:0}));
} finally { await browser.close(); }
