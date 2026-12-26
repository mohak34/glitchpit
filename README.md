# Glitchpit

Glitchpit is a five-room robot platformer and a coding-agent evaluation. The task for an agent is to **write a program that finds and reproduces a broken game rule**. The program sees structured observations, explores under a tick budget and gets one report per build. A separate judge checks the inputs. You can play the same rooms and step through the discoveries in a browser.

## Run the demo

The web build needs Rust with the WASM target, Make, Bun and Node (tested with Rust 1.99, Bun 1.5 and Node 26). The recorded trial is checked in. Playing it needs no model, API key or grading server.

```sh
rustup target add wasm32-unknown-unknown
make site
```

Open `web/build/glitchpit.html` directly for a self-contained offline demo. The rest of `web/build/` is the static SvelteKit site, intended for an origin root. For development, run `make wasm` and `bun --cwd web run dev` after installing the web dependencies.

**Play.** A/D or arrows move, Space jumps, E interacts, R rewinds, P pauses and Backspace resets. On touch, hold a direction and tap another control. Use the battery, plug it into the socket and reach the exit. Levers disable lasers. Blue springs launch automatically. Each room has a guide ghost and a clean exit replay. Practice runs at half speed. The best runs of up to 900 ticks stay in browser storage when available.

**A short interview demo:**

1. Open **Replays → Pump hall → G01**, choose Claude Opus 5.6 and jump to the glitch. At tick 24 the robot holds the battery. At 25, rewind restores the loose battery but leaves the robot holding it too. Step back and forward. The clean build has `carrying=false` at tick 25.
2. Open **Glitch hunt** for the same case. Turn on Frame mode. Tap D 24 times, E once and R once. This takes 26 ticks. The 25-tick program combines movement and pickup on the same tick. Compare the input tracks and try to tie it.
3. Open **Leaderboard → Device search → Late power**. At tick 125 the robot is falling at 12 px/tick. At 126 it lands and plugs in the battery with the switch on. Only the clean gate opens. Every agent-written program missed this fault. Two simple baselines found it.

## Run the evaluation

The native runner targets unprivileged Ubuntu Linux on arm64 or x86-64, with `/usr/bin/python3.12`, Bubblewrap, user namespaces, Rust, Make and uv. Tested with Python 3.12.3 and Bubblewrap 0.9.0. The runner fails closed if isolation is unavailable. Native/WASM parity also needs Node with TypeScript stripping.

```sh
uv sync --frozen --python /usr/bin/python3.12
make check
make evaluate
```

`make check` builds both targets, runs the engine, judge and isolation tests, audits source hashes and scores, and compares every replay frame in Node. `make evaluate` starts 105 fresh submission processes and writes `target/trial.json`, preserving the original [results](web/static/results.json). Compare the files with `cmp web/static/results.json target/trial.json`. The browser tests exercise the production build and offline file:

```sh
make site
node web/node_modules/playwright-core/cli.js install --only-shell chromium
make test-web
```

Alternatively, set `CHROME` to an existing headless Chromium executable. Set `SCREENSHOTS` to a directory to keep the captures.

To try a new playtester, give the coding agent only [TASK.md](TASK.md) and [pit.py](pit.py) in an empty workspace. Freeze the returned file before running it. From the project root:

```sh
make native
uv run python evaluate.py candidate.py > target/candidate.json
```

Run only reviewed local files on a disposable host. The web app accepts no Python. The shipped cases are retired: anyone with the repo, results or WASM can inspect the faults. A new blind trial needs fresh private cases.

## What the trial measured

Four independent sessions wrote [Python playtesters](submissions/) from the same public interface, without grading feedback. Astra was sampled twice at high effort, Opus once at medium and Neon once at high. Each submission was frozen before scoring. The [three baselines](baseline.py) share a hand-written rule monitor. They vary how they reach states: seeded random buttons biased right, device-directed routes with timing perturbations, or replaying short prefixes from an archive of position, inventory, switch and grounding states.

