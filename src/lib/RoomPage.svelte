<script lang="ts">
  import type {Room} from './homeScreen.ts';
  import LampRow from './LampRow.svelte';

  let {room, home}: {room: Room; home: {address: string; name?: string}} = $props();
</script>

<section class="room list">
  <div class="beside">
    <a href={home.address} aria-label={home.name}>
      <svg aria-hidden="true" width="32" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </a>
    <h2 tabindex="-1">{room.name}</h2>
  </div>
  <p class="quiet">{room.air ?? room.sentence}</p>
  <ul class="list">
    {#each room.things as thing}
      <LampRow {thing} />
    {/each}
  </ul>
</section>
