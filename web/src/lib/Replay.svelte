<script lang="ts">
  import { Game, differences, controls, faults } from './game.svelte';
  import { unpack } from './sim';
  import Icon from './Icon.svelte';
  let { game: g }: { game: Game } = $props();
  const delta = $derived(differences(g.frame, g.clean));
  const split = $derived(g.trace.findIndex((frame, i) => differences(frame, g.original[i]).length > 0));
  function go(tick: number) {
    g.replaying = false;
    g.seek(tick);
  }
</script>

<div class="transport">
  <button
    class="primary square"
    aria-label={g.replaying ? 'Pause replay' : 'Play replay'}
    onclick={() => g.toggleReplay()}
  >
    <Icon name={g.replaying ? 'pause' : 'play'} />
  </button>
  <button
    class="square"
    aria-label="Previous frame"
    disabled={g.frame.tick === 0}
    onclick={() => go(g.frame.tick - 1)}
  >
    <Icon name="prev" />
  </button>
  <input
    type="range"
    min="0"
    max={g.inputs.length}
    value={g.frame.tick}
    aria-label="Replay tick"
    oninput={(e) => go(+e.currentTarget.value)}
  />
  <button
    class="square"
    aria-label="Next frame"
    disabled={g.frame.tick === g.inputs.length}
    onclick={() => go(g.frame.tick + 1)}
  >
    <Icon name="next" />
  </button>
  <span>{g.frame.tick} / {g.inputs.length}</span>
  <select aria-label="Playback speed" bind:value={g.speed}>
    {#each [0.25, 0.5, 1, 2] as rate}<option value={rate}>{rate}×</option>{/each}
  </select>
</div>
<div class="tape">
  {#each controls as control}
    <span>{control.label}</span>
    <div class="track">
      {#each g.recording.tape.inputs as [mask, count]}
        <i class={{ pressed: mask & control.bit }} style:flex-grow={count}></i>
      {/each}
      <b style:left={`${(100 * g.frame.tick) / g.inputs.length}%`}></b>
    </div>
  {/each}
</div>
<div class="compare">
  <label>
    Recording
    <select aria-label="Recording" value={g.selected} onchange={(e) => g.select(+e.currentTarget.value)}>
      {#each g.tapes as t, i}<option value={i}>{t.name} · {unpack(t.tape).length}t</option>{/each}
    </select>
  </label>
  <label>
    Ghost
    <select aria-label="Ghost" value={g.compare} onchange={(e) => g.setGhost(+e.currentTarget.value)}>
      <option value={-1}>Clean build · same inputs</option>
      {#each g.tapes as t, i}{#if i !== g.selected}<option value={i}>
            {t.name} · {unpack(t.tape).length}t
          </option>{/if}{/each}
    </select>
  </label>
  {#if split > 0}<button class="accent" onclick={() => go(split)}>Jump to glitch · {split}t</button>{/if}
</div>
<section class="findings" aria-live="polite">
  {#if g.fault}
    <h2>{faults[g.fault - 1][0]}</h2>
    <p>
      {faults[g.fault - 1][2]}
      {#if g.recording.claim}Reported as <strong>{g.recording.claim}</strong> after {g.recording.steps?.toLocaleString(
          'en-US',
        )} budget ticks.{/if}
    </p>
    <p class="delta">
      Clean → test at tick {g.frame.tick}: {delta.length
        ? delta.map((k) => `${k}: ${g.clean[k]} → ${g.frame[k]}`).join(' · ')
        : 'identical state'}
    </p>
    <button onclick={() => g.start('Glitch hunt', g.level, g.fault)}>
      Try this glitch <Icon name="right" />
    </button>
  {:else}
    <h2>Clean exit</h2>
    <p>Follow the input tracks to see exactly when to jump, use the battery and cross the room.</p>
    <button onclick={() => g.start('Play', g.level)}>Play this room <Icon name="right" /></button>
  {/if}
</section>
