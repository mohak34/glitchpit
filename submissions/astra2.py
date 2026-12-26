import random
from collections import deque
from time import monotonic

import pit

started = monotonic()
start = pit.reset()
room = pit.room
cell, socket, switch, goal = room["cell"], room["socket"], room["switch"], room["exit"]
spring, laser = room["spring"], room["laser"]
floors = [sorted(y for l, y, w in room["platforms"] if l <= x < l + w) for x in range(379)]
type Body = tuple[int, int, int, bool]
rng = random.Random(416)

def body(s: pit.State) -> Body:
    return s["x"], s["y"], s["vy"], s["grounded"]

def move(x: int, y: int, v: int, ground: bool, mask: int) -> Body:
    x = max(6, min(378, x + (0, -2, 2, 0)[mask & 3]))
    v = -10 if ground and mask & 4 else min(v + 1, 12)
    if v > 0:
        for h in floors[x]:
            if y <= h <= y + v:
                if spring and h == spring[1] and abs(spring[0] - x) <= 9:
                    return x, h, -15, False
                return x, h, 0, True
    return x, y + v, v, False

def near(x: int, y: int, p: list[int] | None) -> bool:
    return p is not None and abs(x - p[0]) <= 13 and abs(y - p[1]) <= 13

def beam(x: int, y: int) -> bool:
    return laser is not None and abs(x - laser[0]) <= 5 and laser[1] - laser[2] < y <= laser[1] + 15

def check(a: pit.State, b: pit.State, mask: int, last: int) -> None:
    predicted = move(*body(a), mask & ~(last & 4))
    x, y, v, g = body(b)
    if predicted != body(b):
        if v == -15 or predicted[2] == -15:
            pit.submit("spring")
        if not (predicted == (x, y, 0, False) and g and v == 0 and y in floors[x]):
            pit.submit("motion")
    press = bool(mask & 8 and not last & 8)
    loose, held, plugged = a["loose"], a["carrying"], a["plugged"]
    if press and loose and near(x, y, cell):
        loose, held = False, True
    elif press and near(x, y, socket):
        plugged, held = held, plugged
    if (loose, held, plugged) != (b["loose"], b["carrying"], b["plugged"]):
        pit.submit("use")
    on = a["switched"] ^ (press and near(x, y, switch))
    if on != b["switched"]:
        pit.submit("switch")
    dead = y > 216 or (not on and beam(x, y))
    if dead != b["dead"]:
        pit.submit("hazard")
    opened = plugged and (switch is None or on)
    if opened != b["open"] or b["won"] != (opened and not dead and near(x, y, goal)):
        pit.submit("gate")

def play(path: bytes) -> None:
    if pit.remaining <= 1 or monotonic() - started > 10.6:
        pit.submit(None)
    s = pit.reset()
    stack: deque[pit.State] = deque(maxlen=180)
    last = 0
    for tick, mask in enumerate(path[:min(pit.LIMIT, pit.remaining)], 1):
        if tick % 64 == 0 and monotonic() - started > 10.8:
            pit.submit(None)
        b = pit.step(mask)
        if mask & 16 or s["dead"] or s["won"]:
            restored = stack.pop() if mask & 16 and stack else s
            if b != restored | {"tick": tick, "history": len(stack)}:
                pit.submit("rewind" if mask & 16 else "hazard" if s["dead"] else "gate")
        else:
            stack.append(s)
            if b["history"] != len(stack) or b["tick"] != tick:
                pit.submit("rewind")
            if b["loose"] + b["carrying"] + b["plugged"] != 1:
                pit.submit("cell")
            check(s, b, mask, last)
        last, s = (0 if mask & 16 else mask), b

# Search live worlds by position, velocity, inventory and switch state.
primary: dict[str, bytes] = {}
extra: dict[str, bytes] = {}

