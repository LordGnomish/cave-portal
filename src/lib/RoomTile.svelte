<script lang="ts">
  import type {Room} from './homeScreen.ts';

  let {room, address, isLost}: {room: Room; address: string; isLost: boolean} = $props();

  const lamps = $derived(room.things.filter(({kind}) => kind === 'lamp'));
  // One lamp that is sure is enough. In a room without lamps the air has to do.
  const isSure = $derived(!isLost && (lamps.length > 0 ? lamps.some(({sure}) => sure) : room.air !== null));
</script>

<a class={['card tile', {unsure: !isSure}]} href={address} style:--level={room.brightness}>
  <strong>{room.name}</strong>
  <span>{room.sentence}</span>
  <span>{room.air}</span>
  <span class="bars">
    {#each lamps as {on, level, sure}}
      <span class={['bar', {off: sure && !on, unsure: !sure}]} style:--level={sure ? level : 0}></span>
    {/each}
  </span>
</a>