| Program | Score | Faults found | Verified replay ticks | Total budget used |
|---|---:|---:|---:|---:|
| GPT-6.3 Astra, run 1 | 9 | 9/10 | 992 | 80,000 |
| Claude Opus 5.6 | 9 | 9/10 | 2,269 | 89,667 |
| Device search | 8 | 8/10 | 676 | 98,919 |
| Seeded random | 8 | 8/10 | 996 | 121,568 |
| GPT-6.3 Astra, run 2 | 7 | 7/10 | 463 | 102,981 |
| Gemini 4 Neon | 7 | 7/10 | 1,093 | 116,560 |
| Coverage search | 6 | 6/10 | 1,043 | 123,972 |

Every program played five clean and ten single-fault builds. Across 105 cases there were 54 verified reports, 51 abstentions, zero false reports and zero runner errors. All 35 clean trials ended in abstention. Precision was 54/54; recall across the four generated scripts was 32/40. Each correct label earns +1, an incorrect report or protocol/resource error earns −1, and abstention earns 0. Ties favor fewer total ticks in verified final attempts. Budget used includes resets and discarded attempts.

**What failed.** G08 requires using the battery on the exact landing tick; only two generated scripts found it. G10 requires an airborne approach to a powered socket. Reaching the socket on foot misses the fault. A coarse coverage key can merge two visits that differ in vertical velocity or input edges. Even a random action policy can do well with a strong detector and 12,000 ticks. The sample compares these programs on this suite. It cannot establish a model ranking, isolate the effect of the search policy, or measure visual, audio or performance bugs. No model was trained.

## How verification works

```text
submission.py + pit.py  →  bounded JSON pipes  →  Python host  →  native Rust
                                                     ↓
                                              final input trace
                                                     ↓
                              clean + test replay → rule checks → results.json
                                                                    ↓
                                             browser → Rust WASM → Canvas
```

- [Rust](src/lib.rs) advances integer state at 60 Hz. It owns the last 180 live pre-step worlds. Rewind pops one and releases the buttons; input tick and budget still advance. The native binding has one game per thread. The browser uses separate WASM instances for the current and clean runs. Canvas paints observations and never decides a collision.
- [Bubblewrap](sandbox.py) isolates each process with read-only mounts, separate namespaces, no host environment or network access, a 128 MiB address-space cap and 12-second CPU and wall limits. The sandbox sees the Python runtime, public client and submission. The engine, case selection and judge stay outside. This is a local research harness with a shared kernel, unsuitable for a public code execution service.
- [The host](judge.py) validates request types, button masks, durations and budgets. Each reset costs one tick and discards the prior trace. One attempt is at most 900 ticks; all attempts share 12,000. The first submit ends the pipe without a verdict. A report represents exactly the inputs since the last reset.
- A replay contains `version`, zero-based `level`, `fault` and `[mask,count]` runs. For G01, `[[2,23],[10,1],[16,1]]` means right, right + use, rewind. The judge reconstructs **every tick**, even within a batched step. The clean run must satisfy the contract. Separate predicates check the reported rule on the test run. A discrepancy alone earns nothing. The duplicate battery violates both `cell` and `rewind`; either label earns the same single point.
- Human hunts stop at the first state difference for immediate feedback. They have hints, a ghost and optional frame stepping. Their times are separate from the scored programs. Scrubbing reads frames reconstructed from reset; the saved input stream is the source of truth.

[Regression traces](fixtures.py) cover all five clean exits and ten faults. Removing the last tick from each golden witness prevents the violation. [Parity checks](parity.py) cover the clean routes, a history overflow and rewind, the golden cases and every submitted witness: **10,801 identical frames across 75 traces** in the recorded trial. A second full trial produced byte-identical JSON. The game is deterministic; some submissions also consult a wall clock, so a fresh search can vary by host load. Keep the input traces when comparing results.

The first three rooms adapt the approved procedural pixel art; the outdoor rooms use the same drawing primitives. Jersey 10 and Saira Semi Condensed are bundled with their [font licenses](web/static/fonts/). Short effects were generated locally with Earshot, including a switch effect derived from a public-domain key recording.
