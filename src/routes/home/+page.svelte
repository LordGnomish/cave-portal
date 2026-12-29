<script lang="ts">
  import {onMount} from 'svelte';
  import {askNames, askValues, type Tools} from '#lib/askHome.ts';
  import {HomeClient, type Names} from '#lib/home.ts';
  import HomePage, {type KeepAsking} from '#lib/HomePage.svelte';
  import {inventedHome} from '#lib/inventedHome.ts';

  let tools = $state.raw<Tools>();
  let isInvented = $state(false);

  // The build knows neither the address nor the language. So the page begins in the browser.
  onMount(() => {
    isInvented = new URLSearchParams(location.search).has('invented');
    tools = {
      fetcher: isInvented ? inventedHome() : fetch,
      wait: (milliseconds) => new Promise((done) => setTimeout(done, milliseconds)),
      now: () => ({stopwatch: performance.now(), clock: Date.now()}),
      chance: (bytes) => crypto.getRandomValues(bytes),
    };
  });

  // Until card C12-10 brings something better. It asks for the names only until it has them.
  const askEveryFiveSeconds: KeepAsking = (site, room, tools, tell) => {
    const client = new HomeClient(site, room);
    let names: Names | null = null;
    const tellAll = () => tell(client.shows(tools.now()), names);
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

{#if tools}
  <HomePage keepAsking={askEveryFiveSeconds} {tools} {isInvented} />
{/if}
