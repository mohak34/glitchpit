<script lang="ts">
  import { Game, faults, index, rooms } from './game.svelte';
  import Icon from './Icon.svelte';
  import { asset } from './assets';
  let { game }: { game: Game } = $props();
  let selected = $state(0);
  const run = $derived(game.report.runs[selected]);
  const num = (n: number) => n.toLocaleString('en-US');
</script>

<section class="scores">
  <h1>Leaderboard</h1>
  <p>
    Four agent-written programs and three baselines played 15 builds each. Select a run to inspect its
    reports.
  </p>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th>Run</th><th>Score</th><th>Recall</th><th>False</th><th>Errors</th><th>Witness ticks</th><th>
            Budget used
          </th>
        </tr>
      </thead>
      <tbody>
        {#each game.report.runs as r, i}
          <tr class={{ current: i === selected }}>
            <td>
              <button aria-pressed={i === selected} onclick={() => (selected = i)}>
                <span>{i + 1}</span>
                {r.name}{#if r.baseline}<small>baseline</small>{/if}
              </button>
            </td>
            <td>{r.score}</td><td>{r.hits}/10</td><td>{r.false}</td><td>{r.errors}</td><td>
              {num(r.ticks)}
            </td><td>{num(r.steps)}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <div class="run-heading">
    <h2>{run.name}</h2>
    <span>
      {run.precision === null ? 'No claims' : `${Math.round(run.precision * 100)}% precision`} · {run.cases.filter(
        (c) => c.score === 0,
      ).length} abstentions
    </span>
  </div>
  <div class="matrix">
    {#each rooms as title, i}
      <div>
        <h3>{index(i)} / {title}</h3>
        {#each run.cases.filter((c) => c.level === i) as c}
          <button
            disabled={!c.replay || c.score !== 1}
            onclick={() => game.start('Replays', i, c.fault, run.name)}
          >
            <span>{c.fault ? faults[c.fault - 1][0] : 'Clean build'}</span>
            <strong>
              {c.error ||
                (c.score === 1
                  ? `${c.claim} · ${c.violations[c.claim!]}t`
                  : c.score === 0
                    ? 'Abstained'
                    : 'False report')}
            </strong>
            {#if c.score === 1}<Icon name="play" size={12} />{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>
  <details open>
    <summary>How scoring works</summary>
    <p>
      Each program saw the same rules and Python API. In a fresh sandbox per build, it had 12,000 ticks,
      including resets, and 900 ticks per attempt. It could name one broken rule on its final attempt or
      abstain.
    </p>
    <p>
      The judge replays that attempt on the clean engine and the test build. A report earns +1 only if the
      named rule actually fails. A false report or runner error costs 1. Ties favor fewer total ticks in
      verified replays. Budget used includes discarded attempts.
    </p>
    <p>
      Recall counts faults found out of ten. Precision counts correct labels among reports. Each room has
      one clean build and two independent faults. This is a public, retired trial. Four scripts are too
      small a sample to rank models.
    </p>
    <p><a href={asset('/results.json')} download="results.json">Download results and input traces</a></p>
  </details>
</section>
