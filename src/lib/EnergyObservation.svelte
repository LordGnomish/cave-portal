<script lang="ts">
 import {energyObservationBundle,observationScenarioLabels} from '#lib/energyObservation.ts';
 import fixture from '../../contracts/energy-observation-v1.synthetic.json';
 let selection=$state(0);
 const models=energyObservationBundle(fixture);
 const model=$derived(models?.[selection]??null);
</script>
<section aria-label="Synthetic energy observations" class="observation">
 <header><h2>Energy observations</h2><p>Fictional normalized measurements · read-only · fixed evaluation clock</p></header>
 <label>Observation scenario <select bind:value={selection}>{#each observationScenarioLabels as label,i}<option value={i}>{label}</option>{/each}</select></label>
 {#if model}
  <ul class="cards">{#each model.rows as row (row.metric)}
   <li class="metric">
    <h3>{row.label}</h3>
    <p class="badge" class:unavailable={row.status!=='Fresh synthetic'}>{row.status}</p>
    {#if row.value !== null}<strong>{row.value}</strong>{:else}<strong>Unavailable</strong>{/if}
    <p>Last observation: {row.lastObservation??'None reported'}</p>
    {#if row.ageSeconds!==null}<p>Conservative age at fixture clock: {row.ageSeconds} s</p>{/if}
   </li>
  {/each}</ul>
 {:else}<p role="alert">Observation fixture rejected. No value displayed.</p>{/if}
 <p>Grid role only: + import, − export. IDM reports bounded electrical input, not thermal output; thermal output unavailable. No midpoint is inferred. Unknown and stale observations never become zero.</p>
</section>
<style>
 .observation{margin-top:1rem;background:white;border:1px solid #ddd;border-radius:12px;padding:1rem}
 h2,h3,strong{color:#3F6E58;margin:0 0 .4rem}p{color:#59625b;margin:.35rem 0}
 select{font:inherit;margin-left:.5rem;border:1px solid #3F6E58;border-radius:.65rem;background:white;padding:.6rem;max-width:100%}
 .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:.8rem;list-style:none;padding:0}
 .metric{border:1px solid #ddd;border-radius:1rem;padding:1rem;overflow-wrap:anywhere}
 .badge{font-weight:bold;color:#3F6E58}.unavailable{color:#70420f}
 strong{display:block;font-size:1.55rem}
</style>
