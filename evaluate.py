"""Run the frozen trial or grade a new file without changing the trial."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TypedDict

import engine
from fixtures import SOLUTIONS, WITNESSES
from judge import Replay, Result, run_case, unpack, verify

ROOT = engine.ROOT
RESULTS = ROOT / "web/static/results.json"
AGENTS = {
    "astra1": "GPT-6.3 Astra · run 1",
    "astra2": "GPT-6.3 Astra · run 2",
    "claude": "Claude Opus 5.6",
    "neon": "Gemini 4 Neon",
}
BASELINES = {"random": "Seeded random", "directed": "Device search", "coverage": "Coverage search"}


class Trial(TypedDict):
    name: str
    baseline: bool
    sha256: str
    cases: list[Result]
    score: int
    hits: int
    false: int
    errors: int
    recall: float
    precision: float | None
    ticks: int
    steps: int


class Report(TypedDict):
    version: int
    runs: list[Trial]
    exits: list[Replay]
    gold: list[Replay]


def summarize(name: str, baseline: bool, source: bytes, cases: list[Result]) -> Trial:
    hits = sum(c["score"] == 1 for c in cases)
    false = sum(c["score"] == -1 and not c["error"] for c in cases)
    errors = sum(c["error"] is not None for c in cases)
    ticks = sum(len(unpack(c["replay"])) for c in cases if c["score"] == 1 and c["replay"])
    return Trial(
        name=name,
        baseline=baseline,
        sha256=hashlib.sha256(source).hexdigest(),
        cases=cases,
        score=hits - false - errors,
        hits=hits,
        false=false,
        errors=errors,
        recall=hits / 10,
        precision=hits / (hits + false) if hits + false else None,
        ticks=ticks,
        steps=sum(c["steps"] for c in cases),
    )


def trial(path: Path, name: str, baseline: bool = False) -> Trial:
    if path.is_symlink() or not path.is_file():
        raise ValueError("submission must be a regular file")
    source = path.read_bytes()
    cases = [
        run_case(path, level, fault)
        for level in range(5)
        for fault in (0, 2 * level + 1, 2 * level + 2)
    ]
    if path.read_bytes() != source:
        raise RuntimeError("submission changed during trial")
    return summarize(name, baseline, source, cases)


def baseline_source(policy: str) -> bytes:
    source = (ROOT / "baseline.py").read_text()
    if policy not in BASELINES or source.count('POLICY = "random"') != 1:
        raise ValueError("missing baseline policy")
    return source.replace('POLICY = "random"', f'POLICY = "{policy}"').encode()


def benchmark(tmp: Path) -> Report:
    gold: list[Replay] = []
    exits: list[Replay] = []
    for level, inputs in enumerate(SOLUTIONS):
        frames = engine.replay(level, 0, inputs)
        win = next(i for i, s in enumerate(frames) if s["won"])
        exits.append(
            Replay(version=engine.VERSION, level=level, fault=0, inputs=engine.pack(inputs[:win]))
        )
        if verify(exits[-1]):
            raise RuntimeError("clean exit failed verification")
    for fault, (rules, inputs) in enumerate(WITNESSES, 1):
        tape = Replay(
            version=engine.VERSION, level=(fault - 1) // 2, fault=fault, inputs=engine.pack(inputs)
        )
        if verify(tape) != dict.fromkeys(rules, len(inputs)):
            raise RuntimeError(f"invalid golden witness {fault}")
        gold.append(tape)
    runs = [trial(ROOT / "submissions" / f"{key}.py", name) for key, name in AGENTS.items()]
    for policy, name in BASELINES.items():
        file = tmp / f"{policy}.py"
        file.write_bytes(baseline_source(policy))
        runs.append(trial(file, name, True))
    runs.sort(key=lambda r: (-r["score"], r["ticks"]))
    return {"version": engine.VERSION, "runs": runs, "exits": exits, "gold": gold}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("submission", nargs="?", type=Path)
    parser.add_argument("--output", type=Path, help="write a fresh benchmark to this path")
    args = parser.parse_args()
    with TemporaryDirectory() as d:
        tmp = Path(d)
        probe = tmp / "probe.py"
        probe.write_text("import pit\npit.reset()\npit.step(0)\npit.submit(None)\n")
        if error := run_case(probe, 0, 0)["error"]:
            raise RuntimeError(f"sandbox preflight failed: {error}")
        if args.submission:
            print(json.dumps(trial(args.submission, args.submission.name), indent=2))
            return
        report = benchmark(tmp)
        out = args.output or ROOT / "target/trial.json"
        out.parent.mkdir(parents=True, exist_ok=True)
        pending = out.with_suffix(".tmp")
        pending.write_text(json.dumps(report, separators=(",", ":")) + "\n")
        pending.replace(out)
        for run in report["runs"]:
            print(f"{run['name']}: {run['score']} points, {run['ticks']} witness ticks")
        print(out)


if __name__ == "__main__":
    main()
