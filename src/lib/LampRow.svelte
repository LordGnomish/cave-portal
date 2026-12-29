<script lang="ts">
  import type {Row} from './homeScreen.ts';

  let {thing}: {thing: Row} = $props();
</script>

<!-- Only what is sure has light. A lamp that was on the last time says so in its sentence, and nowhere else. -->
<li class={['card', {unsure: !thing.sure}]} style:--level={thing.sure ? thing.level : 0}>
  <strong>{thing.name}</strong>
  <span>{thing.sentence}</span>
  {#if thing.sure}
    <span class="light"></span>
  {/if}
</li>
