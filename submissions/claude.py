"""Model-based playtester: run a reference model in lockstep and report the first divergence."""
import random
import time
from collections import Counter, deque
import pit

Motion = tuple[int, int, int, bool]  # x, y, vy, grounded
World = tuple[Motion, int, bool, bool, bool]  # motion, cell (0 loose, 1 carried, 2 plugged), switched, dead, won
Chunk = tuple[Motion, int, dict[str, int]]  # end, tick of a fall, tags with the tick they first occur
SPAN, NEVER, START = 4, 99, time.monotonic()
rng = random.Random(20261)
class Found(Exception): ...  # a rule was broken in the current attempt
class Over(Exception): ...  # the attempt, tick or time limit is reached
class Tester:
    def __init__(self) -> None:
        self.flags = [True, True]  # spec leaves open: landing at vy=0 on a platform; walking onto a spring launches
        self.walk_known = False
        self.chunks: dict[tuple[Motion, int], Chunk] = {}
        self.spots: dict[tuple[int, int], list[str]] = {}
        self.seen: Counter[tuple[str, int, bool, bool]] = Counter()
    def begin(self) -> None:
        self.hist: deque[World] = deque(maxlen=180)
        self.seq: list[int] = []
        self.prev, self.rewound, self.walk_adopted = 0, False, False
        self.initial = (list(self.flags), self.walk_known)
        s = pit.reset()
        self.plats = sorted((t, a, a + w) for a, t, w in pit.room["platforms"])
        self.w = self.observed(s)
    def observed(self, s: pit.State) -> World:
        if s["loose"] + s["carrying"] + s["plugged"] != 1:
            raise Found("cell")
        cell = 0 if s["loose"] else 1 if s["carrying"] else 2
        return (s["x"], s["y"], s["vy"], s["grounded"]), cell, s["switched"], s["dead"], s["won"]
    def is_open(self, w: World) -> bool:
        return w[1] == 2 and (pit.room["switch"] is None or w[2])
    def move(self, m: Motion, mask: int) -> Motion:
        x, y, sp = min(378, max(6, m[0] + (mask & 2) - 2 * (mask & 1))), m[1], pit.room["spring"]
        vy = -10 if mask & pit.JUMP and m[3] else min(12, m[2] + 1)
        for top, left, right in self.plats if vy >= 1 - self.flags[0] else ():
            if y <= top <= y + vy and left <= x < right:
                launch = sp and sp[1] == top and abs(x - sp[0]) <= 9 and (self.flags[1] or not m[3])
                return (x, top, -15, False) if launch else (x, top, 0, True)
        return x, y + vy, vy, False
    def predict(self, w: World, mask: int, prev: int) -> World:
        if w[3] or w[4]:
            return w
        m, (cell, sw), new = self.move(w[0], mask & ~(prev & 12)), w[1:3], mask & ~prev
        here = self.spot(m[0], m[1])
        if new & pit.USE and "in:switch" in here:
            sw = not sw
        elif new & pit.USE and ("in:socket" if cell else "in:cell") in here:
            cell = 3 - cell if cell else 1
        dead = m[1] > 216 or (not sw and "in:laser" in here)
        return m, cell, sw, dead, not dead and self.is_open((m, cell, sw, dead, False)) and "in:exit" in here
    def act(self, mask: int) -> None:
        if len(self.seq) >= 895 or pit.remaining < 2 or time.monotonic() > START + 8:
            raise Over
        old, prev, rewinding = self.w, self.prev, mask >= pit.REWIND
        after_rewind, frozen = bool(self.seq) and self.seq[-1] >= pit.REWIND, old[3] or old[4]
        exp = (self.hist.pop() if self.hist else old) if rewinding else self.predict(old, mask, prev)
        self.hist.extend([] if frozen or rewinding else [old])
        self.prev = 0 if rewinding else mask
        self.seq.append(mask)
        s = pit.step(mask)
        got = self.observed(s)
        if exp != got and (rewinding or frozen):
            raise Found("rewind" if rewinding else "hazard")
        self.walk_known |= not rewinding and old[0][3] and exp[0] == got[0] and got[0][2] == -15
        for i in (0, 1) if exp[0] != got[0] else ():  # adopt the other reading of an open question if it fits
            self.flags[i] = not self.flags[i]
            alt = self.predict(old, mask, prev)
            if alt[0] == got[0] and not (i and self.walk_known):
                if i and self.walk_adopted:
                    raise Found("spring")
                self.walk_adopted, exp = self.walk_adopted or i == 1, alt
                self.chunks.clear()
                break
            self.flags[i] = not self.flags[i]
        if exp != got:  # a press swallowed right after a rewind means the rewind kept the buttons held
            raise Found("rewind" if after_rewind and got == self.predict(old, mask, mask) else self.blame(exp, got))
        if s["open"] != self.is_open(got) or s["history"] != len(self.hist):
            raise Found("gate" if s["open"] != self.is_open(got) else "rewind")
        self.w = got
    @staticmethod
    def blame(exp: World, got: World) -> str:
        (ex, ey, ev, _), (gx, gy, gv, _) = exp[0], got[0]
        if exp[0] != got[0]:
            return "spring" if ex == gx and (ev == -15 and ey == gy or gv == -15 and ev != -10) else "motion"
        return next(r for r, a, b in zip(("use", "switch", "hazard", "gate"), exp[1:], got[1:]) if a != b)
    def spot(self, x: int, y: int) -> list[str]:  # inside, at the rim of, or just outside each device
        if (x, y) in self.spots:
            return self.spots[x, y]
        out, r = ["wall"] if x in (6, 378) else [], pit.room
        for name, p in (("cell", r["cell"]), ("socket", r["socket"]), ("exit", r["exit"]), ("switch", r["switch"])):
            dx, dy = (abs(x - p[0]), abs(y - p[1])) if p else (NEVER, NEVER)
            if dx <= 13 and dy <= 13:
                out += ["in:" + name] + ["ix:" + name] * (dx >= 12) + ["iy:" + name] * (dy >= 11)
            elif dx <= 17 and dy <= 20 and (dx <= 13 or dy <= 13):
                out.append(("ox:" if dx > 13 else "oy:") + name)
        if z := r["laser"]:
            dx, up, size = abs(x - z[0]), y - z[1] + z[2], z[2] + 15
            if dx <= 5 and 0 < up <= size:
                out += ["in:laser"] + ["iy:laser"] * (up <= 4 or up > size - 6)
            elif (dx <= 8 and 0 < up <= size) or (dx <= 5 and -8 <= up <= size + 9):
                out.append("ox:laser" if dx > 5 else "oy:laser")
        return self.spots.setdefault((x, y), out)
    def chunk(self, m: Motion, mask: int) -> Chunk:  # hold mask for SPAN ticks, jump only on the first
        if found := self.chunks.get((m, mask)):
            return found
        tags: dict[str, int] = {}
        start, sp = m, pit.room["spring"]
        for i in range(SPAN):
            oy, m = m[1], self.move(m, mask & 3 if i else mask)
            x, y, vy, g = m
            names = self.spot(x, y) + ["term"] * (vy == 12) + ["fall"] * (y > 216)
            if sp and (vy == -15 or (g and y == sp[1])) and (near := abs(x - sp[0])) <= 13:
                names += ["spring:out"] if g else ["spring"] + ["spring:rim"] * (near >= 8)
            for n, (top, left, right) in enumerate(self.plats):
                if g and y == top and left <= x < right:
                    names += [f"on{n}"] + [f"left{n}"] * (x < left + 2) + [f"right{n}"] * (x >= right - 2)
                elif oy <= top < y and (left - 2 <= x < left or right <= x < right + 2):
                    names.append(f"miss{n}")
            tags = {name: i for name in names} | tags
        return self.chunks.setdefault((start, mask), (m, tags.get("fall", NEVER), tags))
    def weight(self, tag: str, tame: bool) -> float:
        (kind, _, dev), cell, sw = tag.partition(":"), self.w[1], self.w[2]
        fresh = 1 / (1 + self.seen[tag, cell, sw, self.rewound])
        if tame and (tag == "fall" or (dev == "laser" and kind[0] == "i" and not sw)):
            return 0.0
        useful = {"cell": cell == 0, "socket": cell > 0, "switch": True, "exit": self.is_open(self.w)}
        if kind in ("in", "ix", "iy") and useful.get(dev):
            return 10 * fresh if kind == "in" else 4 * fresh**2
        return (3.0 if dev == "laser" or tag == "spring" else 2.0 if dev else 0.8) * fresh**2
    def pick(self, tame: bool) -> tuple[str, list[int]]:  # flood the motion graph, choose by novelty per tick
        behind = (time.monotonic() - START) / 8 > 1.1 - pit.remaining / pit.BUDGET
        nodes: list[tuple[Motion, int, int, int]] = [(self.w[0], -1, 0, 0)]  # motion, parent, action, ticks
        cap, visited, dirs = 1000 if behind else rng.choice((2000, 7000)), {self.w[0]}, rng.sample((0, 1, 2), 3)
        hits: dict[str, tuple[int, int, int]] = {}
        stops = ["in:laser"] * (not self.w[2]) + ["in:exit"] * self.is_open(self.w)
        for n, (m, _, _, ticks) in enumerate(nodes):
            for a in dirs + [d | pit.JUMP for d in dirs] * m[3]:
                end, fall, tags = self.chunk(m, a)
                stop = min([fall] + [tags.get(name, NEVER) for name in stops])
                for name, i in tags.items():
                    if i <= stop and name not in hits:
                        hits[name] = (n, a, i)
                if stop == NEVER and end not in visited and len(nodes) < cap:
                    visited.add(end)
                    nodes.append((end, n, a, ticks + SPAN))
        tag = max(hits, key=lambda t: self.weight(t, tame) * rng.uniform(0.7, 1.3) / (30 + nodes[hits[t][0]][3]))
        n, a, i = hits[tag]
        plan = [a] + [a & 3] * i
        while n:
            n, a = nodes[n][1:3]
            plan = [a] + [a & 3] * (SPAN - 1) + plan
        plan[-1] |= pit.USE * (tag[2:3] == ":" and "laser" not in tag)
        return tag, plan
    def run(self, plan: list[int], noise: float) -> None:  # noise adds presses that must change nothing
        for mask, after in zip(plan, plan[1:] + [0]):
            for extra in (pit.JUMP, pit.USE, 3):
                if rng.random() < noise and not extra & after & 12 and (extra != 3 or not mask & 3):
                    mask |= extra * (self.predict(self.w, mask | extra, self.prev) == self.predict(self.w, mask, self.prev))
            self.act(mask)
    def rewind(self, count: int) -> None:  # and often repeat the same inputs
        recent = [m for m in self.seq[-count:] if m < pit.REWIND]
        self.run([pit.REWIND | rng.choice((0, 0, rng.randrange(16))) for _ in range(count)], 0.0)
        self.rewound = True
        self.run(recent if count < 100 and rng.random() < 0.6 else [], 0.0)
    def explore(self, k: int) -> None:
        self.begin()
        while True:
            whole = k % 4 == 2 and not self.rewound  # empty a full history once
            if self.w[3] or self.w[4]:
                self.run([rng.randrange(16) for _ in range(rng.randint(1, 4))], 0.0)
                if k == 0 or rng.random() < 0.15:
                    raise Over
                self.rewind(183 if whole else rng.choice((1, 2, 5, 15, 40)))
                continue
            if self.prev & 12 or (whole and len(self.hist) == 180):
                self.run([0], 0.0) if self.prev & 12 else self.rewind(183)
                continue
            tag, plan = self.pick(k == 0 or whole)
            self.seen[tag, self.w[1], self.w[2], self.rewound] += 1
            noise, roll = rng.choice((0.0, 0.5, 1.0)) if k else 0.0, rng.random()
            self.run(plan + [plan[-1] & 3] * 3 * (tag == "wall"), noise)
            if roll < 0.3:
                self.run([self.prev] * 3 if roll < 0.15 else [0, pit.USE], 0.0)
            elif roll < 0.6 and k and not whole:
                self.rewind(rng.choice((1, 1, 2, 3, 8, 20, 60)))
def main() -> None:
    t, k = Tester(), 0
    while pit.remaining > 60 and time.monotonic() < START + 8:
        try:
            t.explore(k)
        except Found as fault:
            pit.submit(str(fault))
        except Over:
            k += 1
    pit.submit(None)
main()
