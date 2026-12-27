// Reviewed compatibility shim for the exact locked SvelteKit root component.
// No file writes or dependency modifications; unrelated Svelte sources untouched.
import { createHash } from 'node:crypto';
const ROOT_SUFFIX='/node_modules/@sveltejs/kit/src/runtime/components/root.svelte';
const SOURCE_SHA256='6221b2efaf188f8d20fda7ee48fdd5de6957f10189aacb1dddb58731d7b8b77b';
const STYLE='position: absolute; left: 0; top: 0; clip: rect(0 0 0 0); clip-path: inset(50%); overflow: hidden; white-space: nowrap; width: 1px; height: 1px';
const ATTRIBUTE='style="'+STYLE+'"';
export const announcerCspPreprocessor={
  name:'cave-reviewed-sveltekit-announcer-csp',
  markup({content,filename}) {
    if(typeof filename!=='string'||!filename.replaceAll('\\','/').endsWith(ROOT_SUFFIX))return;
    if(createHash('sha256').update(content,'utf8').digest('hex')!==SOURCE_SHA256||
       content.split(ATTRIBUTE).length!==2||content.includes('<style')) {
      throw new Error('Review changed locked SvelteKit announcer source before strict-CSP build');
    }
    // Preserve all markup/a11y behavior, move identical declarations to Svelte's scoped stylesheet.
    return {code:content.replace(ATTRIBUTE,'')+'\n<style>\n  #svelte-announcer { '+STYLE+'; }\n</style>\n'};
  }
};
