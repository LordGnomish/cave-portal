<script lang="ts">
  import {onDestroy, tick} from 'svelte';
  import {askDoor} from './askDoor.ts';
  import words from './doorWords.ts';
  import {getIn, type GetInTools, type Shown} from './getIn.ts';
  import {isName} from './home.ts';
  import {passkeys} from './passkeys.ts';
  import './home.css';
  import './getIn.css';

  let {hasLink}: {hasLink: boolean} = $props();

  // The current history entry is cleaned before the house or the device is touched.
  const link = hasLink ? takeLink() : null;
  const deadLink = hasLink && link === null;
  const wanted = navigator.language.split('-')[0] as keyof typeof words;
  const language = words[wanted] ? wanted : 'en';
  const text = words[language];
  document.documentElement.lang = language;

  const BUSY_DELAY_MS = 500;
  let shown = $state.raw<Shown>({page: 'busy'});
  let visible = $state(false);
  let name = $state('');
  let heading = $state<HTMLElement>();
  let busyTimer: ReturnType<typeof setTimeout> | undefined;
  const copy = $derived(copyFor(shown));

  function wait(milliseconds: number): Promise<unknown> {
    return new Promise((resolve) => {
      setTimeout(() => resolve(null), milliseconds);
    });
  }

  function show(next: Shown): void {
    if (busyTimer !== undefined) clearTimeout(busyTimer);
    busyTimer = undefined;
    shown = next;
    if (next.page === 'busy') {
      visible = false;
      busyTimer = setTimeout(() => {
        busyTimer = undefined;
        visible = true;
        void focusHeading();
      }, BUSY_DELAY_MS);
      return;
    }
    visible = true;
    void focusHeading();
    if (next.page === 'in') location.replace('/home');
  }

  async function focusHeading(): Promise<void> {
    await tick();
    heading?.focus();
  }

  const tools: GetInTools = {
    ask: (name, body) => askDoor(name, body, {fetcher: fetch, wait}),
    device: passkeys({
      PublicKeyCredential: window.PublicKeyCredential,
      credentials: navigator.credentials,
      host: location.hostname,
    }),
    wait,
  };
  const gettingIn = deadLink ? null : getIn(link, tools, show);
  if (deadLink) show({page: 'no', why: 'dead-link', again: false});

  onDestroy(() => {
    if (busyTimer !== undefined) clearTimeout(busyTimer);
    gettingIn?.stop();
  });

  function submitName(event: SubmitEvent): void {
    event.preventDefault();
    if (isName(name)) gettingIn?.press(name);
  }

  function copyFor(page: Shown): {title: string; sentence: string} {
    if (page.page === 'no') return text.no[page.why];
    if (page.page === 'ready') {
      return {title: text.ready.title(page.name), sentence: text.ready.sentence};
    }
    return text[page.page];
  }

  function actionFor(page: 'start' | 'ready' | 'accepted'): string {
    return text[page].button;
  }

  function groupDigits(digits: string): string {
    return digits.slice(0, 3) + ' ' + digits.slice(3);
  }

  function takeLink(): string | null {
    const taken = location.hash.slice(1);
    history.replaceState(history.state, '', location.pathname + location.search);
    return taken.length === 43 ? taken : null;
  }
</script>

<svelte:head><title>{copy.title}</title></svelte:head>
<!-- For another link in the same tab a browser loads nothing, because only the part behind the # is new. So the page begins anew. -->
<svelte:window onhashchange={() => hasLink && location.reload()} />

<main class="home door">
  <section class={['list', {card: visible}]}>
    <div class="list" role="status" aria-atomic="true">
      {#if visible}
        <h1 tabindex="-1" bind:this={heading}>{copy.title}</h1>
        <p class="quiet">{copy.sentence}</p>
        {#if shown.page === 'compare'}
          <p class="digits">{groupDigits(shown.digits)}</p>
        {/if}
      {/if}
    </div>
    {#if visible}
      {#if shown.page === 'start' || shown.page === 'ready' || shown.page === 'accepted'}
        <button class="door-button" type="button" onclick={() => gettingIn?.press()}>
          {actionFor(shown.page)}
        </button>
      {:else if shown.page === 'name'}
        <form class="list" onsubmit={submitName}>
          <label class="door-field">
            {text.name.label}
            <input type="text" name="name" autocomplete="name" bind:value={name} />
          </label>
          <button class="door-button" type="submit" disabled={!isName(name)}>
            {text.name.button}
          </button>
        </form>
      {:else if shown.page === 'no' && shown.why === 'known'}
        <a class="door-button" href="/sign-in">{text.signIn}</a>
      {:else if shown.page === 'no' && shown.again}
        <button class="door-button" type="button" onclick={() => gettingIn?.press()}>
          {text.again}
        </button>
      {/if}
    {/if}
  </section>
</main>
