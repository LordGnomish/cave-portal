<script lang="ts">
  import {onDestroy, tick} from 'svelte';
  import words from '../../contracts/home-words.json';
  import {browserTools} from './browserTools.ts';
  import {homeScreen, type Room} from './homeScreen.ts';
  import {inventedHome} from './inventedHome.ts';
  import RoomPage from './RoomPage.svelte';
  import RoomTile from './RoomTile.svelte';
  import {watchHome, type Told} from './watchHome.ts';
  import './home.css';

  // Turkish today, and English for all the others. A new language needs its part of home-words.json, and its own words.
  const wanted = navigator.language.split('-')[0] as keyof typeof words;
  const language = words[wanted] ? wanted : 'en';
  // All words that the page has itself.
  const own = language === 'tr'
    ? {back: 'Geri', invented: 'Bu uydurma bir ev. Burada gördüğün hiçbir şey gerçek değil.'}
    : {back: 'Back', invented: 'This is an invented home. Nothing that you see here is real.'};
  let heard = $state.raw<Told>({shown: {state: 'nothing', things: []}, names: null});
  let address = $state(location.hash);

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

  document.documentElement.lang = language;
  const isInvented = new URLSearchParams(location.search).has('invented');
  const tools = isInvented ? {...browserTools, ...inventedHome()} : browserTools;
  const watch = watchHome('site-1', null, tools, (told) => { heard = told; });
  onDestroy(watch.stop);
</script>

<svelte:head><title>{open?.name ?? (screen.headline || screen.notice?.title)}</title></svelte:head>
<!-- A pause is over: the page is shown again, or it comes back out of the memory of the browser. -->
<svelte:window onhashchange={follow} onpageshow={({persisted}) => persisted && watch.wasAway()} />
<svelte:document onvisibilitychange={() => document.hidden || watch.wasAway()} />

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
