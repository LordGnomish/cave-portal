<script lang="ts">
  import RoomMode from '#lib/RoomMode.svelte';
  import {fixtures} from '#lib/fixtures.ts';
  import {nativeRoomModel} from '#lib/nativeRoom.ts';
  import type {Context} from '#lib/snapshot.ts';
  import bundle from '../../contracts/native-room-client-v1.json';
  const context:Context={scope:{site_id:'site-1',room_id:'room-1',mode:'room'},nowMs:Date.parse(bundle.evaluation_now),offline:false};
  const modes=['Measured','Measured zero','Estimated','Missing','Unsupported','Contradictory','Expired','Hue On','Hue Off','Hue unknown'];
  let selected=$state('room');
  let sample=$state(0);
  const model=$derived(selected==='home'?fixtures.home:nativeRoomModel(bundle.cases[sample],context));
</script>
<svelte:head><title>Cave Portal — local demo</title><meta name="description" content="Read-only synthetic Cave dashboard"/></svelte:head>
<div class="shell">
  <header class="top"><div class="brand"><img src="/cave-mark.svg" alt="" width="44" height="44"/><h1>Cave</h1></div><p>Synthetic native fixture replay · no live device connection</p></header>
  <nav aria-label="View mode">
    <a href="/twin/">Digital twin</a>
    <a href="/charging/">Charging</a>
    <a href="/energy/">Energy plan</a>
    <button aria-pressed={selected === 'room'} onclick={() => selected='room'}>Room</button>
    <button aria-pressed={selected === 'home'} onclick={() => selected='home'}>Home</button>
  </nav>
  {#if selected==='room'}
    <label class="picker">Native fixture scenario
      <select bind:value={sample}>{#each modes as label,i}<option value={i}>{label}</option>{/each}</select>
    </label>
  {/if}
  {#if model}<RoomMode vm={model}/>{:else}<p role="alert">Snapshot rejected. No value displayed.</p>{/if}
  <footer>Read-only fixture · fixed research evaluation clock · no command or cloud dependency at runtime.</footer>
</div>
<style>
  :global(body){margin:0;background:#F6F6F3;color:#202720;font:16px/1.5 system-ui,sans-serif}
  .shell{max-width:65rem;margin:auto;padding:clamp(1rem,3vw,2.5rem)}
  .brand{display:flex;align-items:center;gap:.65rem}.brand img{border-radius:11px;display:block}.top h1{color:#3F6E58;margin:0;font-size:2rem}.top p{margin:0 0 1.5rem;color:#59625b}
  nav{display:flex;gap:.5rem;margin-bottom:1.5rem}button,select{font:inherit;border:1px solid #3F6E58;border-radius:.65rem;background:white;color:#3F6E58;padding:.65rem 1rem}
  button[aria-pressed=true]{background:#3F6E58;color:white}button:focus-visible,select:focus-visible{outline:3px solid #C97A2B;outline-offset:3px}
  .picker{display:flex;gap:.7rem;align-items:center;flex-wrap:wrap;margin-bottom:1.5rem}
  footer{color:#59625b;margin-top:1.5rem;font-size:.85rem}
</style>

