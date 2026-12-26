from collections import deque
from heapq import heappop, heappush
from random import Random
from time import monotonic
import pit

deadline = monotonic() + 10.5
s = pit.reset()
room = pit.room
rng = Random(2176)
spring, laser, switch = room["spring"], room["laser"], room["switch"]
targets = {"c": room["cell"], "o": room["socket"], "e": room["exit"],
           "s": switch, "l": laser, "b": spring}
floors = sorted(room["platforms"], key=lambda p: p[1])
history: deque[pit.State] = deque(maxlen=180)
previous = 0
type Body = tuple[int, int, int, bool]


def body(state: pit.State) -> Body:
    return state["x"], state["y"], state["vy"], state["grounded"]


def move(p: Body, mask: int) -> Body:
    x, y, v, ground = p
    x = min(378, max(6, x + (0, -2, 2, 0)[mask & 3]))
    v = -10 if ground and mask & 4 else min(12, v + 1)
    if v >= 0:
        for left, h, width in floors:
            if y <= h <= y + v and left <= x < left + width:
                if spring and h == spring[1] and abs(x - spring[0]) <= 9:
                    return x, h, -15, False
                return x, h, 0, True
    return x, y + v, v, False


def hit(x: int, y: int, on: bool) -> bool:
    return y > 216 or (laser is not None and not on and abs(x - laser[0]) <= 5
                       and laser[1] - laser[2] < y <= laser[1] + 15)


def frozen() -> bool:
    return s["won"] or s["dead"]


class EndAttempt(Exception):
    pass


def step(m: int) -> None:
    global previous, s
    if not pit.remaining or monotonic() >= deadline:
        pit.submit(None)
    if s["tick"] >= 900:
        raise EndAttempt
    a, idle = s, frozen()
    edge = m & ~previous
    previous = 0 if m & 16 else m
    s = pit.step(m)
    if m & 16 or idle:
        expected = history.pop() if m & 16 and history else a
        if s != {**expected, "tick": a["tick"] + 1, "history": len(history)}:
            pit.submit("rewind" if m & 16 or s["history"] != len(history) else "hazard")
        return
    history.append(a)
    x, y, v, ground = move(body(a), (m & 3) | (edge & 4))
    if body(s) != (x, y, v, ground):
        pit.submit("spring" if -15 in (v, s["vy"]) else "motion")
    if s["loose"] + s["carrying"] + s["plugged"] != 1:
        pit.submit("cell")

    def near(d: list[int] | None) -> bool:
        return d is not None and abs(x - d[0]) <= 13 and abs(y - d[1]) <= 13

    loose, plug, on = a["loose"], a["plugged"], a["switched"]
    if edge & 8:
        if loose and near(room["cell"]):
            loose = False
        elif not loose and near(room["socket"]):
            plug = not plug
        if near(switch):
            on = not on
    if loose != s["loose"] or plug != s["plugged"]:
        pit.submit("use")
    if on != s["switched"]:
        pit.submit("switch")
    if hit(x, y, on) != s["dead"]:
        pit.submit("hazard")
    opened = plug and (switch is None or on)
    if s["open"] != opened or s["won"] != (opened and not s["dead"] and near(room["exit"])):
        pit.submit("gate")
    if s["history"] != len(history):
        pit.submit("rewind")


def route(k: str, goal: list[int], style: int) -> bytes:
    start = body(s)
    queue = [(0, 0, start, b"")]
    costs = {start: 0}
    best = (10000, b"")
    for _ in range(7000):
        if not queue or monotonic() >= deadline:
            break
        _, n, p, path = heappop(queue)
        if costs[p] < n or n >= 300:
            continue
        for m in ((1, 2, 0, 5, 6, 4) if p[3] and (n or not previous & 4) else (1, 2, 0)):
            q = move(p, m)
            x, y, v, ground = q
            dx, dy = abs(x - goal[0]), abs(y - goal[1])
            dist = max(0, dx - 13) + max(0, dy - 13)
            if k == "b":
                dist = 0 if v == -15 else max(0, dx - 9) + dy + 1
            elif k == "l":
                dist = max(0, dx - 5) + max(0, goal[1] - goal[2] + 1 - y, y - goal[1] - 15)
            elif style == 1:
                dist += max(0, dx - 3) + max(0, dy - 3)
            elif style == 2 and ground:
                dist += 7
            if dist == 0:
                return path + bytes([m])
            if costs.get(q, 999) <= n + 1 or hit(x, y, s["switched"]):
                continue
            costs[q] = n + 1
            trail = path + bytes([m])
            if dist < best[0]:
                best = dist, trail
            heappush(queue, (3 * n + 2 * dx + dy + dist, n + 1, q, trail))
    return best[1]


def trial(*buttons: int) -> None:
    live = 0
    for m in buttons:
        live += not frozen()
        step(m)
    for _ in range(live):
        step(16)


def visit(k: str, style: int, probe: bool) -> None:
    goal = targets[k]
    if goal is None or frozen():
        return
    path = route(k, goal, style)
    if not path:
        return
    for m in path[:-1]:
        step(m)
        if frozen():
            return
    action = path[-1] | (8 if k in "cos" else 0)
    if probe:
        if len(path) > 1:
            step(16)
            trial(path[-2] | 8, action)
            step(path[-2])
        step(action | 12)
        step(31)
        trial(action, 8, 0, 8)
    step(action)


def explore(i: int) -> None:
    plans = ("coe", "scoe", "cose", "", "l", "bcoe", "e", "csoe", "scle", "col",
             "scoose", "coosse", "csbloe", "cl", "soce", "cosse", "sbe")
    if i == 3:
        for m in [31, 15, 16, 4] + [4] * 24 + [0, 4] * 84 + [16] * 182:
            step(m)
        return
    plan = plans[i] if i < len(plans) else rng.choice(plans)
    for k in plan:
        visit(k, 0 if i < 8 else rng.randrange(3), i not in (0, 2, 4, 6))
        if frozen():
            break
    for _ in range(rng.randint(1, 7)):
        if frozen():
            for m in (0, 15, 2, 16):
                step(m)
        for _ in range(rng.randrange(1, 26)):
            step(rng.choice((16, 16, 31)))
        direction = rng.choice((1, 2, 2, 3))
        for _ in range(rng.randint(15, 65)):
            step(direction | rng.choice((0, 0, 4, 8, 12)))
            if frozen():
                break


for attempt in range(100):
    if attempt:
        if not pit.remaining or monotonic() >= deadline:
            break
        s, previous = pit.reset(), 0
        history.clear()
    try:
        explore(attempt)
    except EndAttempt:
        pass
pit.submit(None)
