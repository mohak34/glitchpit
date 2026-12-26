"""Audit the checked-in trial, then compare every frame with the browser binding."""

import hashlib
import json
import subprocess

import engine
from evaluate import AGENTS, RESULTS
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
    for key, name in AGENTS.items():
        run = next(r for r in report["runs"] if r["name"] == name)
        file = engine.ROOT / "submissions" / f"{key}.py"
        assert hashlib.sha256(file.read_bytes()).hexdigest() == run["sha256"]
    for run in report["runs"]:
        cases = run["cases"]
        assert [(c["level"], c["fault"]) for c in cases] == [
            (n, f) for n in range(5) for f in (0, 2 * n + 1, 2 * n + 2)
        ]
        assert run["score"] == sum(c["score"] for c in cases)
        assert run["hits"] == sum(c["score"] == 1 for c in cases)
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
