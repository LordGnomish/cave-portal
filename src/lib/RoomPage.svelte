<script lang="ts">
  import type {Room} from './homeScreen.ts';

  let {room, back}: {room: Room; back: {address: string; name: string}} = $props();
</script>

<section class="room list">
  <div class="beside">
    <a href={back.address} aria-label={back.name}>
      <svg aria-hidden="true" width="32" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M15 5l-7 7 7 7" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </a>
    <h1 tabindex="-1">{room.name}</h1>
  </div>
  <p class="quiet">{room.air ?? room.sentence}</p>
  <!-- Only what is sure has light. A lamp that was on the last time says so in its sentence, and nowhere else. -->
  <ul class="list">
    {#each room.things as {name, sentence, sure, level}}
      <li class={['card', {unsure: !sure}]} style:--level={sure ? level : 0}>
        <strong>{name}</strong>
        <span>{sentence}</span>
        {#if sure}<span class="light"></span>{/if}
      </li>{/each}
  </ul>
</section>
