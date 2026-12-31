<script lang="ts">
  import {browser} from '$app/env';
  import GetInPage from '#lib/GetInPage.svelte';
</script>

<!-- The build knows neither the address nor the language. So the page begins in the browser. -->
{#if browser}<GetInPage hasLink={false} />{/if}
