<script lang="ts">
  import {onMount} from 'svelte';
  import {askNames, askValues, type Tools} from '#lib/askHome.ts';
  import {HomeClient, type Names} from '#lib/home.ts';
  import HomePage, {type KeepAsking} from '#lib/HomePage.svelte';
  import {inventedHome} from '#lib/inventedHome.ts';

  let start = $state.raw<{isInvented: boolean; tools: Tools}>();

  // The build knows neither the address nor the language. So the page begins in the browser.
  onMount(() => {
    const isInvented = new URLSearchParams(location.search).has('invented');
    const tools: Tools = {
      fetcher: isInvented ? inventedHome() : fetch,
      wait: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
      now: () => ({stopwatch: performance.now(), clock: Date.now()}),
      chance: (bytes) => crypto.getRandomValues(bytes),
    };
    start = {isInvented, tools};
  });

  // Until watchHome.ts stands here. That one needs every and listen as tools, and no wait.
  const askEveryFiveSeconds: KeepAsking<Tools> = (site, room, tools, tell) => {
    const client = new HomeClient(site, room);
    let names: Names | null = null;
    const tellAll = () => tell({shown: client.shows(tools.now()), names});
    const askNow = () => {
      tellAll();
      askValues(client, tools).then(tellAll);
      if (!names) askNames(client, tools).then((heard) => { names = heard; tellAll(); });
    };
    const timer = setInterval(askNow, 5000);
    askNow();
    return {askNow, wasAway: () => { client.wasAway(); askNow(); }, stop: () => clearInterval(timer)};
  };
</script>

{#if start}<HomePage keepAsking={askEveryFiveSeconds} {...start} />{/if}
