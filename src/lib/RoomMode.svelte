<script lang="ts">
  import {type RoomModeViewModel, valueText, statusText, bannerText} from '#lib/presenter.ts';
  let {vm}: {vm: RoomModeViewModel} = $props();
  const banner = $derived(bannerText(vm.freshness));
</script>
<section class="room" aria-label="Room status">
  <header><span class="eyebrow">{vm.mode === 'room' ? 'ROOM MODE' : 'HOME MODE'}</span><h2>{vm.label}</h2></header>
  {#if banner}<p class="banner" role="status">{banner}</p>{/if}
  {#if !vm.capabilities.length}<p>No capabilities reported.</p>{:else}
  <ul>{#each vm.capabilities as c (c.id)}
  <li><span class="label">{c.label}</span><strong>{valueText(c)}</strong><span class="status">{statusText(c)}</span></li>
  {/each}</ul>{/if}
</section>
<style>
  .room { display:grid; gap:1rem; }
  h2 { margin:.25rem 0 0; font-size:clamp(1.5rem,4vw,2.1rem); }
  .eyebrow{ color:#3F6E58; font-size:.8rem; font-weight:700; letter-spacing:.12em }
  .banner{ border:1px solid #C97A2B; padding:.75rem; background:#fff6e9; color:#70420f; border-radius:.75rem; }
  ul { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr)); gap:.8rem; margin:0; padding:0; list-style:none; }
  li {display:flex;flex-direction:column; gap:.4rem; border:1px solid #ddd; background:white; padding:1rem; border-radius:1rem; overflow-wrap:anywhere;}
  .label {font-weight:600;color:#3F6E58}
  strong {font-size:1.55rem;}
  .status {font-size:.875rem; color:#575e58;}
</style>
