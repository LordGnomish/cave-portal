<script lang="ts" module>
  import type {Told} from './watchHome.ts';
  // It asks the home again and again, and tells what came. Which tools it needs is its own matter: they are only handed on.
  export type KeepAsking<Tools> = (site: string, room: string | null, tools: Tools, tell: (told: Told) => void) =>
    {askNow: () => void; wasAway: () => void; stop: () => void};
</script>

<script lang="ts" generics="Tools">
  import {onMount, tick} from 'svelte';
  import words from '../../contracts/home-words.json';
  import {homeScreen, type Room} from './homeScreen.ts';
  import RoomPage from './RoomPage.svelte';
  import RoomTile from './RoomTile.svelte';
  import './home.css';

  let {keepAsking, tools, isInvented}: {keepAsking: KeepAsking<Tools>; tools: Tools; isInvented: boolean} = $props();

  // Turkish today, and English for all the others. A new language needs its part of home-words.json, and its own words.
  const wanted = navigator.language.split('-')[0] as keyof typeof words;
  const language = words[wanted] ? wanted : 'en';
  // All words that the page has itself.
  const own = language === 'tr'
    ? {back: 'Geri', invented: 'Bu uydurma bir ev. Burada gördüğün hiçbir şey gerçek değil.'}
    : {back: 'Back', invented: 'This is an invented home. Nothing that you see here is real.'};
  let heard = $state.raw<Told>({shown: {state: 'nothing', things: []}, names: null});
  let address = $state(location.hash);
  let asking: ReturnType<KeepAsking<Tools>>;

  const screen = $derived(homeScreen(heard.shown, heard.names, words[language]));
  const open = $derived(screen.rooms.find((room) => addressOf(room) === address));

  // The address of a room is its id. What has no name yet has no id, and no id begins with a dash.
  const addressOf = ({id}: Room) => `#${id ?? '-'}`;

  // The focus goes to the name of the room that was opened, or back to the tile of the one that was left.
  async function follow() {
    const goal = `.tile[href="${CSS.escape(address)}"]`;
    address = location.hash;
    await tick();
    document.querySelector<HTMLElement>(open ? '.room h1' : goal)?.focus();
  }

  onMount(() => {
    document.documentElement.lang = language;
    asking = keepAsking('site-1', null, tools, (told) => { heard = told; });
    return () => asking.stop();
  });
</script>

<svelte:head><title>{open?.name ?? (screen.headline || screen.notice?.title)}</title></svelte:head>
<svelte:window onhashchange={follow} />
<svelte:document onvisibilitychange={() => document.hidden || asking.wasAway()} />

<main class="home">
  {#if isInvented}<p class="card">{own.invented}</p>{/if}
  {#if screen.headline}
    <header>
      <h1>{screen.headline}</h1>
      <p class="quiet">{screen.underline}</p>
    </header>
  {/if}
  <div role="status">
    {#if screen.notice}
      <div class="card unsure beside">
        <svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10M4 21 20 5" stroke-linecap="round" stroke-linejoin="round" /></svg>
        <p><strong>{screen.notice.title}</strong> {screen.notice.sentence}</p>
      </div>
    {/if}
  </div>
  <div class="rooms">
    <ul class="tiles list">
      {#each screen.rooms as room}
        <li><RoomTile {room} address={addressOf(room)} isLost={screen.notice !== null} /></li>{/each}
    </ul>
    {#if open}<RoomPage room={open} back={{address: '#', name: own.back}} />{/if}
  </div>
</main>
