# Glitchpit

Can a coding agent write a program that playtests a game and catches bugs? Glitchpit is a five-room robot platformer in Rust with ten deliberately broken builds and five clean ones. An agent reads the public rules and a Python client, writes a playtester blind, and an external judge replays its inputs against a clean build to verify any bug it reports.

![Replay of the duplicated battery bug in Pump hall at tick 25, showing input tracks and clean versus test state](media/replay.png)

In Pump hall (G01), the robot picks up the battery and rewinds one tick. The clean build returns the battery to the ground. The faulty build leaves one on the ground while keeping one in the robot's hands.

## Results

Four independent coding-agent sessions wrote [Python playtesters](submissions/) from the same public interface without grading feedback. Three hand-written [baselines](baseline.py) share a rule monitor and differ in how they explore. Each program played all 15 builds (5 clean and 10 single-fault) with a 12,000-tick budget per build. Correct reports earn +1, false reports or errors cost 1, and abstaining scores 0.

| Program | Score | Faults found | Verified replay ticks | Budget used |
|---|---:|---:|---:|---:|
| GPT-6.3 Astra, run 1 | 9 | 9/10 | 992 | 80,000 |
| Claude Opus 5.6 | 9 | 9/10 | 2,269 | 89,667 |
| Device search (baseline) | 8 | 8/10 | 676 | 98,919 |
| Seeded random (baseline) | 8 | 8/10 | 996 | 121,568 |
| GPT-6.3 Astra, run 2 | 7 | 7/10 | 463 | 102,981 |
| Gemini 4 Neon | 7 | 7/10 | 1,093 | 116,560 |
| Coverage search (baseline) | 6 | 6/10 | 1,043 | 123,972 |

- Across 105 cases there were 54 verified bug reports, 51 abstentions, zero false reports, and zero runner errors. All 35 clean builds ended in abstention.
- Every agent-written script missed G10 (Late power), where the robot has to land and plug in the battery on the same tick. Two baselines found it.
- Seeded random exploration found 8 of 10 bugs given a strong rule monitor and 12,000 ticks.

| Greenhouse | Foundry |
|---|---|
| ![Greenhouse room with giant robot backdrop and laser gate](media/greenhouse.png) | ![Foundry room with spring jump, hanging robots, and lava floor](media/foundry.png) |

## Play the demo

Needs Rust with the WASM target, Make, Bun, and Node. The recorded [trial](web/static/results.json) is checked in, so playing and stepping through replays needs no model or API key.

```sh
rustup target add wasm32-unknown-unknown
make site
```

Open `web/build/glitchpit.html` directly for a self-contained offline build, or serve `web/build/` as a static site. Move with A/D or arrows, jump with Space, interact with E, rewind with R, pause with P, and reset with Backspace.

Three things to try in the app:

1. Open Replays, pick Pump hall and G01, select Claude Opus 5.6, and step between ticks 24 and 25 to see the battery duplicate.
2. Open Glitch hunt for G01, turn on Frame mode, and try to trigger the bug in fewer ticks than the 25-tick replay.
3. Open Leaderboard, select Device search, and open Late power to inspect the bug every agent script missed.

## Run the evaluation

Native grading targets Ubuntu Linux with Python 3.12, Bubblewrap, Rust, Make, and [uv](https://docs.astral.sh/uv/).

```sh
uv sync --frozen --python /usr/bin/python3.12
make check      # build native and WASM, run tests, check 10,801 frames for parity
make evaluate   # re-run all 105 sandboxed trials into target/trial.json
```

To grade a new playtester, give a coding agent only [TASK.md](TASK.md) and [pit.py](pit.py) in an empty workspace, save its file, and run:

```sh
make native
uv run python evaluate.py candidate.py > target/candidate.json
```

## How it works

```text
submission.py + pit.py -> bounded JSON pipes -> Python host -> native Rust
                                                    |
                                             recorded inputs
                                                    |
                           clean + faulty replay -> rule judge -> results.json
                                                                       |
                                                  browser -> Rust WASM -> Canvas
```

- **One engine.** [src/lib.rs](src/lib.rs) advances integer physics at 60 Hz and compiles to native code and WebAssembly. Native and browser replays matched across all 10,801 frames in 75 checked traces.
- **Isolated playtesters.** [sandbox.py](sandbox.py) runs each submission under Bubblewrap with read-only mounts, no network, a 128 MiB memory cap, and 12-second limits. The engine, fault config, and judge stay outside.
- **Independent judge.** [judge.py](judge.py) replays the submitted button stream from the last reset on both the clean and faulty builds and checks the claimed rule directly. Rewind restores world state, while input tick and budget keep advancing.

## Limits

- Ten seeded bugs across four generated scripts cannot establish a general model ranking.
- The shipped cases are public in this repository. A new blind evaluation needs fresh private faults.
- Bubblewrap isolates local experiments on a shared kernel and is not safe for public untrusted code execution.
- No model was trained on these rewards.
