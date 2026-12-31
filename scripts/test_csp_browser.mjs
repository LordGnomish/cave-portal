import { chromium, expect } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import home from '../contracts/home-words.json' with { type: 'json' };
import door from '../src/lib/doorWords.ts';
const origin='http://127.0.0.1:4173';
const build=fileURLToPath(new URL('../build',import.meta.url));
const pages=readdirSync(build).filter(f=>f.endsWith('.html')).sort()
  .map(f=>f==='index.html'?'/':'/'+f.slice(0,-'.html'.length));
// What each page shows when it is alive and no house answers. A page that stays empty is red, and so is one without a line here.
const shows={'/home':home.en.notices.nothing.title,'/':'ROOM MODE','/new':door.en.no.lost.title,'/sign-in':door.en.start.title};
expect(pages).toEqual(Object.keys(shows));
const links=['Kx3v-Qm8_Zt5Wb1Rf7Yh2Jd9Lp4Ns6Gc0Ta-Ve_Uo3I','i7Xq_2Bd-Mw4Ku6Pz9Sg1Hv3Ey5Ol8Jn0Fr-Ca_Tb2k']; // invented
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({locale:'en-US'});
  const tab=await page.context().newCDPSession(page);
  const blocked=[],errors=[],looked=[];
  page.on('pageerror', e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    window.caveCspViolations=[];
    // A device that can have a passkey is played. The whole way with one belongs to the trial with a real house.
    if(window.PublicKeyCredential)PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable=async()=>true;
    document.addEventListener('securitypolicyviolation', e=>window.caveCspViolations.push({
      directive:e.violatedDirective,
      blockedKind:e.blockedURI==='inline'?'inline':e.blockedURI==='eval'?'eval':'other',
      sourcePath:e.sourceFile?.startsWith(location.origin)?new URL(e.sourceFile).pathname:'other',
      line:e.lineNumber,column:e.columnNumber,targetTag:e.target?.tagName??'unknown'
    }));
  });
  await page.route('**/*',route=>{
    if(new URL(route.request().url()).origin!==origin){blocked.push(route.request().url());return route.abort();}
    if(route.request().url()===origin+'/api/door/v1/look')looked.push(route.request().postDataJSON().link);
    return route.continue();
  });
  for(const path of pages){
    const response=await page.goto(origin+path+(path==='/new'?'#'+links[0]:''),{waitUntil:'networkidle'});
    if(!response||!response.ok())throw Error('not there: '+path);
    await expect(page.getByText(shows[path],{exact:true})).toBeVisible();
    if(path==='/'){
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
    if(path==='/sign-in'){
      await page.getByRole('button',{name:door.en.start.button,exact:true}).click();
      await expect(page.getByText(door.en.no.lost.title,{exact:true})).toBeVisible();
    }
    await page.waitForTimeout(100);
    const violations=await page.evaluate(()=>window.caveCspViolations);
    if(violations.length||blocked.length||errors.length)throw Error(JSON.stringify({page:path,violations,blocked:blocked.length,errors}));
    if(path==='/new'){ // another link comes into the same tab, and the house is asked for that one too
      await page.goto(origin+path+'#'+links[1]);
      await expect(page).toHaveURL(origin+path);
      await expect(page.getByText(shows[path],{exact:true})).toBeVisible();
      expect(looked).toEqual(links);
    }
    // The page takes a link and has it only in its memory. So nothing of it is left in the address and the history of the tab, or in
    // what the browser keeps for the panel. The next page looks once more, because then this one was left.
    const {entries}=await tab.send('Page.getNavigationHistory');
    const session=await page.evaluate(()=>[history.state,{...sessionStorage}]);
    const kept=JSON.stringify([entries.map(({url})=>url),session,await page.context().storageState()]);
    if(links.join('').match(/.{8}/g).some(piece=>kept.includes(piece)))throw Error('something of a link is left: '+path);
    const {usage}=await tab.send('Storage.getUsageAndQuota',{origin});
    if(usage)throw Error('the panel has a database, a cache or a file in the browser: '+path);
  }
  console.log(JSON.stringify({pages:pages.length,hydrated:true,roomHomeRoom:true,cspViolations:0,externalRequests:0}));
} finally { await browser.close(); }
