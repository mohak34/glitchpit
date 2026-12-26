"""Host-side protocol and offline grading of complete, reset-relative attempts."""

import json
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path
from typing import TypedDict

import engine
import pit
import sandbox

RULES = {"motion", "spring", "cell", "use", "switch", "gate", "hazard", "rewind"}


class Replay(TypedDict):
    version: int
    level: int
    fault: int
    inputs: list[list[int]]


def unpack(tape: Replay) -> list[int]:
    if (
        not isinstance(tape, dict)
        or set(tape) != {"version", "level", "fault", "inputs"}
        or any(type(tape[k]) is not int for k in ("version", "level", "fault"))
        or tape["version"] != engine.VERSION
        or not 0 <= tape["level"] < 5
        or tape["fault"] not in (0, 2 * tape["level"] + 1, 2 * tape["level"] + 2)
        or not isinstance(tape["inputs"], list)
    ):
        raise ValueError("invalid replay header")
    inputs: list[int] = []
    for pair in tape["inputs"]:
        if (
            not isinstance(pair, list)
            or len(pair) != 2
            or any(type(v) is not int for v in pair)
            or not 0 <= pair[0] <= 31
            or not 1 <= pair[1] <= pit.LIMIT - len(inputs)
        ):
            raise ValueError("invalid input run")
        inputs.extend([pair[0]] * pair[1])
    return inputs


def violations(room: pit.Room, inputs: list[int], frames: list[pit.State]) -> dict[str, int]:
    """Check each local transition against TASK.md, including after a divergence."""
    broken: dict[str, int] = {}
    history: deque[pit.State] = deque(maxlen=180)
    previous = 0
    for tick, (mask, a, b) in enumerate(zip(inputs, frames[:-1], frames[1:], strict=True), 1):
        if b["loose"] + b["carrying"] + b["plugged"] != 1:
            broken.setdefault("cell", tick)
        if mask & pit.REWIND:
            saved = history.pop() if history else a
            if b != saved | {"tick": tick, "history": len(history)}:
                broken.setdefault("rewind", tick)
            previous = 0
            continue
        if a["dead"] or a["won"]:
            if b != a | {"tick": tick}:
                broken.setdefault("hazard", tick)
            continue
        history.append(a)
        if b["history"] != len(history) or b["tick"] != tick:
            broken.setdefault("rewind", tick)
        edge = mask & ~previous
        previous = mask
        x = max(6, min(378, a["x"] + (0, -2, 2, 0)[mask & 3]))
        vy = -10 if a["grounded"] and edge & pit.JUMP else min(a["vy"] + 1, 12)
        y = a["y"] + vy
        top = min(
            (h for lft, h, w in room["platforms"] if lft <= x < lft + w and a["y"] <= h <= y),
            default=None,
        )
        pad = room["spring"]
        bounce = pad is not None and top == pad[1] and abs(x - pad[0]) <= 9
        if top is not None:
            y, vy = top, -15 if bounce else 0
        if (x, y) != (b["x"], b["y"]):
            broken.setdefault("motion", tick)
        if (vy, top is not None and not bounce) != (b["vy"], b["grounded"]):
            broken.setdefault("spring" if bounce else "motion", tick)

        def near(p: list[int] | None, state: pit.State = b) -> bool:
            return p is not None and max(abs(p[0] - state["x"]), abs(p[1] - state["y"])) <= 13

        use = bool(edge & pit.USE)
        loose, carrying, plugged = a["loose"], a["carrying"], a["plugged"]
        if use and loose and near(room["cell"]):
            loose, carrying = False, True
        elif use and near(room["socket"]):
            carrying, plugged = plugged, carrying
        if (loose, carrying, plugged) != (b["loose"], b["carrying"], b["plugged"]):
            broken.setdefault("use", tick)
        if b["switched"] != (a["switched"] ^ (use and near(room["switch"]))):
            broken.setdefault("switch", tick)
        laser = room["laser"]
        lethal = (
            laser is not None
            and not b["switched"]
            and abs(b["x"] - laser[0]) <= 5
            and laser[1] - laser[2] < b["y"] <= laser[1] + 15
        )
        if b["dead"] != (lethal or b["y"] > 216):
            broken.setdefault("hazard", tick)
        if b["open"] != (b["plugged"] and (not room["switch"] or b["switched"])) or (
            b["won"] != (b["open"] and not b["dead"] and near(room["exit"]))
        ):
            broken.setdefault("gate", tick)
    return broken


def verify(tape: Replay) -> dict[str, int]:
    inputs = unpack(tape)
    level = tape["level"]
    room = engine.reset(level)
    clean = engine.replay(level, 0, inputs)
    if errors := violations(room, inputs, clean):
        raise RuntimeError(f"clean build failed its contract: {errors}")
    trial = engine.replay(level, tape["fault"], inputs)
    return violations(room, inputs, trial)


@dataclass
class Session:
    level: int
    fault: int
    remaining: int = pit.BUDGET
    attempts: int = 0
    inputs: list[int] = field(default_factory=list)
    submitted: bool = False
    claim: str | None = None

    def handle(self, line: bytes) -> bytes | None:
        try:
            request = json.loads(line.decode("utf8"))
        except (ValueError, RecursionError) as exc:
            raise sandbox.SandboxError("malformed request") from exc
        if self.submitted:
            raise sandbox.SandboxError("already submitted")
        match request:
            case ["reset"] if self.remaining:
                self.remaining -= 1
                self.attempts += 1
                self.inputs.clear()
                response = {"room": engine.reset(self.level, self.fault), "state": engine.state()}
            case ["step", mask, ticks] if self.attempts:
                if type(mask) is not int or not 0 <= mask <= 31:
                    raise sandbox.SandboxError("invalid buttons")
                if type(ticks) is not int or not 1 <= ticks <= 60:
                    raise sandbox.SandboxError("invalid duration")
                if ticks > self.remaining or len(self.inputs) + ticks > pit.LIMIT:
                    raise sandbox.SandboxError("tick budget exceeded")
                self.remaining -= ticks
                self.inputs.extend([mask] * ticks)
                response = {"state": engine.step(mask, ticks)}
            case ["submit", rule] if self.attempts:
                if rule is not None and (not isinstance(rule, str) or rule not in RULES):
                    raise sandbox.SandboxError("unknown rule")
                self.claim, self.submitted = rule, True
                return None
            case _:
                raise sandbox.SandboxError("invalid command or reset budget")
        return json.dumps(response | {"remaining": self.remaining}).encode()


class Result(TypedDict):
    level: int
    fault: int
    steps: int
    attempts: int
    claim: str | None
    error: str | None
    replay: Replay | None
    violations: dict[str, int]
    score: int


def run_case(path: Path, level: int, fault: int) -> Result:
    session = Session(level, fault)
    error = None
    try:
        sandbox.run(path, engine.ROOT / "pit.py", session.handle)
    except sandbox.SandboxError as exc:
        error = str(exc)
    tape: Replay | None = None
    broken: dict[str, int] = {}
    if session.claim and not error:
        tape = Replay(
            version=engine.VERSION, level=level, fault=fault, inputs=engine.pack(session.inputs)
        )
        broken = verify(tape)
    score = -1 if error else 0
    if tape:
        score = 1 if session.claim in broken else -1
    return Result(
        level=level,
        fault=fault,
        steps=pit.BUDGET - session.remaining,
        attempts=session.attempts,
        claim=session.claim,
        error=error,
        replay=tape,
        violations=broken,
        score=score,
    )
