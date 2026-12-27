<script lang="ts">
 import {hemsBundle,scenarioLabels,shadowStatus} from '#lib/hems.ts';
 import EnergyObservation from '#lib/EnergyObservation.svelte';
 import bundle from '../../../contracts/native-hems-client-v1.json';
 let selection=$state(0);
 const models=hemsBundle(bundle);
 const model=$derived(models?.[selection]??null);
</script>
<svelte:head><title>Cave HEMS — synthetic shadow</title></svelte:head>
<main>
 <a href="/">← Cave</a>
 <h1>Energy plan</h1>
 <p>Native synthetic planning replay · no live battery or device connection</p>
 <label>Shadow scenario <select bind:value={selection}>{#each scenarioLabels as label,i}<option value={i}>{label}</option>{/each}</select></label>
 {#if model}
  <section aria-label="Shadow decision">
    <h2>{model.label}</h2><p role="status">{shadowStatus[model.status]}</p>
    <p>Evaluated slots: {model.steps.length}. Native status sequence: {model.steps.join(' → ')}.</p>
    {#if model.interval && model.phase}
       <div class="bounds"><h3>Modeled battery energy interval</h3><strong>{model.interval}</strong>
       <h3>Modeled phase current upper bounds</h3><ul>{#each model.phase as value,i}<li>L{i+1}: {value}</li>{/each}</ul></div>
    {:else}<p>Bounds unavailable. No later slot evaluated after denial.</p>{/if}
  </section>
 {:else}<p role="alert">Snapshot rejected. No value displayed.</p>{/if}
 <p>Modeled bounds, not actual measured battery energy or current. Commands disabled.</p>
 <EnergyObservation/>
</main>
<style>
 :global(body){margin:0;background:#F6F6F3;color:#202720;font:16px/1.5 system-ui,sans-serif}
 main{max-width:65rem;margin:auto;padding:clamp(1rem,3vw,2.5rem)}
 h1,a,strong{color:#3F6E58}select{font:inherit;margin-left:.5rem;border:1px solid #3F6E58;border-radius:.65rem;background:white;padding:.6rem}
 section{margin-top:1rem;background:white;border:1px solid #ddd;border-radius:12px;padding:1rem}
 strong{font-size:1.55rem}p{color:#59625b}
 [role=status]{font-weight:bold;color:#3F6E58}
</style>