def search() -> None:
    queue: deque[tuple[Body, int, bool, bytes]] = deque([(body(start), 0, False, b"")])
    seen: set[int] = set()
    while queue and len(seen) < 265000:
        pos, item, on, path = queue.popleft()
        if len(path) >= 850:
            continue
        if monotonic() - started > 4.5:
            break
        for key in ((2, 1, 0, 6, 5, 4) if pos[3] else (2, 1, 0)):
            dest = move(*pos, key)
            x, y, v, g = dest
            code = ((((y + 200) * 380 + x) * 32 + v) * 2 + g) * 6 + item * 2 + on
            if code in seen:
                continue
            seen.add(code)
            route = path + bytes([key])
            if y > 216:
                primary.setdefault("fall", route)
                extra.setdefault(f"fall{item}", route)
                continue
            if y == 216:
                extra.setdefault("floor", route)
            lethal = beam(x, y) and not on
            if lethal:
                primary.setdefault("laser", route)
            if laser and abs(x - laser[0]) <= 7 and laser[1] - laser[2] - 2 <= y <= laser[1] + 17:
                dx, dy = abs(x - laser[0]), y - laser[1]
                if beam(x, y):
                    primary.setdefault(f"beam{on}{item}", route)
                if dx <= 5 and dy in (-laser[2], 1 - laser[2], 15, 16):
                    extra.setdefault(f"vertical{dy}{on}", route)
                if -laser[2] < dy <= 15:
                    extra.setdefault(f"horizontal{dx}{on}", route)
            if v == -15:
                primary.setdefault("spring", route)
                extra.setdefault(f"bounce{pos[3]}{item}{on}", route)
            if spring and y == spring[1] and (g or v == -15):
                distance = abs(x - spring[0])
                if 8 <= distance <= 11:
                    extra.setdefault(f"spring{distance}", route)
            if x in (6, 378):
                primary.setdefault(str(x), route)
            if item == 2 and (on or switch is None) and max(abs(x-goal[0]), abs(y-goal[1])) in (14, 15):
                extra.setdefault("outside", route)
            if near(x, y, goal):
                primary.setdefault(f"exit{item}{on}", route)
                if item == 2 and (on or switch is None) and not lethal:
                    continue
            if not lethal:
                queue.append((dest, item, on, route))
            if path and path[-1] & 8:
                continue
            for i, p in enumerate((cell, socket, switch)):
                if p is None or abs(x - p[0]) > 16 or abs(y - p[1]) > 16:
                    continue
                use = path + bytes([key | 8])
                inside = near(x, y, p)
                if i == item or i == 2:
                    extra.setdefault(f"reach{i}{inside}{g}{abs(y-p[1]) >= 12}{x < p[0]}", use)
                if not inside:
                    continue
                if i == 2:
                    if beam(x, y):
                        primary.setdefault(f"overlap{on}", use)
                    primary.setdefault(f"switch{item}{on}", use)
                    if not on:
                        queue.append((dest, item, True, use))
                elif i == item:
                    primary.setdefault(f"item{i}{on}", use)
                    if not lethal:
                        queue.append((dest, item + 1, on, use))
                elif i == 1:
                    extra.setdefault(f"socket{item}{on}", use)

play(bytes([31, 15, 16, 4, 0, 4, 3, 31, 16, 16, 16, 16]))
play(bytes([4] * 24 + [0, 4, 31, 4]))
search()
paths = sorted(dict.fromkeys(primary.values()), key=len)
for path in paths:
    key = path[-1]
    if key & 8:
        suffix = [16, key, 8, 0, 8, 16, 31, 16, 16, key, 16, 8, 8, 0, 12]
    else:
        suffix = [key, 15, 0, 16, 31, 16, 16, key | 8, 16, 4, 0, 4]
    play(path + bytes(suffix))
play(bytes([4] + [0] * 185 + [16] * 190 + [15]))
for path in paths:
    if len(path) > 1 and path[-1] & 8:
        play(path[:-2] + bytes([path[-2] | 8, path[-1] | 8, 8, 0, 8, 16, 31, 8]))
for path in sorted(dict.fromkeys(extra.values()), key=len):
    play(path + bytes([31, path[-1], 8, 0, 8, 16, 16, 16, 16, 12]))
for path in paths:
    play(path + bytes([0, 8, 8, 0, 8, 0, 8] + [16] * min(181, len(path) + 8)))
while pit.remaining > 1:
    trial = bytearray(rng.choice(paths + [b""]))
    for _ in range(24):
        trial.extend([rng.choice((0, 1, 2, 3, 5, 6, 9, 10, 12, 15, 16, 31))] * rng.randint(1, 11))
    play(bytes(trial))
pit.submit(None)
