from collections import deque
from collections.abc import Callable
import heapq, random, time, pit

type World = tuple[int, int, int, bool, bool, bool, bool, bool, bool, bool, bool]
type GoalFn = Callable[[int, int, int, bool], bool]
class _Stop(Exception): pass
def to_world(s: pit.State) -> World: return (s["x"], s["y"], s["vy"], s["grounded"], s["loose"], s["carrying"], s["plugged"], s["switched"], s["open"], s["dead"], s["won"])
def in_reach(x: int, y: int, pt: list[int]) -> bool: return abs(x - pt[0]) <= 13 and abs(y - pt[1]) <= 13
def laser_hit(x: int, y: int, lz: list[int] | None, sw: bool) -> bool: return lz is not None and not sw and abs(x - lz[0]) <= 5 and lz[1] - lz[2] < y <= lz[1] + 15

def move_step(room: pit.Room, x: int, y: int, vy: int, g: bool, mask: int, pm: int, zl: bool = False) -> tuple[int, int, int, bool, bool, int, bool, int]:
    nx = max(6, min(378, x + (2 if mask & pit.RIGHT else 0) - (2 if mask & pit.LEFT else 0)))
    nvy = -10 if (mask & pit.JUMP and not (pm & pit.JUMP) and g) else min(12, vy + 1)
    rvy, ny, ng = nvy, y + nvy, False
    if nvy > 0 or (zl and nvy == 0):
        hits = [tp for l, tp, w in room["platforms"] if l <= nx < l + w and y <= tp <= ny]
        if hits: ny, nvy, ng = min(hits), 0, True
    pvy, pg, fired, sp = nvy, ng, False, room["spring"]
    if sp is not None and ng and ny == sp[1] and abs(nx - sp[0]) <= 9: nvy, ng, fired = -15, False, True
    return nx, ny, nvy, ng, fired, pvy, pg, rvy

def sim_live(room: pit.Room, w: World, mask: int, pm: int, zl: bool = False) -> tuple[World, int, int, int, bool, bool, int]:
    x, y, vy, g, loose, carry, plug, sw, _op, _d, _wn = w
    nx, ny, nvy, ng, fired, pvy, pg, rvy = move_step(room, x, y, vy, g, mask, pm, zl)
    if mask & pit.USE and not (pm & pit.USE):
        if loose and in_reach(nx, ny, room["cell"]): loose, carry = False, True
        elif carry and in_reach(nx, ny, room["socket"]): carry, plug = False, True
        elif plug and in_reach(nx, ny, room["socket"]): plug, carry = False, True
        if room["switch"] is not None and in_reach(nx, ny, room["switch"]): sw = not sw
    op = plug and (room["switch"] is None or sw)
    dead = laser_hit(nx, ny, room["laser"], sw) or ny > 216
    won = (not dead) and op and in_reach(nx, ny, room["exit"])
    return (nx, ny, nvy, ng, loose, carry, plug, sw, op, dead, won), nx, ny, pvy, pg, fired, rvy

