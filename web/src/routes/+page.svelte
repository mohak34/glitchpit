<script lang="ts">
  import { onMount } from 'svelte';
  import { Game } from '../lib/game.svelte';
  import Cabinet from '../lib/Cabinet.svelte';
  import { asset } from '../lib/assets';
  import './game.css';

  let game = $state.raw<Game>();
  let failed = $state(false);
  async function load() {
    try {
      const [wasm, data] = await Promise.all([fetch(asset('/sim.wasm')), fetch(asset('/results.json'))]);
      if (!wasm.ok || !data.ok) throw new Error('Game files unavailable');
      game = new Game(await WebAssembly.compile(await wasm.arrayBuffer()), await data.json());
    } catch (error) {
      console.error(error);
      failed = true;
    }
  }
  onMount(() => {
    void load();
  });
</script>

<svelte:head>
  <title>Glitchpit — Robot platformer &amp; playtesting lab</title>
  <meta
    name="description"
    content="Power five rooms, hunt ten glitches and compare your inputs with verified coding-agent replays."
  />
</svelte:head>
{#if game}
  <Cabinet {game} />
{:else}
  <main class="loading" role="status">
    <img src={asset('/bot.svg')} alt="" width="48" height="48" />
    {#if failed}
      <h1>Couldn’t start the engine</h1>
      <p>Check the game files and WebAssembly support, then reload.</p>
      <button class="primary" onclick={() => location.reload()}>Reload</button>
    {:else}<h1>Starting Glitchpit…</h1>{/if}
  </main>
{/if}
