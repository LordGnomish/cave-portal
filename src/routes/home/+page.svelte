<script lang="ts">
  import {browser} from '$app/env';
  import HomePage from '#lib/HomePage.svelte';
</script>

<!-- The build knows neither the address nor the language. So the page begins in the browser. -->
{#if browser}<HomePage />{/if}