class Tester:
    def __init__(self) -> None:
        self.t0: float = time.monotonic(); self.room: pit.Room; self.s: pit.State; self.w: World
        self.ticks: int = 0; self.pm: int = 0; self.pre_rw: int = 0; self.raw_rw: int = 0; self.pop_pm: int = 0; self.was_rw: bool = False
        self.hist: deque[World] = deque(maxlen=180); self.mhist: deque[int] = deque(maxlen=180)
        self.reset()
    def reset(self) -> None:
        if pit.remaining < 4 or time.monotonic() - self.t0 > 9.5: pit.submit(None)
        s = pit.reset(); self.room, self.s, self.w, self.ticks = pit.room, s, to_world(s), 0
        self.hist.clear(); self.mhist.clear(); self.pm = self.pre_rw = self.raw_rw = self.pop_pm = 0; self.was_rw = False
        bad: str | None = ("cell" if int(s["loose"]) + int(s["carrying"]) + int(s["plugged"]) != 1 else "switch" if s["switched"] else "gate" if s["open"] != (s["plugged"] and (self.room["switch"] is None or s["switched"])) else "rewind" if s["history"] != 0 else "motion" if s["vy"] != 0 else None)
        if bad is not None:
            if pit.remaining >= 1: pit.step(0, 1)
            pit.submit(bad)
    def step(self, mask: int) -> pit.State:
        if pit.remaining < 1 or time.monotonic() - self.t0 > 10.5: pit.submit(None)
        if self.ticks >= pit.LIMIT: raise _Stop()
        et, s = self.s["tick"] + 1, pit.step(mask, 1); self.ticks += 1; aw = to_world(s)
        if mask & pit.REWIND:
            rw, ppm = (self.hist.pop(), self.mhist.pop()) if self.hist else (self.w, self.pm)
            if s["tick"] != et or s["history"] != len(self.hist) or aw != rw: pit.submit("rewind")
            self.pre_rw, self.raw_rw, self.pop_pm, self.was_rw, self.pm, self.s, self.w = self.pm, mask, ppm, True, 0, s, aw; return s
        if self.w[9] or self.w[10]:
            if s["history"] != len(self.hist): pit.submit("rewind")
            if aw != self.w or s["tick"] != et: pit.submit("hazard")
            self.was_rw, self.pm, self.s, self.w = False, mask, s, aw; return s
        self.hist.append(self.w); self.mhist.append(self.pm); eh = len(self.hist)
        ew, mx, my, pvy, pg, fired, rvy = sim_live(self.room, self.w, mask, self.pm)
        if not (s["tick"] == et and s["history"] == eh and aw == ew):
            ok = s["tick"] == et and s["history"] == eh and ((rvy == 0 and any(l <= mx < l + w and tp == self.w[1] for l, tp, w in self.room["platforms"]) and aw == sim_live(self.room, self.w, mask, self.pm, True)[0]) or (my == 216 and not ew[9] and aw[9] and aw == ew[:9] + (True, False)))
            if not ok:
                if self.was_rw and s["tick"] == et and s["history"] == eh and any(sim_live(self.room, self.w, mask, a)[0] == aw for a in (self.pre_rw, self.raw_rw, self.pop_pm)): pit.submit("rewind")
                if s["history"] != eh: pit.submit("rewind")
                if int(s["loose"]) + int(s["carrying"]) + int(s["plugged"]) != 1: pit.submit("cell")
                if aw[:4] != ew[:4]:
                    je, sp = bool(mask & pit.JUMP) and not bool(self.pm & pit.JUMP), self.room["spring"]
                    is_sp = (fired and s["x"] == mx and (s["y"] == my or (s["vy"] == -15 and s["y"] == my - 15))) or (not fired and sp is not None and s["x"] == mx and s["y"] in (my, my - 15) and s["vy"] != pvy and (s["vy"] <= -12 or (pg and s["vy"] < 0 and not (je and self.w[3]))))
                    pit.submit("spring" if is_sp else "motion")
                pit.submit("use" if aw[4:7] != ew[4:7] else "switch" if aw[7] != ew[7] else "gate" if aw[8] != ew[8] else "hazard" if aw[9] != ew[9] else "gate" if aw[10] != ew[10] else "rewind")
        self.was_rw, self.pm, self.s, self.w = False, mask, s, aw; return s
    def run(self, masks: list[int]) -> None:
        for m in masks: self.step(m)
    def goto(self, goal: GoalFn, tx: int | None = None, ty: int | None = None, av_l: bool = True, av_e: bool = True, av_p: bool = True, cap: int = 20000) -> bool:
        if self.w[9] or self.w[10] or time.monotonic() - self.t0 > 9.5: return False
        if self.w[3] and (self.pm & pit.JUMP): self.step(0)
        sx, sy, svy, sg = self.w[0], self.w[1], self.w[2], self.w[3]
        if goal(sx, sy, svy, sg): return True
        lz, ex = (self.room["laser"] if not self.w[7] else None), (self.room["exit"] if self.w[8] else None)
        sk = (sx << 17) | ((sy + 512) << 7) | ((svy + 20) << 1) | int(sg)
        par: dict[int, tuple[int, int]] = {sk: (-1, 0)}; pq: list[tuple[int, int, int, int, int, bool, int]] = [(0, 0, sx, sy, svy, sg, sk)]; exp = 0
        while pq and exp < cap:
            _f, d, x, y, vy, g, k = heapq.heappop(pq); exp += 1
            if d >= pit.LIMIT - self.ticks: continue
            for m in ((pit.LEFT, pit.RIGHT, pit.JUMP, pit.LEFT | pit.JUMP, pit.RIGHT | pit.JUMP) if g else (0, pit.LEFT, pit.RIGHT)):
                nx, ny, nvy, ng, *_ = move_step(self.room, x, y, vy, g, m, 0)
                dl, dp, he = (lz is not None and laser_hit(nx, ny, lz, False)), ny > 216, (ex is not None and in_reach(nx, ny, ex))
                if ny < -450 or (av_p and ny >= 216) or (av_l and dl) or (av_e and he): continue
                nk = (nx << 17) | ((ny + 512) << 7) | ((nvy + 20) << 1) | int(ng)
                if nk in par: continue
                par[nk] = (k, m)
                if goal(nx, ny, nvy, ng):
                    path: list[int] = []; cur = nk
                    while par[cur][0] != -1: cur, cm = par[cur]; path.append(cm)
                    self.run(path[::-1]); return True
                if dl or dp or he: continue
                heapq.heappush(pq, (d + 1 + ((abs(nx - tx) // 2 + abs(ny - ty) // 10) if (tx is not None and ty is not None) else 0), d + 1, nx, ny, nvy, ng, nk))
        return False
    def go_pt(self, pt: list[int], av_e: bool = True, cap: int = 14000) -> bool: return self.goto(lambda x, y, vy, g: in_reach(x, y, pt), pt[0], pt[1], av_e=av_e, cap=cap)

def probe(t: Tester, pt: list[int], rw_edge: bool) -> bool:
    px, py = pt[0], pt[1]
    if t.goto(lambda x, y, vy, g: g and abs(x - px) in (14, 15) and abs(y - py) <= 13, px, py):
        din, dout = (pit.RIGHT, pit.LEFT) if t.w[0] < px else (pit.LEFT, pit.RIGHT)
        nx1, ny1, *_ = move_step(t.room, t.w[0], t.w[1], t.w[2], t.w[3], din, 0)
        if abs(nx1 - px) <= 13 and abs(ny1 - py) <= 13 and ny1 < 216 and not laser_hit(nx1, ny1, t.room["laser"], t.w[7]): t.run([pit.USE, din | pit.USE, 0, dout, din | pit.USE, pit.REWIND, din, dout | pit.USE])
    if not t.go_pt(pt): return False
    if t.w[3] and not any(laser_hit(t.w[0], t.w[1] - dy, t.room["laser"], t.w[7]) for dy in (10, 19)): t.run([0, pit.JUMP, pit.USE, pit.REWIND, pit.REWIND])
    t.run([0, pit.USE, pit.USE] + ([pit.REWIND, pit.USE, 0, pit.USE] if rw_edge else []))
    return True

def main() -> None:
    t = Tester()
    def p1() -> None:
        t.run([pit.REWIND, pit.REWIND | pit.RIGHT | pit.JUMP | pit.USE, 0, pit.LEFT | pit.RIGHT, pit.RIGHT, pit.REWIND, pit.LEFT, pit.REWIND])
        if t.w[3]:
            t.run([pit.JUMP, pit.REWIND, pit.JUMP, 0, pit.JUMP])
            for _ in range(28):
                t.step(pit.JUMP)
                if t.w[3]: t.run([pit.JUMP, pit.JUMP, 0, 0, pit.REWIND | pit.JUMP, pit.JUMP]); break
        swp = t.room["switch"]
        if not any(in_reach(t.w[0], t.w[1], p) for p in [t.room["cell"], t.room["socket"]] + ([swp] if swp is not None else [])): t.run([0, pit.USE])
    def p2() -> None:
        t.reset()
        for l, tp, w in t.room["platforms"]:
            if t.ticks > 400: break
            if t.goto(lambda x, y, vy, g, l=l, tp=tp: g and y == tp and x in (l, l + 1), l, tp, cap=10000): t.run([pit.LEFT, pit.JUMP, pit.REWIND, pit.REWIND])
            if t.goto(lambda x, y, vy, g, r=l + w, tp=tp: g and y == tp and x in (r - 2, r - 1), l + w - 2, tp, cap=10000): t.run([pit.RIGHT, pit.JUMP, pit.REWIND, pit.REWIND])
        for wx, dm in ((6, pit.LEFT), (378, pit.RIGHT)):
            if t.goto(lambda x, y, vy, g, w=wx: x == w, wx, t.w[1], cap=12000): t.run([dm, dm])
        for l1, t1, w1 in t.room["platforms"]:
            for l2, t2, w2 in t.room["platforms"]:
                ol, or_ = max(l1, l2), min(l1 + w1, l2 + w2)
                if 8 <= t1 - t2 <= 50 and ol < or_ and t.goto(lambda x, y, vy, g, a=ol, b=or_, tp=t1: g and y == tp and a <= x < b, (ol + or_) // 2, t1, cap=9000): t.run([0, pit.JUMP] + [0] * 12); break
        if t.goto(lambda x, y, vy, g: vy == 12, av_p=False, cap=15000):
            for _ in range(15):
                if not t.w[9]: t.step(0)
        if not t.w[9]: t.goto(lambda x, y, vy, g: y > 216, av_p=False, cap=18000)
        if t.w[9]: t.run([pit.RIGHT | pit.JUMP | pit.USE, pit.LEFT | pit.JUMP, 0, pit.USE, pit.REWIND, pit.REWIND])
    def p3() -> None:
        if t.room["spring"] is None: return
        t.reset(); sp = t.room["spring"]; assert sp is not None; sx, sy = sp[0], sp[1]
        if t.goto(lambda x, y, vy, g: g and y == sy and abs(x - sx) in (10, 11), sx, sy): t.run([0, 0, pit.RIGHT if t.w[0] < sx else pit.LEFT, 0, 0, 0, 0] + [pit.REWIND] * 5)
        if t.goto(lambda x, y, vy, g: not g and vy > 0 and abs(x - sx) <= 8 and sy - 12 <= y < sy, sx, sy, cap=14000): t.run([0, 0, 0])
        t.goto(lambda x, y, vy, g: abs(x - sx) <= 6 and y < sy - 10, sx, sy - 25, cap=10000); t.goto(lambda x, y, vy, g: abs(x - sx) <= 6 and y > sy + 10, sx, sy + 20, cap=10000)
    def p4() -> None:
        t.reset(); swp = t.room["switch"]
        if t.w[4] and t.go_pt(t.room["socket"]): t.run([0, pit.USE])
        if t.w[4] and not probe(t, t.room["cell"], False) and swp is not None:
            if t.go_pt(swp): t.run([0, pit.USE])
            probe(t, t.room["cell"], False)
        if t.w[5]: t.run([0, pit.USE]); t.go_pt(t.room["exit"], False, 10000); probe(t, t.room["socket"], True)
        if t.w[6]:
            if t.go_pt(t.room["cell"], True, 10000): t.run([0, pit.USE])
            if swp is not None and not t.w[7]: t.go_pt(t.room["exit"], False, 10000)
    def p5() -> None:
        if t.room["laser"] is None and t.room["switch"] is None: return
        t.reset(); lz, swp = t.room["laser"], t.room["switch"]
        if lz is not None:
            lx, lb, lh = lz[0], lz[1], lz[2]
            if t.goto(lambda x, y, vy, g: abs(x - lx) in (6, 7) and lb - lh < y <= lb + 15, lx, lb): t.run([0, 0, pit.RIGHT if t.w[0] < lx else pit.LEFT, pit.RIGHT | pit.JUMP | pit.USE, 0, pit.LEFT, pit.REWIND, pit.REWIND])
            for ty in (lb - lh, lb - lh + 2, lb + 15, lb + 16):
                if t.goto(lambda x, y, vy, g, yy=ty: abs(x - lx) <= 5 and abs(y - yy) <= 1, lx, ty, av_l=False, cap=9000) and t.w[9]: t.run([0, pit.REWIND, pit.REWIND])
        if swp is not None and probe(t, swp, True):
            if lz is not None: t.goto(lambda x, y, vy, g: abs(x - lz[0]) <= 4 and lz[1] - lz[2] < y <= lz[1] + 15, lz[0], lz[1], cap=12000)
            t.go_pt(t.room["exit"], False, 10000)
            for pt, c in ((t.room["cell"], lambda: t.w[4]), (t.room["socket"], lambda: t.w[5])):
                if c() and t.go_pt(pt): t.run([0, pit.USE])
            if t.w[6] and t.go_pt(swp): t.run([0, pit.USE, 0, pit.USE])
    def p6() -> None:
        t.reset(); swp, ex = t.room["switch"], t.room["exit"]
        for pt, c in ((swp, lambda: not t.w[7]), (t.room["cell"], lambda: t.w[4]), (t.room["socket"], lambda: t.w[5]), (swp, lambda: not t.w[7])):
            if pt is not None and c() and t.go_pt(pt): t.run([0, pit.USE])
        if t.w[8]:
            if t.goto(lambda x, y, vy, g: g and abs(x - ex[0]) in (14, 15) and abs(y - ex[1]) <= 13, ex[0], ex[1], av_e=True): t.run([0, 0, pit.RIGHT if t.w[0] < ex[0] else pit.LEFT])
            if not t.w[10]: t.go_pt(ex, False)
            if t.w[10]: t.run([pit.RIGHT | pit.JUMP | pit.USE, pit.LEFT, pit.JUMP, 0, pit.REWIND, pit.REWIND]); t.go_pt(ex, False, 8000)
    def p7() -> None:
        t.reset(); rng = random.Random(1337)
        for i in range(192):
            m = pit.RIGHT if (i % 4) < 2 else pit.LEFT; nw = sim_live(t.room, t.w, m, t.pm)[0]
            if nw[9] or nw[10] or not nw[3]: m = pit.LEFT if m == pit.RIGHT else pit.RIGHT; nw = sim_live(t.room, t.w, m, t.pm)[0]; m = 0 if (nw[9] or nw[10] or not nw[3]) else m
            t.step(m)
        t.run([pit.REWIND] * 186)
        pts: list[list[int]] = [t.room["cell"], t.room["socket"], t.room["exit"]] + [p for p in (t.room["switch"], t.room["spring"]) if p is not None]
        while pit.remaining > 280 and time.monotonic() - t.t0 < 8.0:
            t.reset(); t.go_pt(rng.choice(pts), av_e=False, cap=8000); rem = 200
            while rem > 0:
                r = rng.randrange(100); n = min(rem, 1 if r < 20 else rng.randint(1, 6)); rem -= n
                t.run([(pit.REWIND | (pit.USE if r < 3 else pit.JUMP if r < 6 else 0)) if r < 12 else rng.choice((0, 1, 2, 3)) | (pit.JUMP if r < 34 else 0) | (pit.USE if 34 <= r < 54 else 0)] * n)
    for fn in (p1, p2, p3, p4, p5, p6, p7):
        try: fn()
        except _Stop: pass
    pit.submit(None)
if __name__ == "__main__": main()
