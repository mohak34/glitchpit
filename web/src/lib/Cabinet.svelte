<script lang="ts">
  import { onMount } from 'svelte';
  import { createScene } from './art.js';
  import { asset } from './assets';
  import {
    Game,
    controls,
    differences,
    faults,
    index,
    keys,
    modes,
    rooms,
    seconds,
    tips,
    type Mode,
  } from './game.svelte';
  import { LIMIT, unpack } from './sim';
  import Icon from './Icon.svelte';
  import Leaderboard from './Leaderboard.svelte';
  import Replay from './Replay.svelte';

  let { game: g }: { game: Game } = $props();
  let canvas = $state<HTMLCanvasElement>();
  let shell: HTMLElement;
  let dialog: HTMLDialogElement;
  let panel = $state<'Rooms' | 'How to play' | 'Cases'>('Rooms');
  let held = $state(0);
  let queued = 0;
  const presses = new Map<string, number>();
  const hunt = $derived(g.mode === 'Glitch hunt');
  const replay = $derived(g.mode === 'Replays');
  const board = $derived(g.mode === 'Leaderboard');
  const best = $derived(g.best[`${g.level}:${g.fault}`]);
  const ghost = $derived(replay ? g.compare !== -1 || !!g.fault : g.showGhost);
  let full = $state(false);
  let fullscreenAvailable = $state(false);
  let failure = $state(false);
  let draw: ReturnType<typeof createScene> | undefined;
  let drawnLevel = -1;
  let reduced = false;

  function press(key: string, bit: number) {
    if (bit) {
      presses.set(key, bit);
      queued |= bit;
    } else presses.delete(key);
    held = 0;
    for (const b of presses.values()) held |= b;
  }
  function clear() {
    presses.clear();
    held = queued = 0;
  }
  function pause() {
    clear();
    g.replaying = false;
    if (!board && !replay && g.begun && !g.atEnd) g.paused = true;
  }
  function show(p: typeof panel) {
    pause();
    panel = p;
    dialog.showModal();
  }
  function start(mode: Mode, level = g.level, fault = g.fault, name?: string) {
    dialog.close();
    clear();
    g.start(mode, level, fault, name);
  }
  function modeChange(mode: Mode) {
    if (mode === g.mode) return;
    start(mode, g.level, mode === 'Replays' && !g.fault ? g.level * 2 + 1 : g.fault);
  }
  function reset() {
    clear();
    g.reset();
  }
  function step(bit = 0) {
    g.tick(held | bit);
    queued = 0;
  }
  function keydown(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey || dialog.open || board) return;
    if (e.target instanceof HTMLSelectElement || e.target instanceof HTMLInputElement) return;
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))
      return;
    if (replay) {
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) g.toggleReplay();
      }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        g.replaying = false;
        g.seek(g.frame.tick + (e.code === 'ArrowLeft' ? -1 : 1));
      }
      return;
    }
    if (keys[e.code] || ['Backspace', 'Escape', 'KeyP', 'Period'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Backspace') reset();
    if ((e.code === 'Escape' || e.code === 'KeyP') && !g.atEnd) {
      clear();
      g.paused = !g.paused;
    }
    if (keys[e.code] && !g.paused && !g.atEnd) {
      press(e.code, keys[e.code]);
      if (g.stepping) step();
    }
    if (e.code === 'Period' && g.stepping) step();
  }
  function down(e: PointerEvent, bit: number) {
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    press(String(e.pointerId), bit);
    if (g.stepping) step();
  }
  function up(e: PointerEvent) {
    press(String(e.pointerId), 0);
  }
  function trackFull() {
    full = !!document.fullscreenElement;
  }
  async function fullscreen() {
    try {
      if (full) await document.exitFullscreen();
      else await shell.requestFullscreen();
    } catch {
      fullscreenAvailable = false;
    }
  }
  onMount(() => {
    fullscreenAvailable = document.fullscreenEnabled;
    reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = performance.now(),
      time = 0,
      debt = 0,
      id = 0;
    function animate(now: number) {
      const dt = Math.max(0, Math.min(100, now - last));
      last = now;
      if (!board && canvas) {
        try {
          if (drawnLevel !== g.level || !draw) {
            draw = createScene(canvas, g.level, g.room);
            drawnLevel = g.level;
          }
          if (!g.paused && !dialog.open) {
            debt += dt * 0.06 * (replay ? g.speed : g.slow ? 0.5 : 1);
            while (debt >= 1) {
              if (!g.stepping) g.tick(held | queued);
              queued = 0;
              debt--;
            }
            if (!reduced) time += dt * 0.06;
          }
          const f = g.frame;
          const other = ghost ? g.ghost[Math.min(f.tick, g.ghost.length - 1)] : undefined;
          draw(f, g.mask, g.facing, time, !replay && g.interact && !g.atEnd && !f.dead, other);
        } catch (error) {
          console.error(error);
          failure = true;
          return;
        }
      } else drawnLevel = -1;
      id = requestAnimationFrame(animate);
    }
    id = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(id);
  });
</script>

<svelte:window
  onkeydown={keydown}
  onkeyup={(e) => press(e.code, 0)}
  onblur={pause}
  onpointerup={up}
  onpointercancel={up}
  onclick={(e) => {
    if (e.detail && document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
  }}
/>
<svelte:document
  onfullscreenchange={trackFull}
  onvisibilitychange={() => {
    if (document.hidden) pause();
  }}
/>

<header>
  <div class="bar">
    <button class="brand" aria-label="Glitchpit home" onclick={() => modeChange('Play')}>
      <img src={asset('/bot.svg')} width="32" height="32" alt="" />GLITCH<span>PIT</span>
    </button>
    <nav aria-label="Game modes">
      {#each modes as mode}
        <button aria-current={g.mode === mode ? 'page' : undefined} onclick={() => modeChange(mode)}>
          {mode}
        </button>
      {/each}
    </nav>
    <div class="utilities">
      <button
        class="square"
        title="Sound"
        aria-label="Sound"
        aria-pressed={g.sound}
        onclick={() => g.toggleSound()}
      >
        <Icon name={g.sound ? 'sound' : 'mute'} />
      </button>
      <button
        class="square"
        title="How to play"
        aria-label="How to play"
        onclick={() => show('How to play')}
      >
        <Icon name="help" />
      </button>
    </div>
  </div>
</header>
{#if board}<Leaderboard game={g} />{/if}
<main bind:this={shell} class={{ replay, full, board }}>
  {#if !board}
    <div class="toolbar">
      <button
        class="chooser"
        aria-label={hunt || replay ? 'Select case' : 'Select room'}
        onclick={() => show(hunt || replay ? 'Cases' : 'Rooms')}
      >
        <span class="serial">{g.fault ? 'G' + index(g.fault - 1) : index(g.level)}</span>
        <span>{rooms[g.level]}</span><Icon name="down" size={14} />
      </button>
      {#if !hunt && !replay}
        <div class="steps" aria-label="Rooms">
          {#each rooms as title, i}
            <button
              {title}
              aria-label={`Room ${i + 1}: ${title}`}
              aria-pressed={g.level === i}
              class={{ cleared: g.best[`${i}:0`] }}
              onclick={() => start('Play', i)}
            >
              {#if g.best[`${i}:0`]}<Icon name="check" size={14} />{:else}{i + 1}{/if}
            </button>
          {/each}
        </div>
      {:else if hunt}
        <span class="target">{g.agent?.name} · {g.target}t</span>
      {:else}
        <span class="target">{g.recording.name}</span>
      {/if}
      <div class="instruments">
        <span class="clock">
          <Icon name="clock" />{hunt ? `${g.frame.tick}t` : seconds(g.frame.tick)}
        </span>
        {#if !replay}
          <button
            class="square"
            aria-label={g.paused ? 'Resume' : 'Pause'}
            title="Pause (P)"
            disabled={g.atEnd}
            onclick={() => {
              clear();
              g.paused = !g.paused;
            }}
          >
            <Icon name={g.paused ? 'play' : 'pause'} />
          </button>
          <button class="square" aria-label="Restart" title="Restart (Backspace)" onclick={reset}>
            <Icon name="restart" />
          </button>
        {/if}
        {#if fullscreenAvailable}
          <button
            class="square expand"
            aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
            onclick={fullscreen}
          >
            <Icon name="expand" />
          </button>
        {/if}
      </div>
    </div>

    <div class="machine">
      <div class={['screen', { rewinding: g.mask & 16 && !g.atEnd && !replay }]}>
        <canvas
          bind:this={canvas}
          width="384"
          height="216"
          aria-label={`${rooms[g.level]}: ${g.objective}`}
        >
          Play with A, D, Space, E and R.
        </canvas>
        {#if failure || g.paused || (g.atEnd && !replay)}
          <div class="overlay" role="status">
            {#if failure}
              <h2>Renderer stopped</h2>
              <button class="primary" onclick={() => location.reload()}>Reload game</button>
            {:else if g.paused}
              <h2>Paused</h2>
              <div>
                <button class="primary" onclick={() => (g.paused = false)}>Resume</button><button
                  onclick={reset}
                >
                  Restart
                </button>
              </div>
            {:else if g.found}
              <h2>Glitch found!</h2>
              <p>
                {g.frame.tick} ticks · {g.target === g.frame.tick
                  ? 'Tied with'
                  : `${Math.abs(g.target - g.frame.tick)} ${g.target > g.frame.tick ? 'fewer' : 'more'} than`}
                {g.agent?.name}
              </p>
              <div>
                <button
                  class="primary"
                  onclick={() => start('Replays', g.level, g.fault, 'Personal best')}
                >
                  See replay
                </button><button
                  onclick={() => start('Glitch hunt', Math.floor((g.fault % 10) / 2), (g.fault % 10) + 1)}
                >
                  Next glitch
                </button>
              </div>
            {:else if hunt}
              <h2>{g.expired ? 'Out of ticks' : 'No glitch yet'}</h2>
              <div>
                <button class="primary" onclick={reset}>Try again</button><button
                  onclick={() => start('Replays')}
                >
                  Watch a run
                </button>
              </div>
            {:else}
              <h2>{g.level === 4 ? 'Last exit reached' : 'Room cleared'}</h2>
              <p>
                {seconds(g.frame.tick)} s · {g.frame.tick > LIMIT
                  ? 'Over the 900-tick replay limit'
                  : 'Battery delivered'}
              </p>
              <div>
                <button
                  class="primary"
                  onclick={() => (g.level < 4 ? start('Play', g.level + 1) : start('Glitch hunt', 0, 1))}
                >
                  {g.level === 4 ? 'Hunt glitches' : 'Next room'}
                  <Icon name="right" />
                </button><button onclick={reset}>Again</button>
              </div>
            {/if}
          </div>
        {/if}
      </div>
      {#if !replay}
        <div class="status">
          <div class={['objective', { danger: g.frame.dead }]} aria-live="polite">
            <Icon
              name={g.frame.dead
                ? 'rewind'
                : g.frame.open
                  ? 'flag'
                  : g.frame.carrying
                    ? 'plug'
                    : 'battery'}
              size={18}
            />
            {hunt && !g.frame.dead ? faults[g.fault - 1][0] : g.objective}
          </div>
          <div class="history" title="Up to three seconds of rewind">
            <Icon name="rewind" size={14} /><span class="segments">
              <i style:width={`${(100 * g.frame.history) / 180}%`}></i>
            </span>
            <span>{(g.frame.history / 60).toFixed(1)}s</span>
          </div>
        </div>
      {/if}
    </div>
    {#if replay}
      <Replay game={g} />
    {:else}
      <div class="controls" aria-label="Controls">
        {#each controls as c}
          <button
            class={{ active: held & c.bit, lit: c.bit === 8 && g.interact }}
            disabled={g.atEnd || g.paused}
            onpointerdown={(e) => down(e, c.bit)}
            onlostpointercapture={up}
            onclick={(e) => {
              if (!e.detail) {
                if (g.stepping) step(c.bit);
                else queued |= c.bit;
              }
            }}
          >
            <Icon name={c.icon} size={18} /><span>{c.label}</span><kbd>{c.key}</kbd>
          </button>
        {/each}
      </div>
      <div class="extras">
        {#if hunt}
          <span>{g.frame.tick} / 900 ticks</span>
          <button aria-pressed={g.hint} onclick={() => (g.hint = !g.hint)}>
            {g.hint ? 'Hide hint' : 'Show hint'}
          </button>
          <button
            aria-pressed={g.stepping}
            onclick={() => {
              clear();
              g.stepping = !g.stepping;
            }}
          >
            Frame mode
          </button>
        {:else}
          <span>{best ? `Best: ${seconds(unpack(best).length)} s` : g.room.name}</span>
        {/if}
        {#if g.stepping}
          <button disabled={g.paused || g.atEnd} onclick={() => step()}>Advance <kbd>.</kbd></button>
        {:else}
          <button aria-pressed={g.slow} onclick={() => (g.slow = !g.slow)}>Practice · ½ speed</button>
        {/if}
        <button aria-pressed={g.showGhost} onclick={() => (g.showGhost = !g.showGhost)}>
          <Icon name="ghost" size={14} />
          {hunt ? 'Rival ghost' : 'Guide ghost'}
        </button>
        <button
          onclick={() => start('Replays', g.level, g.fault, best && !hunt ? 'Personal best' : undefined)}
        >
          <Icon name="play" size={12} />
          {hunt ? 'Watch rival' : best ? 'Best replay' : 'Exit route'}
        </button>
      </div>
      {#if hunt}
        <section class="brief">
          {#if g.stepping}
            <p class="delta">
              Each press advances one tick. Hold buttons to combine them. Advance or press . for one more
              tick. Position: {g.frame.x}, {g.frame.y} · Vertical speed: {g.frame.vy}
            </p>
          {/if}
          <h2>Trigger a glitch in fewer ticks</h2>
          <p>
            Race {g.agent?.name}’s {g.target}-tick replay. The game stops when your build first disagrees
            with the clean one.
          </p>
          {#if g.hint}<p class="delta">{faults[g.fault - 1][1]}</p>{/if}
          {#if g.found}<p class="delta">
              {faults[g.fault - 1][2]}
              {differences(g.frame, g.clean)
                .map((k) => `${k}: ${g.clean[k]} → ${g.frame[k]}`)
                .join(' · ')}
            </p>{/if}
        </section>
      {:else}
        <p class="tip">{tips[g.level]}</p>
      {/if}
    {/if}
    {#if g.storageError}<p role="status">
        Local saves are unavailable. Keep this tab open to retain your runs.
      </p>{/if}
  {/if}
  <dialog bind:this={dialog} aria-labelledby="panel-title">
    <div class="dialog-heading">
      <h2 id="panel-title">{panel === 'Cases' ? 'Choose a replay or glitch' : panel}</h2>
      <button onclick={() => dialog.close()}>Close</button>
    </div>
    {#if panel === 'How to play'}
      <p>
        Move with A / D or the arrow keys. Jump with Space. Press E near a battery, socket or switch when
        the E marker appears. Each use needs a new press.
      </p>
      <p>
        Plug the battery into the socket and reach the lit exit. Throw the lever to disable a laser. Walk
        onto a blue spring to launch. Platforms let you jump through from below.
      </p>
      <p>
        Hold R to rewind up to three seconds, even after a fall. The timer keeps counting. P pauses,
        Backspace restarts. On touch, hold a direction while tapping Jump or Use.
      </p>
      <p>
        Practice slows time by half. Your fastest wins within 900 ticks are saved on this device. A guide
        ghost shows one route.
      </p>
      <h3>Glitch hunt</h3>
      <p>
        Trigger one of ten public faults and compare with a real submitted input trace. The clock starts
        on your first input. Use Replays to step through individual frames and compare with the clean
        build.
      </p>
    {:else}
      <div class="choices">
        {#each rooms as title, i}
          <div>
            <h3>{index(i)} / {title}</h3>
            {#if panel === 'Rooms' || replay}
              <button onclick={() => start(g.mode, i, 0)}>
                {replay ? 'Clean exit' : title}
                {#if g.best[`${i}:0`]}<Icon name="check" />{/if}
              </button>
            {/if}
            {#if panel === 'Cases'}
              {#each [i * 2 + 1, i * 2 + 2] as n}
                <button onclick={() => start(g.mode, i, n)}>
                  G{index(n - 1)} · {faults[n - 1][0]}
                  {#if g.best[`${i}:${n}`]}<Icon name="check" />{/if}
                </button>
              {/each}
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </dialog>
</main>
