<script lang="ts">
  import RoomMode from '#lib/RoomMode.svelte';
  import {fixtures} from '#lib/fixtures.ts';
  let selected = $state('room');
</script>
<svelte:head><title>Cave Portal — local demo</title><meta name="description" content="Read-only synthetic Cave dashboard"/></svelte:head>
<div class="shell">
  <header class="top"><h1>Cave</h1><p>Synthetic local demo · no device connection</p></header>
  <nav aria-label="View mode">
    <button aria-pressed={selected === 'room'} onclick={() => selected='room'}>Room</button>
    <button aria-pressed={selected === 'home'} onclick={() => selected='home'}>Home</button>
  </nav>
  <RoomMode vm={fixtures[selected]}/>
  <footer>Read-only fixture · no command or cloud dependency at runtime.</footer>
</div>
<style>
  :global(body){margin:0;background:#F6F6F3;color:#202720;font:16px/1.5 system-ui,sans-serif}
  .shell{max-width:65rem;margin:auto;padding:clamp(1rem,3vw,2.5rem)}
  .top h1{color:#3F6E58;margin:0;font-size:2rem}.top p{margin:0 0 1.5rem;color:#59625b}
  nav{display:flex;gap:.5rem;margin-bottom:1.5rem}button{font:inherit;border:1px solid #3F6E58;border-radius:.65rem;background:white;color:#3F6E58;padding:.65rem 1rem}
  button[aria-pressed=true]{background:#3F6E58;color:white}button:focus-visible{outline:3px solid #C97A2B;outline-offset:3px}
  footer{color:#59625b;margin-top:1.5rem;font-size:.85rem}
</style>
