"""Audit the checked-in trial, then compare every frame with the browser binding."""

import json
import subprocess

import engine
from evaluate import AGENTS, BASELINES, RESULTS, baseline_source, summarize
from fixtures import SOLUTIONS, WITNESSES
from judge import Replay, unpack, verify
from pit import REWIND, RIGHT


def main() -> None:
    tapes = [
        Replay(version=engine.VERSION, level=i, fault=0, inputs=engine.pack(inputs))
        for i, inputs in enumerate(SOLUTIONS)
    ]
    rewind = [RIGHT] * 20 + [0] * 180 + [REWIND] * 190 + SOLUTIONS[0]
    tapes.append(Replay(version=engine.VERSION, level=0, fault=0, inputs=engine.pack(rewind)))
    report = json.loads(RESULTS.read_text())
    assert report["version"] == engine.VERSION
    assert len(report["gold"]) == 10 and len(report["exits"]) == 5
    for i, tape in enumerate(report["exits"]):
        assert tape["level"] == i and tape["fault"] == 0
        assert engine.replay(i, 0, unpack(tape))[-1]["won"]
        tapes.append(tape)
    for fault, (tape, (labels, keys)) in enumerate(zip(report["gold"], WITNESSES, strict=True), 1):
        assert tape["fault"] == fault and unpack(tape) == keys
        assert verify(tape) == dict.fromkeys(labels, len(keys))
        tapes.append(tape)
    sources = {
        name: (engine.ROOT / "submissions" / f"{key}.py").read_bytes()
        for key, name in AGENTS.items()
    }
    sources.update({name: baseline_source(key) for key, name in BASELINES.items()})
    assert sorted(sources) == sorted(r["name"] for r in report["runs"])
    assert report["runs"] == sorted(report["runs"], key=lambda r: (-r["score"], r["ticks"]))
    for run in report["runs"]:
        cases = run["cases"]
        assert [(c["level"], c["fault"]) for c in cases] == [
            (n, f) for n in range(5) for f in (0, 2 * n + 1, 2 * n + 2)
        ]
        name = run["name"]
        assert run == summarize(name, name in BASELINES.values(), sources[name], cases)
        for case in cases:
            if tape := case["replay"]:
                assert tape["level"] == case["level"] and tape["fault"] == case["fault"]
                assert verify(tape) == case["violations"]
                assert case["score"] == (1 if case["claim"] in case["violations"] else -1)
                tapes.append(tape)
            else:
                assert case["score"] == (-1 if case["error"] else 0)
    payload = [
        {
            "tape": tape,
            "room": engine.reset(tape["level"]),
            "frames": engine.replay(tape["level"], tape["fault"], unpack(tape)),
        }
        for tape in tapes
    ]
    subprocess.run(["node", "parity.mjs"], input=json.dumps(payload), text=True, check=True)


if __name__ == "__main__":
    main()
