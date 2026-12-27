<script lang="ts">
 import {chargingBundle} from '#lib/charging.ts';
 import bundle from '../../../contracts/native-charging-client-v1.json';
 const labels=['Nominal','Idle zero limit','Unverified charger','Valid zero SOC','Missing SOC','Expired SOC','Wrong Tesla source','Charger fault','Both unknown'];
 let scenario=$state(0);
 const models=chargingBundle(bundle);
 const model=$derived(models?.[scenario]??null);
</script>
<svelte:head><title>Cave Charging — local demo</title></svelte:head>
<main>
 <a href="/">← Cave</a>
 <h1>Charging</h1>
 <p>Synthetic native fixture replay · read only · no live charger or vehicle connection</p>
 <label>Charging scenario <select bind:value={scenario}>{#each labels as label,i}<option value={i}>{label}</option>{/each}</select></label>
 {#if model}
  {#if model.fault}<p role="status">{model.fault}</p>{/if}
  <section aria-label="Charging status"><ul>{#each model.cards as card}
     <li><h2>{card.label}</h2><strong>{card.value}</strong><p>{card.state}</p></li>
  {/each}</ul></section>
 {:else}<p role="alert">Snapshot rejected. No value displayed.</p>{/if}
 <p>Commands disabled. Reported limits are never actual electrical current.</p>
</main>
<style>
 :global(body){margin:0;background:#F6F6F3;color:#202720;font:16px/1.5 system-ui,sans-serif}
 main{max-width:65rem;margin:auto;padding:clamp(1rem,3vw,2.5rem)}
 h1{color:#3F6E58}a{color:#3F6E58}select{font:inherit;margin-left:.5rem;border:1px solid #3F6E58;border-radius:.65rem;background:white;padding:.6rem}
 ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:14px}
 li{background:white;border:1px solid #ddd;border-radius:12px;padding:1rem}
 h2{font-size:1rem}strong{font-size:1.55rem;color:#3F6E58}p{color:#59625b}
 [role=status]{background:#fff1dc;color:#713d00;padding:1rem;border-radius:.75rem}
</style>
