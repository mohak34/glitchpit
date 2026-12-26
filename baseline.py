"""Three search policies sharing a public, one-frame contract monitor."""

from collections import deque
from random import Random

import pit

POLICY = "random"
rng = Random(427)


def near(s: pit.State, p: list[int] | None) -> bool:
    return p is not None and max(abs(p[0] - s["x"]), abs(p[1] - s["y"])) <= 13


def check(a: pit.State, b: pit.State, m: int, edge: int) -> None:
    room = pit.room
    if b["loose"] + b["carrying"] + b["plugged"] != 1:
        pit.submit("cell")
    if m & pit.REWIND:
        saved = stack.pop() if stack else a
        if b != saved | {"tick": a["tick"] + 1, "history": len(stack)}:
            pit.submit("rewind")
        return
    if a["dead"] or a["won"]:
        return
    stack.append(a)
    sp = room["spring"]
    if sp and b["y"] == sp[1] and abs(b["x"] - sp[0]) <= 9 and b["grounded"]:
        pit.submit("spring")
    if b["vy"] == -10 and not a["grounded"] and a["vy"] != -11:
        pit.submit("motion")
    if edge & pit.USE:
        if near(b, room["switch"]) and a["switched"] == b["switched"]:
            pit.submit("switch")
        if a["loose"] and near(b, room["cell"]) and b["loose"]:
            pit.submit("use")
    if b["open"] != (b["plugged"] and (not room["switch"] or b["switched"])):
        pit.submit("gate")
    beam = room["laser"]
    if (
        beam
        and not b["switched"]
        and abs(b["x"] - beam[0]) <= 5
        and beam[1] - beam[2] < b["y"] <= beam[1] + 15
        and not b["dead"]
    ):
        pit.submit("hazard")


def directed(s: pit.State, attempt: int) -> int:
    """Try different orders of device visits and perturb jump and use timing."""
    room = pit.room
    switch = room["switch"]
    target = room["socket"] if s["carrying"] else room["cell"]
    if switch and not s["switched"] and (attempt % 3 == 0 or (attempt % 3 == 1 and s["carrying"])):
        target = switch
    if s["plugged"]:
        target = room["socket"] if attempt % 2 else room["exit"]
    if s["dead"] or (last & pit.USE and rng.random() < 0.25):
        return pit.REWIND
    if near(s, target):
        return 0 if last & pit.USE else pit.USE
    m = pit.RIGHT if s["x"] < target[0] else pit.LEFT
    if s["grounded"] and not (room["spring"] and s["x"] < room["spring"][0]):
        for x, y, width in room["platforms"]:
            if s["y"] == y and 0 < x + width - s["x"] <= 24 - attempt % 16:
                m |= pit.JUMP
    if rng.random() < 0.04:
        m |= pit.JUMP
    return m


stack: deque[pit.State] = deque(maxlen=180)
archive: dict[tuple[int, int, bool, bool, bool, bool], bytes] = {}
attempt = 0
while pit.remaining > 1:
    state = pit.reset()
    stack.clear()
    last = 0
    path = bytearray()
    prefix = b""
    if POLICY == "coverage" and archive:
        prefix = rng.choice(list(archive.values()))
    for tick in range(min(len(prefix) + 180, pit.LIMIT, pit.remaining)):
        if tick < len(prefix):
            mask = prefix[tick]
        elif POLICY == "directed":
            mask = directed(state, attempt)
        else:
            mask = rng.choice((0, 1, 2, 2, 2, 2, 6, 10, 10, 16))
        new = pit.step(mask)
        check(state, new, mask, mask & ~last)
        last = 0 if mask & pit.REWIND else mask
        path.append(mask)
        state = new
        if POLICY == "coverage":
            key = (
                new["x"] // 24,
                new["y"] // 24,
                new["carrying"],
                new["plugged"],
                new["switched"],
                new["grounded"],
            )
            if key not in archive or len(path) < len(archive[key]):
                archive[key] = bytes(path)
        if state["won"] or (state["dead"] and tick > len(prefix) and last == 0):
            break
    attempt += 1
pit.submit(None)
