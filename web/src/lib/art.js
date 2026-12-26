const W = 384,
  H = 216,
  BH = 14;
// ---------- pixel painting ----------
const BAY = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52,
  20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45,
  5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((v) => (v + 0.5) / 64);
const bay = (x, y) => BAY[(y & 7) * 8 + (x & 7)];
const hx = (c) => {
  if (Array.isArray(c)) return c;
  c = c.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16));
};
const ramp = (s) => s.split(' ').map((c) => hx('#' + c));
const rng = (s) => () => (
  (s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) | 0),
  ((s ^= s >>> 13) >>> 0) / 4294967296
);
const mk = (w, h) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  return [c, x];
};
class Pix {
  constructor(w, h) {
    this.w = w;
    this.h = h;
    this.d = new Uint8ClampedArray(w * h * 4);
  }
  set(x, y, c, a = 255) {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 4,
      d = this.d;
    d[i] = c[0];
    d[i + 1] = c[1];
    d[i + 2] = c[2];
    d[i + 3] = a;
  }
  shade(x, y, r, v) {
    v = Math.max(0, Math.min(0.9999, v)) * (r.length - 1);
    const k = v | 0;
    this.set(x, y, r[Math.min(r.length - 1, k + (v - k > bay(x | 0, y | 0) ? 1 : 0))]);
  }
  rect(x, y, w, h, c) {
    c = hx(c);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c);
  }
  fill(x, y, w, h, r, f) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const v = f(i / w, j / h, x + i, y + j);
        if (v !== null && v >= 0) this.shade(x + i, y + j, r, v);
      }
  }
  // vertical / horizontal tubes, lit from lx (0..1 across)
  cyl(x, y, w, h, r, lx = 0.3, k = 1) {
    this.fill(x, y, w, h, r, (u) => k * Math.max(0.04, 1 - Math.abs(u - lx) * 1.5));
  }
  hcyl(x, y, w, h, r, ly = 0.3, k = 1) {
    this.fill(x, y, w, h, r, (u, v) => k * Math.max(0.04, 1 - Math.abs(v - ly) * 1.5));
  }
  ball(cx, cy, rx, ry, r, lx = -0.4, ly = -0.5, k = 1) {
    for (let j = -ry; j <= ry; j++)
      for (let i = -rx; i <= rx; i++) {
        const a = i / (rx + 0.4),
          b = j / (ry + 0.4),
          q = a * a + b * b;
        if (q <= 1) {
          const z = Math.sqrt(1 - q);
          this.shade(cx + i, cy + j, r, k * Math.max(0.02, a * lx + b * ly + z * 0.7));
        }
      }
  }
  box(x, y, w, h, rd, r, lx = 0, ly = 0, k = 1) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const dx = Math.max(rd - i - 0.5, i + 0.5 - (w - rd), 0),
          dy = Math.max(rd - j - 0.5, j + 0.5 - (h - rd), 0);
        const q = dx * dx + dy * dy;
        if (q > rd * rd) continue;
        const e = Math.min(i, j, w - 1 - i, h - 1 - j);
        let v = 0.5 + lx * (i / w - 0.5) + ly * (j / h - 0.5);
        if (j < 2) v += 0.25;
        if (i < 1 || i > w - 2) v -= 0.1;
        if (j > h - 4) v -= 0.2;
        this.shade(x + i, y + j, r, v * k);
      }
  }
  line(x0, y0, x1, y1, c, w = 1) {
    c = hx(c);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) | 0;
    for (let i = 0; i <= n; i++)
      for (let k = 0; k < w; k++)
        this.set(
          Math.round(x0 + ((x1 - x0) * i) / (n || 1)) + k,
          Math.round(y0 + ((y1 - y0) * i) / (n || 1)),
          c,
        );
  }
  cable(x0, y0, x1, y1, sag, c, w = 1) {
    c = hx(c);
    const n = (Math.abs(x1 - x0) + Math.abs(y1 - y0) + sag * 2) | 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      for (let k = 0; k < w; k++)
        this.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + 4 * sag * t * (1 - t) + k, c);
    }
  }
  spr(rows, x, y, pal) {
    rows.forEach((r, j) => {
      for (let i = 0; i < r.length; i++) if (pal[r[i]]) this.set(x + i, y + j, hx(pal[r[i]]));
    });
  }
  can() {
    const [c, x] = mk(this.w, this.h);
    x.putImageData(new ImageData(this.d, this.w, this.h), 0, 0);
    return c;
  }
}
function glow(rx, ry, col, pow = 1.6, steps = 7) {
  const p = new Pix(rx * 2, ry * 2);
  col = hx(col);
  for (let y = 0; y < ry * 2; y++)
    for (let x = 0; x < rx * 2; x++) {
      const d = Math.hypot((x + 0.5 - rx) / rx, (y + 0.5 - ry) / ry);
      if (d >= 1) continue;
      let v = (1 - d) ** pow * steps;
      v = ((v | 0) + (v % 1 > bay(x, y) ? 1 : 0)) / steps;
      if (v)
        p.set(
          x,
          y,
          col.map((c) => c * v),
        );
    }
  return p.can();
}
function cone(w, h, top, col, k = 1, steps = 9) {
  const p = new Pix(w, h);
  col = hx(col);
  for (let y = 0; y < h; y++) {
    const hw = top / 2 + ((w - top) / 2) * (y / h);
    for (let x = 0; x < w; x++) {
      const u = Math.abs(x + 0.5 - w / 2) / hw;
      if (u >= 1) continue;
      let v = k * (1 - u * u) * (1 - y / h) ** 1.1 * steps;
      v = ((v | 0) + (v % 1 > bay(x, y) ? 1 : 0)) / steps;
      if (v)
        p.set(
          x,
          y,
          col.map((c) => c * v),
        );
    }
  }
  return p.can();
}
function beam(w, h, x0, x1, bw0, bw1, col, k, steps = 8) {
  const p = new Pix(w, h);
  col = hx(col);
  for (let y = 0; y < h; y++) {
    const t = y / h,
      c = x0 + (x1 - x0) * t,
      b = (bw0 + (bw1 - bw0) * t) / 2;
    for (let x = 0; x < w; x++) {
      const u = Math.abs(x - c) / b;
      if (u >= 1) continue;
      let v = k * (1 - u ** 3) * (1 - t ** 1.6) * steps;
      v = ((v | 0) + (v % 1 > bay(x, y) ? 1 : 0)) / steps;
      if (v)
        p.set(
          x,
          y,
          col.map((q) => q * v),
        );
    }
  }
  return p.can();
}
// paints the solid geometry; every pixel is shaded from its distance to open air
function paintTiles(p, lv, o) {
  const w = lv.pw,
    m = new Uint8Array(w * H),
    rnd = rng(o.seed || 7);
  m.set(lv.g);
  const at = (x, y) => (y < 0 || x < 0 || x >= w || y >= H ? 1 : m[y * w + x]);
  // chipped undersides and corners
  for (let i = 0; i < w * 0.8; i++) {
    const x = (rnd() * w) | 0,
      y = 1 + ((rnd() * (H - 2)) | 0);
    if (m[y * w + x] && !at(x, y + 1) && at(x, y - 6)) {
      const a = (2 + rnd() * 7) | 0,
        b = (1 + rnd() * 3) | 0;
      for (let j = 0; j < b; j++)
        for (let k = j; k < a - j; k++) if (x + k < w && !at(x + k, y + 1)) m[(y - j) * w + x + k] = 0;
    }
  }
  const run = (x, y, dx, dy) => {
    let n = 0;
    while (n < 30 && at(x + dx * (n + 1), y + dy * (n + 1))) n++;
    return n;
  };
  const ns = new Float32Array(w * H).map(() => rnd());
  for (let y = 0; y < H; y++)
    for (let x = 0; x < w; x++)
      if (m[y * w + x]) {
        const u = run(x, y, 0, -1),
          d = run(x, y, 0, 1),
          l = run(x, y, -1, 0),
          r = run(x, y, 1, 0);
        p.shade(x, y, o.ramp, o.f(x, y, u, d, l, r, Math.min(u, d, l, r), ns[y * w + x]));
      }
  return m;
}
// ---------- sprites ----------
const BAT = [
  '..kkkk..',
  '.kmmmmk.',
  'kkkkkkkk',
  'kmccccsk',
  'kmcwccsk',
  'kmccccsk',
  'kmcwccsk',
  'kmccccsk',
  'kkkkkkkk',
  '.kkkkkk.',
];
function recolor(rows, pal, flip) {
  const w = Math.max(...rows.map((r) => r.length)),
    p = new Pix(w, rows.length);
  p.spr(
    rows.map((r) => (flip ? [...r.padEnd(w, '.')].reverse().join('') : r)),
    0,
    0,
    pal,
  );
  return p.can();
}
function sprites(rows, pal, leg, foot) {
  return { r: recolor(rows, pal, 0), l: recolor(rows, pal, 1), leg, foot };
}
function gateImg(h, r, stripe, dark) {
  const p = new Pix(18, h);
  p.fill(
    3,
    0,
    12,
    h,
    r,
    (u, v, x, y) => 0.75 - Math.abs(u - 0.35) * 0.8 - (y % 15 < 1 ? 0.4 : 0) + (y % 15 == 1 ? 0.2 : 0),
  );
  for (let y = h - 13; y < h - 2; y++)
    for (let x = 4; x < 14; x++) p.set(x, y, hx((x + y) % 8 < 4 ? stripe : dark));
  p.rect(3, h - 2, 12, 2, dark);
  p.rect(6, 8, 6, 7, dark);
  p.rect(7, 9, 4, 5, r[r.length - 2]);
  p.rect(3, 0, 1, h, dark);
  p.rect(14, 0, 1, h, dark);
  return p.can();
}
function socketDraw(p, x, y, r, dark, acc) {
  p.box(x - 9, y - 12, 18, 24, 2, r, -0.4, -0.3, 0.95);
  p.rect(x - 6, y - 8, 12, 16, dark);
  p.rect(x - 7, y - 9, 14, 1, r[r.length - 1]);
  p.rect(x - 5, y + 6, 10, 1, acc);
  p.rect(x - 5, y - 8, 2, 1, acc);
  p.rect(x + 3, y - 8, 2, 1, acc);
}
function lift(p, x, b, r, dark, lit) {
  p.box(x - 14, b - 42, 28, 42, 3, r, -0.3, 0.1, 0.7);
  p.rect(x - 10, b - 36, 20, 36, dark);
  for (let i = 0; i < 5; i++) p.rect(x - 9 + i * 4, b - 34, 1, 34, r[2]);
  p.rect(x - 6, b - 41, 12, 3, lit);
  p.rect(x - 11, b - 2, 22, 2, r[r.length - 1]);
}
// ================= 1. Pump hall: flooded, petrol green, sodium lamps =================
function world1(lv) {
  const far = ramp('04141a 082129 0d333a 16494c 256562 438880 78b29c b9d9b4 eef2cd');
  const st = ramp('030b0f 07161b 0c2329 15343a 224a4e 386664 5d8a80 93b5a0 d3dfbe');
  const rust = ramp('0a0d0e 1b1614 33211a 573222 86492a b86c38 e0a057');
  const lw = (p) => Math.ceil(W + (lv.pw - W) * p) + 260;
  // far hall: receding arches with a lit turbine mouth
  const a = new Pix(lw(0.12), H),
    fx = 214,
    fy = 88;
  a.fill(0, 0, a.w, H, far, (u, v, x, y) => {
    const d = Math.hypot(x - fx, (y - fy) * 1.05);
    return 0.66 - d / 330 + 0.05 * Math.sin(x / 23);
  });
  for (let k = 0; k < 9; k++) {
    const x = k * 82 - 34;
    a.fill(x, 0, 18, H, far, (u, v, X, Y) => {
      const d = Math.hypot(X - fx, Y - fy);
      return 0.36 - d / 620 - Math.abs(u - 0.5) * 0.12;
    });
    for (let y = 0; y < 34; y++) {
      const c = Math.sqrt(Math.max(0, 34 * 34 - (34 - y) * (34 - y)));
      for (let i = 0; i < 32 - c + 0; i++) {
        for (const X of [x + 18 + i, x + 82 - 1 - i])
          a.shade(X, y, far, 0.34 - Math.hypot(X - fx, y - fy) / 620);
      }
    }
  }
  // turbine: housing ring + disc
  const R0 = 78;
  for (let y = -R0; y <= R0; y++)
    for (let x = -R0; x <= R0; x++) {
      const d = Math.hypot(x, y),
        an = Math.atan2(y, x);
      if (d > R0) continue;
      if (d > 63) {
        const b = Math.abs((((an / Math.PI) * 12 + 24) % 1) - 0.5) < 0.09;
        a.shade(
          fx + x,
          fy + y,
          st,
          (d > 75 ? 0.3 : d < 65 ? 0.72 : 0.42) -
            (y / R0) * 0.12 +
            (b ? 0.2 : 0) +
            (d < 69 && d > 67 ? -0.2 : 0),
        );
      } else a.shade(fx + x, fy + y, far, 1.02 - d / 130 + y / 500);
    }
  const L0 = a.can();
  const blades = [];
  for (let f = 0; f < 16; f++) {
    const p = new Pix(130, 130);
    for (let y = -63; y <= 63; y++)
      for (let x = -63; x <= 63; x++) {
        const d = Math.hypot(x, y);
        if (d > 63) continue;
        const n = ((Math.atan2(y, x) / Math.PI / 2) * 7 + f / 16 + d / 150 + 14) % 1;
        if (d < 13) p.shade(65 + x, 65 + y, st, 0.5 - (x + y) / 40 + (d > 11 ? 0.15 : 0));
        else if (n < 0.52) p.shade(65 + x, 65 + y, far, 0.17 + (n < 0.05 ? 0.3 : 0) + (1 - n) * 0.12);
      }
    for (const k of [-1, 1])
      for (let i = -63; i <= 63; i++) {
        for (let q = 0; q < 3; q++) {
          if (Math.hypot(i, k * 21) < 63) {
            p.set(65 + i, 65 + k * 21 + q, st[2 + (q == 0)]);
          }
        }
      }
    blades.push(p.can());
  }
  // tanks and pipework
  const b = new Pix(lw(0.38), H);
  const tank = (x, y, w, h, k) => {
    b.box(x, y, w, h, 9, st, -0.1, 0, 0.1);
    b.cyl(x + 1, y + 7, w - 2, h - 7, st, 0.78, k);
    b.fill(x + 3, y + 1, w - 6, 7, st, (u) => k * (0.3 + u * 0.5));
    for (let j = y + 24; j < y + h; j += 28) {
      b.rect(x, j, w, 1, st[1]);
      b.rect(x + 2, j + 1, w - 4, 1, st[4]);
    }
    for (let i = 0; i < h - 20; i += 4) {
      b.rect((x + w * 0.3) | 0, y + 18 + i, 6, 1, st[4]);
    }
    b.rect(((x + w * 0.3) | 0) - 1, y + 14, 1, h, st[3]);
    b.rect(((x + w * 0.3) | 0) + 6, y + 14, 1, h, st[3]);
  };
  tank(14, 64, 54, 160, 0.62);
  tank(74, 98, 40, 130, 0.5);
  tank(330, 56, 62, 170, 0.6);
  tank(404, 92, 46, 130, 0.48);
  tank(560, 70, 60, 160, 0.6);
  b.hcyl(0, 34, b.w, 9, st, 0.7, 0.6);
  b.hcyl(0, 47, b.w, 4, st, 0.7, 0.5);
  for (let x = 30; x < b.w; x += 74) {
    b.fill(x, 31, 5, 15, st, (u, v) => 0.6 - v * 0.3);
    b.rect(x + 1, 0, 2, 31, st[2]);
  }
  for (const x of [124, 300, 470]) {
    b.cyl(x, 43, 11, 175, st, 0.75, 0.62);
    for (let y = 70; y < H; y += 46) b.fill(x - 2, y, 15, 5, st, (u) => 0.2 + u * 0.45);
  }
  b.ball(129, 132, 9, 9, rust, 0.4, -0.5, 0.9);
  b.ball(129, 132, 5, 5, st, 0.4, -0.5, 0.3);
  b.rect(120, 131, 19, 2, rust[4]);
  b.rect(128, 123, 2, 19, rust[4]);
  const L1 = b.can();
  // near columns and cables
  const c = new Pix(lw(0.7), H);
  for (const x of [-8, 250, 506, 700]) {
    c.fill(
      x,
      0,
      20,
      H,
      st,
      (u, v, X, Y) =>
        0.23 +
        (u > 0.86 ? 0.3 : 0) -
        (u < 0.1 ? 0.1 : 0) -
        (Y % 36 < 2 ? 0.12 : 0) +
        ((X * 7 + Y * 3) % 31 == 0 ? 0.1 : 0),
    );
    for (let y = 12; y < H; y += 36) for (const i of [3, 15]) c.rect(x + i, y, 2, 2, st[5]);
  }
  c.cable(0, 8, 250, 20, 22, st[1], 2);
  c.cable(20, 8, 268, 10, 34, st[1]);
  c.cable(262, 12, 520, 6, 26, st[1], 2);
  const L2 = c.can();
  // playfield
  const t = new Pix(lv.pw, H);
  // back wall panels behind the gate housing
  t.fill(330, 24, 210, 144, st, (u, v, x, y) => {
    if (
      x > 372 &&
      x < 540 &&
      y > 40 &&
      y < 150 &&
      (x - 372) % 42 > 5 &&
      (x - 372) % 42 < 37 &&
      y > 64 &&
      y < 112
    )
      return null;
    return (
      0.2 -
      (x % 42 < 1 ? 0.12 : 0) -
      (y % 30 < 1 ? 0.1 : 0) +
      (y % 30 == 1 ? 0.06 : 0) +
      ((x * 13 + y * 29) % 97 < 4 ? 0.05 : 0)
    );
  });
  t.hcyl(330, 120, 210, 5, rust, 0.3, 0.5);
  t.hcyl(330, 128, 210, 3, st, 0.3, 0.5);
  for (const [x, y] of [
    [152, 164],
    [210, 164],
    [266, 134],
    [342, 134],
  ]) {
    t.cyl(x, y, 13, H - y, st, 0.3, 0.65);
    for (let row = y; row < 192; row += 22) {
      t.rect(x - 2, row, 17, 4, st[2]);
      t.rect(x - 2, row, 17, 1, st[5]);
    }
  }
  t.hcyl(242, 158, 146, 7, rust, 0.3, 0.7);
  t.hcyl(242, 169, 146, 5, st, 0.3, 0.74);
  for (let x = 246; x < 384; x += 32) {
    t.line(x, 134, x + 31, 157, st[2], 2);
    t.line(x + 31, 134, x, 157, st[3], 2);
    t.rect(x, 154, 3, 22, st[3]);
  }
  paintTiles(t, lv, {
    ramp: st,
    seed: 11,
    f: (x, y, u, d, l, r, m, n) => {
      let v = 0.4;
      const ex = Math.min(l, r);
      if (u === 0) v = 0.92;
      else if (u === 1) v = 0.66;
      else if (u === 2) v = 0.16;
      else {
        v = 0.36 - Math.min(m, 16) * 0.018 + (n - 0.5) * 0.08;
        const px = x % 36,
          py = y % 12;
        if (py === 0 || px === (((y / 12) | 0) % 2) * 18) v -= 0.16;
        if (py === 1) v += 0.06;
        if ((px === 3 || px === 33) && py === 3) v += 0.3;
        if (d === 0) v = 0.1;
        if (ex === 0) v = 0.62;
      }
      return v;
    },
  });
  t.cable(26, 24, 192, 24, 30, st[2]);
  t.cable(210, 48, 342, 24, 10, st[2], 2);
  t.cable(330, 24, 430, 24, 13, '0a1a20', 2);
  t.rect(274, 68, 40, 18, '0a1a20');
  t.rect(275, 69, 38, 16, 'c47f2b');
  for (let i = 0; i < 5; i++) t.line(278 + i * 7, 83, 282 + i * 7, 71, '0a1a20', 3);
  socketDraw(t, ...lv.socket, st, '050d10', 'ffb347');
  lift(t, lv.exit[0], lv.exit[1], st, '0b1d22', 'ffd68a');
  const lamps = [
    [104, 58],
    [216, 56],
    [302, 60],
    [414, 56],
    [498, 58],
  ];
  for (const [x, y] of lamps) {
    t.rect(x, 24, 1, y - 34, st[2]);
    t.box(x - 9, y - 10, 19, 7, 3, rust, -0.2, -0.5);
    t.rect(x - 10, y - 4, 21, 2, rust[3]);
    t.rect(x - 4, y - 2, 9, 3, 'fff0b8');
  }
  const G1 = glow(92, 84, 'ffad4a', 1.25, 9),
    C1 = cone(150, 128, 16, 'ffb14e', 0.95),
    H1 = glow(30, 24, 'ff9d35', 2, 7),
    B1 = cone(120, 112, 16, 'ff9a30', 0.55, 7),
    big = glow(190, 150, '2f7a72', 1.1, 7),
    gg = glow(26, 26, '7ef0a0', 1.6),
    rr = glow(26, 26, 'ff5a3c', 1.6);
  const wd = common({
    lv,
    vig: ['#02080b', 1.5],
    ink: '#07161b',
    hi: '#ffd68a',
    on: '#9df5a8',
    off: '#15343a',
    stop: '#ff5a3c',
    tiles: t.can(),
    gateImg: gateImg(36, rust, '#f0b040', '#120e0c'),
    bat: recolor(BAT, { k: '#17120c', m: '#d9c38a', c: '#ffc247', w: '#fff6c8', s: '#e08a24' }),
    sprites: sprites(
      [
        '....a.......',
        '....o.......',
        '.oooooooooo.',
        'olllllllllbo',
        'olkkkkkkkkbo',
        'olkkkkeekebo',
        'olkkkkeekebo',
        'obkkkkkkkkso',
        '.oooooooooo.',
        '..olbbbbso..',
        '..obbrrbso..',
        '..osssssso..',
      ],
      {
        a: '#ff7a45',
        o: '#10181a',
        l: '#fff3d0',
        b: '#e6cf9c',
        s: '#a5834f',
        k: '#143238',
        e: '#9ffbe0',
        r: '#e8622e',
      },
      '#9d8354',
      '#2a2016',
    ),
    ghostSprites: ['#7fe9d2', '#ffb347', '#ff7a5c'].map((c) =>
      sprites(
        [
          '....a.......',
          '....a.......',
          '.aaaaaaaaaa.',
          'aaaaaaaaaaaa',
          'aakkkkkkkkaa',
          'aakkkkaakkaa',
          'aakkkkaakkaa',
          'aakkkkkkkkaa',
          '.aaaaaaaaaa.',
          '..aaaaaaaa..',
          '..aaaaaaaa..',
          '..aaaaaaaa..',
        ],
        { a: c, k: '#1c4a4c' },
        c,
        c,
      ),
    ),
    eyeG: glow(26, 20, '8fe8d0', 1.5),
    batG: glow(40, 36, 'ffc247', 1.5),
    batH: glow(16, 16, 'ffaa30', 1.8),
    back(x, lay, cam, time) {
      lay(L0, 0.12);
      x.drawImage(blades[((time / 3) | 0) % 16], fx - 65 - Math.round(cam * 0.12), fy - 65);
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.42 + 0.08 * Math.sin(time / 9);
      x.drawImage(this.ray, fx - 190 - Math.round(cam * 0.12), fy - 20);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      lay(L1, 0.38);
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.35;
      x.drawImage(this.ray2, fx - 60 - Math.round(cam * 0.2), fy - 10);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      lay(L2, 0.7);
    },
    ray: beam(300, 150, 190, 70, 100, 190, '3f8f80', 0.6),
    ray2: beam(300, 150, 60, 200, 60, 130, '3f8f80', 0.5),
    props() {},
    ambient(x, vw) {
      x.fillStyle = '#4c6c6e';
      x.fillRect(0, 0, vw, H);
    },
    lights(time, s) {
      const o = [{ g: big, x: 214 + this.cx * 0.88, y: 100, a: 0.7 }];
      lamps.forEach(([x, y], i) => {
        const f =
          i === 2
            ? Math.sin(time / 5) * Math.sin(time / 31) > 0.55
              ? 0.35
              : 1
            : 0.95 + 0.05 * Math.sin(time / 11 + i);
        o.push({ x, y, a: f, g: G1, c: C1, h: H1, ha: 0.8, b: B1, ba: 0.5 });
      });
      o.push({
        g: s.gate > 0.2 ? gg : rr,
        x: lv.gate[0] - 4,
        y: lv.gate[1] + 8,
        a: 0.8,
        h: s.gate > 0.2 ? gg : rr,
        ha: 0.4,
      });
      return o;
    },
    cx: 0,
    emit(x, cam, time, s, R) {
      this.cx = cam;
      for (const [lx, y] of lamps) {
        x.fillStyle = '#fff0b8';
        x.fillRect(lx - 4 - cam, y - 2, 9, 3);
      }
      this.emitCommon(x, cam, time, s);
    },
    front(x, cam, time, s, vw, R) {
      // drips
      for (let i = 0; i < 9; i++) {
        const q = (time * 1.7 + i * 97) % 260,
          dx = ((i * 67 + 31) % lv.pw) - cam;
        x.fillStyle = '#8fd0bd';
        if (q < 170 && q > 24) x.fillRect(dx, q, 1, 3);
      }
      for (let i = 0; i < 34; i++) {
        const px = ((i * 53 + time * 0.08 * (1 + (i % 3))) % (vw + 20)) - 10,
          py = 30 + ((i * 37 + Math.sin(time / 80 + i) * 8 + time * 0.03 * (i % 4)) % 150);
        x.fillStyle = i % 3 ? '#6fa595' : '#ffcf80';
        x.fillRect(px | 0, py | 0, 1, 1);
      }
      // water mirrors the finished frame
      const wy = 192;
      for (let r = 0; r < H - wy; r++) {
        const sy = wy - 2 - r * 2.4,
          off = Math.round(
            Math.sin(r * 0.9 + time / 17) * (0.6 + r * 0.14) + Math.sin(r * 0.37 - time / 29) * 1.2,
          );
        x.drawImage(R.cv, 0, sy | 0, vw, 1, off, wy + r, vw, 1);
      }
      x.fillStyle = 'rgba(6,38,44,.42)';
      x.fillRect(0, wy, vw, H - wy);
      for (let i = 0; i < 46; i++) {
        const r = (i * i * 7) % 22,
          w = 4 + ((i * 5) % 14) + r * 0.3,
          px =
            ((((i * 47 + Math.sin(time / 40 + i) * 5 - cam * (1 + r * 0.01)) % (vw + 40)) + vw + 40) %
              (vw + 40)) -
            20;
        x.fillStyle = i % 4 ? 'rgba(120,190,170,.35)' : 'rgba(255,190,96,.5)';
        x.fillRect(px | 0, wy + r, w | 0, 1);
      }
      x.fillStyle = '#8fc3ad';
      for (let i = 0; i < vw; i += 1) {
        if (Math.sin((i + cam) * 0.21 + time / 22) + Math.sin((i + cam) * 0.07) > 0.35)
          x.fillRect(i, wy, 1, 1);
      }
      x.drawImage(this.fg, -Math.round(cam * 1.35), 0);
    },
  });
  const f = new Pix(900, H);
  f.fill(-14, 0, 24, H, st, (u, v, x, y) => 0.08 + (u > 0.93 ? 0.16 : 0));
  f.rect(8, 150, 8, 14, st[1]);
  f.cable(-10, 0, 240, 0, 30, st[0], 3);
  f.cable(330, 0, 650, 0, 24, st[0], 4);
  f.fill(570, 0, 20, H, st, (u) => 0.07 + (u < 0.08 ? 0.14 : 0));
  f.rect(564, 60, 32, 8, st[1]);
  wd.fg = f.can();
  return wd;
}

// ================= 2. Greenhouse: collapsed roof, daylight, overgrown =================
function world2(lv) {
  const sky = ramp('1f5a55 347a6e 55998a 7fb8a2 a9d3b6 cfe7c6 eef6d6 fffbe6');
  const mid = ramp('123a3a 1b4d4a 2a665e 418174 629d8a 8dbba0 bcd6b4 e6efcb'),
    con = ramp('0c2326 15353a 224c4e 3a6865 60877c 93aa94 c4cdae eeebcb');
  const moss = ramp('0f3a2c 1a5637 2f7a3c 55a043 8cc250 c9de6b'),
    red = ramp('2a1a22 4d2329 84312e bd4a35 e8704a ffab78 ffdcae');
  const lw = (p) => Math.ceil(W + (lv.pw - W) * p) + 260,
    rnd = rng(9);
  const a = new Pix(lw(0.1), H);
  a.fill(0, 0, a.w, H, sky, (u, v, x, y) => 1.02 - Math.hypot((x - 216) * 0.75, y + 10) / 250);
  // far dome ribs and broken glazing
  for (let k = 0; k < 13; k++) {
    const an = Math.PI * (0.04 + k * 0.0767);
    for (let r = 70; r < 330; r++) {
      const x = 216 + Math.cos(an) * r * 1.2,
        y = 196 - Math.sin(an) * r * 0.98;
      if (k > 4 && k < 8 && r > 120 + ((k * 31) % 40)) break;
      for (let q = 0; q < 3; q++) a.shade(x + q, y, sky, 0.34 + r / 1100);
    }
  }
  for (const r of [120, 162, 204])
    for (let q = 0; q < 900; q++) {
      const an = (Math.PI * q) / 900;
      if (an > 1.05 && an < 2.05 && r > 130) continue;
      const x = 216 + Math.cos(an) * r * 1.2,
        y = 196 - Math.sin(an) * r * 0.98;
      a.shade(x, y, sky, 0.42);
      a.shade(x, y + 1, sky, 0.36);
    }
  for (let i = 0; i < 22; i++) {
    const x = i * 32 - 20,
      h = (30 + rnd() * 46) | 0;
    a.fill(x, H - 26 - h, (18 + rnd() * 12) | 0, h + 30, sky, (u, v) => 0.3 + v * 0.13);
  }
  for (let i = 0; i < 140; i++) {
    const x = rnd() * a.w,
      y = (150 + rnd() * 40) | 0,
      r = (4 + rnd() * 8) | 0;
    a.ball(x | 0, y, r, (r * 0.7) | 0, sky, -0.1, -0.5, 0.5);
  }
  const L0 = a.can();
  // the sleeping giant
  const b = new Pix(lw(0.32), H),
    gx = 139;
  b.ball(gx - 66, 156, 30, 34, mid, 0.4, -0.6, 0.8);
  b.ball(gx + 66, 152, 30, 34, mid, -0.2, -0.7, 0.85);
  b.box(gx - 54, 122, 108, 110, 16, mid, 0, -0.4, 0.72);
  b.fill(gx - 34, 150, 68, 40, mid, (u, v, x, y) => 0.25 + (y % 6 < 1 ? -0.12 : 0) + (1 - v) * 0.1);
  b.cyl(gx - 14, 104, 28, 22, mid, 0.5, 0.5);
  for (let i = 0; i < 4; i++) b.rect(gx - 14, 107 + i * 5, 28, 1, mid[1]);
  b.box(gx - 47, 38, 94, 72, 15, mid, 0.05, -0.55, 0.88);
  b.box(gx - 38, 54, 76, 40, 10, mid, 0, 0.3, 0.36);
  b.box(gx - 36, 56, 72, 36, 9, mid, 0, 0.1, 0.22);
  for (const [ex, k] of [
    [-18, 1],
    [18, 0],
  ]) {
    b.ball(gx + ex, 74, 11, 11, mid, 0, -0.6, 0.5);
    b.ball(gx + ex, 74, 8, 8, mid, 0.2, 0.5, k ? 0.35 : 0.2);
    b.rect(gx + ex - 9, 72, 18, 3, mid[1]);
    if (!k) {
      b.line(gx + ex - 7, 67, gx + ex + 4, 81, mid[5]);
      b.line(gx + ex - 1, 74, gx + ex + 7, 70, mid[5]);
    }
  }
  b.cyl(gx - 56, 62, 10, 26, mid, 0.6, 0.7);
  b.cyl(gx + 46, 62, 10, 26, mid, 0.4, 0.8);
  b.rect(gx + 25, 12, 2, 28, mid[4]);
  b.ball(gx + 26, 11, 3, 3, red, -0.3, -0.5, 1);
  b.box(gx - 104, 170, 34, 46, 8, mid, 0, -0.5, 0.7);
  b.box(gx + 72, 168, 34, 50, 8, mid, 0, -0.5, 0.75);
  for (let i = 0; i < 4; i++) {
    b.box(gx - 108 + i * 11, 196, 9, 22, 3, mid, 0, -0.5, 0.75);
    b.box(gx + 70 + i * 11, 196, 9, 22, 3, mid, 0, -0.5, 0.75);
  }
  const leaf = (p, x, y, n, sp, rp) => {
    for (let i = 0; i < n; i++) {
      const X = x + (rnd() - 0.5) * sp,
        Y = y + (rnd() - 0.3) * sp * 0.22,
        q = (1 + rnd() * 2.6) | 0;
      p.ball(X | 0, Y | 0, q + 1, q, rp, -0.2, -0.7, 0.55 + rnd() * 0.5);
    }
  };
  leaf(b, gx - 20, 38, 60, 60, moss);
  leaf(b, gx + 66, 120, 46, 44, moss);
  leaf(b, gx - 70, 124, 40, 40, moss);
  for (let i = 0; i < 22; i++) {
    const x = (gx - 46 + rnd() * 70) | 0,
      l = (6 + rnd() * 30) | 0;
    for (let j = 0; j < l; j++) {
      b.shade(x + (j % 7 > 4), 40 + j, moss, 0.7 - j / 60);
      if (j % 4 == 0) b.shade(x + 1, 40 + j, moss, 0.8);
    }
  }
  const L1 = b.can();
  // broken roof and racks close behind the player
  const c = new Pix(lw(0.62), H);
  for (let x = 0; x < c.w; x++) {
    const hole = Math.abs(x - 250) < 118,
      h = hole
        ? 0
        : 15 + ((x * 7) % 13 > 9 ? 3 : 0) + Math.max(0, 12 - Math.abs(Math.abs(x - 250) - 118)) * 1.3;
    for (let y = 0; y < h; y++) c.shade(x, y, con, 0.3 - (y / h) * 0.12 + (y > h - 2 ? 0.1 : 0));
  }
  for (let i = 0; i < 8; i++) {
    const s = i % 2 ? 1 : -1,
      x = 250 + s * (122 - i * 2);
    c.line(x, 14 + i * 2, x - s * (14 + i * 3), 20 + i * 5, con[2]);
  }
  for (const [x, h] of [
    [24, 120],
    [392, 130],
    [470, 96],
    [610, 120],
  ]) {
    c.rect(x, H - h, 3, h, con[2]);
    c.rect(x + 56, H - h, 3, h, con[2]);
    for (let y = H - h + 6; y < H; y += 32) {
      c.rect(x - 2, y, 63, 4, con[3]);
      c.rect(x - 2, y, 63, 1, con[5]);
      leaf(c, x + 30, y - 3, 20, 50, moss);
    }
  }
  const L2 = c.can();
  const t = new Pix(lv.pw, H);
  t.fill(372, 24, 204, 96, con, (u, v, x, y) => {
    const wx = (x - 372) % 48;
    if (wx > 8 && wx < 42 && y > 50 && y < 100) return null;
    return (
      0.34 - (x % 48 < 1 ? 0.14 : 0) - (y % 24 < 1 ? 0.1 : 0) + ((x * 17 + y * 31) % 89 < 4 ? 0.08 : 0)
    );
  });
  for (let k = 0; k < 4; k++) {
    t.rect(380 + k * 48, 74, 34, 1, con[2]);
    t.rect(396 + k * 48, 50, 1, 50, con[2]);
  }
  paintTiles(t, lv, {
    ramp: con,
    seed: 21,
    f: (x, y, u, d, l, r, m, n) => {
      let v;
      if (u === 0) v = 0.95;
      else if (u === 1) v = 0.8;
      else {
        v = 0.56 - Math.min(m, 26) * 0.017 + (n - 0.5) * 0.1;
        const cr = Math.sin(x * 0.31 + Math.sin(y * 0.23) * 2.4) + Math.sin(y * 0.19 + x * 0.05);
        if (Math.abs(cr) < 0.035) v -= 0.22;
        if (y % 36 === 0 || x % 60 === 0) v -= 0.15;
        if (d === 0) v = 0.16;
        if (Math.min(l, r) === 0) v = r === 0 ? 0.42 : 0.74;
      }
      return v;
    },
  });
  const surf = (x) => lv.platforms.find(([l, y, w]) => l <= x && x < l + w)?.[1];
  for (let x = 0; x < lv.pw; x++) {
    const y = surf(x);
    if (!y) continue;
    const den = Math.sin(x * 0.05) + Math.sin(x * 0.13 + 2);
    if (den > -0.45) {
      const l = (2 + rnd() * (3 + den * 3)) | 0;
      for (let j = 0; j < l; j++) t.shade(x, y + j, moss, 0.95 - j * 0.13);
      if (rnd() > 0.55) t.shade(x, y - 1, moss, 0.8);
      if (rnd() > 0.93 && x > 100) {
        const h = (4 + rnd() * 8) | 0;
        for (let s = -1; s <= 1; s++)
          for (let j = 0; j < h; j++) {
            const X = (x + s * (((j * j) / h) * 0.7)) | 0;
            t.shade(X, y - j, moss, 0.35 + (j / h) * 0.5);
            if (s && j % 2) t.shade(X, y - j + 1, moss, 0.6);
          }
      }
    }
    if (rnd() > 0.985) {
      t.rect(x, y - 5, 1, 5, moss[2]);
      t.rect(x - 1, y - 7, 3, 2, 'ffe27a');
      t.rect(x, y - 6, 1, 1, 'ff8a4c');
    }
  }
  for (let i = 0; i < 34; i++) {
    const x = (rnd() * lv.pw) | 0;
    let y = 0;
    while (y < H && t.d[(y * lv.pw + x) * 4 + 3]) y++;
    if (y > 90 || y < 8) continue;
    const l = (8 + rnd() * 34) | 0;
    for (let j = 0; j < l; j++) {
      t.shade(x + Math.sin(j / 5 + i) * 1.4, y + j, moss, 0.62 - j / 90);
      if (j % 5 < 2) t.shade(x + 1 + Math.sin(j / 5 + i) * 1.4, y + j, moss, 0.85);
    }
  }
  socketDraw(t, ...lv.socket, red, '14282b', 'ffd24a');
  lift(t, lv.exit[0], lv.exit[1], con, '1b4a4c', 'fff2b0');
  const lamps = [
    [52, 48],
    [330, 32],
    [432, 46],
    [520, 46],
  ];
  for (const [x, y] of lamps) {
    t.rect(x, 8, 1, y - 16, con[1]);
    t.box(x - 7, y - 9, 15, 7, 3, red, -0.2, -0.5);
    t.rect(x - 4, y - 2, 9, 3, 'fff6c0');
  }
  const G1 = glow(80, 70, 'ffd48a', 1.3, 8),
    C1 = cone(110, 90, 14, 'ffe0a0', 0.7),
    H1 = glow(20, 16, 'ffcf70', 1.9),
    sunL = beam(300, H, 170, 120, 130, 190, 'fff3c0', 0.85),
    gg = glow(20, 20, 'b8ff9a', 1.6),
    rr = glow(18, 18, 'ff7a4c', 1.6);
  const ray = [
    beam(220, H, 120, 30, 18, 54, 'fff1b0', 0.5),
    beam(220, H, 150, 96, 10, 34, 'fff1b0', 0.42),
    beam(220, H, 170, 160, 22, 60, 'e8ffd0', 0.4),
  ];
  const wd = common({
    lv,
    vig: ['#0c2b2b', 0.9],
    ink: '#12302f',
    hi: '#fff2b0',
    on: '#d8ff8a',
    off: '#3a6865',
    stop: '#ff6a3c',
    tiles: t.can(),
    gateImg: gateImg(36, red, '#ffd24a', '#1c2426'),
    bat: recolor(BAT, { k: '#1c2426', m: '#f6efd0', c: '#ffd23c', w: '#fffbd8', s: '#ee8a2a' }),
    sprites: sprites(
      [
        '.....y......',
        '....oo......',
        '..oooooooo..',
        '.ollllllbbo.',
        'olllllllbbbo',
        'olbwwwwwwwso',
        'obbwwkkwkkso',
        'obbwwkkwkkso',
        '.obbwwwwwso.',
        '..oooooooo..',
        '.ggggggggg..',
        '..obbbbsso..',
      ],
      {
        y: '#ffe05a',
        o: '#30181d',
        l: '#ff9a68',
        b: '#ee5a36',
        s: '#a83428',
        w: '#fff6dc',
        k: '#17383a',
        g: '#ffd24a',
      },
      '#84312e',
      '#30181d',
    ),
    ghostSprites: ['#55c4cc', '#ffcf3e', '#ffffff'].map((c) =>
      sprites(
        [
          '.....a......',
          '....aa......',
          '..aaaaaaaa..',
          '.aaaaaaaaaa.',
          'aaaaaaaaaaaa',
          'aaakkkkkkkaa',
          'aaakaakaakaa',
          'aaakaakaakaa',
          '.aakkkkkkka.',
          '..aaaaaaaa..',
          '.aaaaaaaaa..',
          '..aaaaaaaa..',
        ],
        { a: c, k: '#1b4a4c' },
        c,
        c,
      ),
    ),
    eyeG: glow(16, 14, 'fff0c0', 1.5),
    batG: glow(38, 34, 'ffd24a', 1.5),
    batH: glow(15, 15, 'ffc030', 1.8),
    back(x, lay, cam, time) {
      lay(L0, 0.1);
      x.fillStyle = '#2f6f68';
      for (let i = 0; i < 5; i++) {
        const bx = ((time * 0.22 + i * 41 + i * i * 9) % 520) - 60,
          by = 34 + i * 5 + Math.sin(time / 40 + i) * 5,
          f = ((time / 9 + i) | 0) & 1;
        x.fillRect(bx | 0, by | 0, 1, 1);
        x.fillRect((bx | 0) - 1, (by | 0) - f, 1, 1);
        x.fillRect((bx | 0) + 1, (by | 0) - f, 1, 1);
      }
      lay(L1, 0.32);
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.4;
      x.drawImage(ray[2], (110 - cam * 0.3) | 0, 0);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      lay(L2, 0.62);
    },
    props() {},
    ambient(x, vw) {
      x.fillStyle = '#a3bdb0';
      x.fillRect(0, 0, vw, H);
    },
    lights(time, s) {
      const o = [{ g: sunL, x: 178, y: H / 2, a: 0.8 }];
      lamps.forEach(([x, y], i) =>
        o.push({ x, y, a: 0.92 + 0.08 * Math.sin(time / 13 + i * 2), g: G1, c: C1, h: H1, ha: 0.6 }),
      );
      o.push({
        g: s.gate > 0.2 ? gg : rr,
        x: lv.gate[0] - 4,
        y: lv.gate[1] + 8,
        a: 0.8,
        h: s.gate > 0.2 ? gg : rr,
        ha: 0.4,
      });
      return o;
    },
    emit(x, cam, time, s) {
      for (const [lx, y] of lamps) {
        x.fillStyle = '#fff6c0';
        x.fillRect(lx - 4 - cam, y - 2, 9, 3);
      }
      this.emitCommon(x, cam, time, s);
    },
    front(x, cam, time, s, vw) {
      x.globalCompositeOperation = 'lighter';
      ray.forEach((r, i) => {
        x.globalAlpha = 0.55 + 0.2 * Math.sin(time / 90 + i * 2);
        x.drawImage(r, (60 + i * 26 - cam * 0.9) | 0, 0);
      });
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 46; i++) {
        const px =
            ((((i * 61 + time * 0.13 * (1 + (i % 3)) - cam * 0.8) % (vw + 30)) + vw + 30) % (vw + 30)) -
            15,
          py = (i * 43 + time * 0.05 * (1 + (i % 2)) + Math.sin(time / 50 + i) * 9) % 200;
        x.fillStyle = i % 5 ? '#fff6c8' : '#ffe27a';
        x.fillRect(px | 0, py | 0, i % 9 ? 1 : 2, 1);
      }
      x.drawImage(this.fg, -Math.round(cam * 1.35), 0);
    },
  });
  const f = new Pix(900, H),
    dk = ramp('0a2628 0f3230 174238 1f5540');
  for (const [X, n, y0] of [
    [-6, 9, 216],
    [372, 7, 216],
    [640, 9, 216],
    [880, 8, 216],
  ])
    for (let i = 0; i < n; i++) {
      const an = -1.57 + (i - n / 2) * 0.27,
        l = 30 + rnd() * 24;
      for (let j = 0; j < l; j++) {
        const x = X + Math.cos(an) * j + (i - n / 2) * j * j * 0.004,
          y = y0 + Math.sin(an) * j + j * j * 0.007;
        f.shade(x, y, dk, 0.5);
        if (j > 7)
          for (let q = 1; q < (l - j) * 0.22 + 1; q++) {
            f.shade(x - q, y + q * 0.6, dk, 0.3);
            f.shade(x + q, y + q * 0.6, dk, 0.55);
          }
      }
    }
  wd.fg = f.can();
  return wd;
}

// ================= 3. Foundry: plum dark, molten light from below =================
function world3(lv) {
  const heat = ramp('150a1e 26102e 40163d 681f45 9b2f42 d14f36 f58332 ffc05a ffeeb0'),
    ir = ramp('0d0714 180c20 28132f 3f1d3f 5e2c4a 8a4552 bf6c58 f0a56c ffdba0'),
    bone = ramp('1b1022 3b2440 6a4a5e a08080 d2bba6 f8ecd2');
  const lw = (p) => Math.ceil(W + (lv.pw - W) * p) + 260,
    rnd = rng(3);
  const a = new Pix(lw(0.1), H);
  a.fill(
    0,
    0,
    a.w,
    H,
    heat,
    (u, v, x, y) => 0.1 + v * v * 0.5 + Math.max(0, 0.62 - Math.hypot((x - 262) * 0.8, y - 150) / 170),
  );
  for (let i = 0; i < 14; i++) {
    const x = i * 50 - 18,
      w = (14 + rnd() * 20) | 0,
      h = (60 + rnd() * 90) | 0;
    a.fill(x, H - h, w, h, heat, (u, v, X, Y) => 0.16 + (Y / H) * 0.2 + (u > 0.9 || u < 0.06 ? 0.08 : 0));
    if (i % 3 == 0) a.fill(x + 4, H - h - 28, 6, 28, heat, () => 0.2);
    for (let y = H - h + 10; y < H - 30; y += 14) if (rnd() > 0.4) a.rect(x + 4, y, 3, 4, heat[6]);
  }
  const L0 = a.can();
  // crucible, tilted, with its pour
  const b = new Pix(lw(0.3), H),
    cx = 268;
  b.fill(cx - 70, 0, 8, 120, ir, (u) => 0.16 + u * 0.25);
  b.fill(cx + 62, 0, 8, 120, ir, (u) => 0.38 - u * 0.25);
  b.fill(cx - 86, 16, 172, 12, ir, (u, v) => 0.42 - v * 0.3);
  for (let i = 0; i < 14; i++) b.line(cx - 84 + i * 12, 17, cx - 78 + i * 12, 27, ir[1]);
  for (let y = 0; y < 62; y++) {
    const h = 46 - y * 0.2 - Math.max(0, y - 44) ** 2 * 0.09;
    for (let i = -h; i < h; i++) {
      const u = i / h;
      b.shade(
        cx + i + -y * 0.12,
        46 + y,
        ir,
        0.2 +
          Math.max(0, -u * 0.3) +
          (y / 62) * 0.34 +
          (y % 20 < 2 ? 0.16 : 0) +
          (Math.abs(u) > 0.93 ? 0.12 : 0),
      );
    }
  }
  b.fill(cx - 50, 42, 100, 6, ir, (u, v) => 0.66 - v * 0.4);
  b.fill(cx - 44, 42, 88, 3, heat, (u) => 0.95 - Math.abs(u - 0.4) * 0.5);
  b.box(cx - 64, 44, 18, 9, 2, ir, 0, -0.3, 0.8);
  b.ball(cx + 57, 72, 9, 9, ir, -0.5, 0.3, 0.9);
  b.ball(cx - 63, 72, 9, 9, ir, 0.5, 0.3, 0.9);
  for (const x of [20, 120, 430, 540]) {
    b.fill(x, 0, 14, H, ir, (u, v) => 0.12 + v * 0.25 + (u > 0.85 ? 0.22 * v + 0.08 : 0));
    for (let y = 10; y < H; y += 22) {
      b.line(x + 2, y, x + 11, y + 18, ir[3]);
      b.line(x + 11, y, x + 2, y + 18, ir[2]);
    }
  }
  const L1 = b.can();
  // unfinished robots on the overhead line
  const husk = (k) => {
    const p = new Pix(34, 78);
    p.rect(16, 0, 2, 20, ir[4]);
    p.rect(11, 18, 12, 3, ir[5]);
    p.box(7, 21, 20, 17, k % 2 ? 3 : 7, ir, 0.1, 0.9, 0.62);
    p.rect(10, 27, 14, 6, ir[0]);
    if (k !== 2) {
      p.rect(12, 29, 2, 2, k === 1 ? [116, 224, 230] : ir[4]);
      p.rect(20, 29, 2, 2, ir[4]);
    }
    p.rect(14, 38, 6, 3, ir[1]);
    p.box(8, 41, 18, 20, 3, ir, 0.1, 0.9, 0.66);
    p.rect(12, 46, 10, 1, ir[1]);
    p.rect(12, 49, 10, 1, ir[1]);
    if (k !== 1) p.cyl(4, 43, 4, 20, ir, 0.7, 0.7);
    p.cyl(26, 43, 4, k ? 14 : 22, ir, 0.7, 0.75);
    p.cyl(10, 61, 5, k === 2 ? 6 : 13, ir, 0.6, 0.8);
    p.cyl(19, 61, 5, 13, ir, 0.6, 0.8);
    return p.can();
  };
  const hs = [husk(0), husk(1), husk(2), husk(3)];
  const c = new Pix(lw(0.55), H);
  c.fill(0, 12, c.w, 6, ir, (u, v) => 0.5 - v * 0.4);
  for (let x = 0; x < c.w; x += 12) c.rect(x, 14, 2, 2, ir[0]);
  const L2 = c.can();
  const t = new Pix(lv.pw, H);
  t.fill(336, 24, 220, 132, ir, (u, v, x, y) => {
    const q = (x - 372) % 40;
    if (x > 372 && q > 6 && q < 34 && y > 50 && y < 98 && y - 50 > Math.abs(q - 20) * 0.6) return null;
    return (
      0.17 + v * 0.12 - (y % 10 < 1 ? 0.1 : 0) - ((x + (((y / 10) | 0) % 2) * 10) % 20 < 1 ? 0.1 : 0)
    );
  });
  paintTiles(t, lv, {
    ramp: ir,
    seed: 31,
    f: (x, y, u, d, l, r, m, n) => {
      let v;
      if (u === 0) v = 0.84;
      else if (u === 1) v = 0.55;
      else {
        v = 0.3 - Math.min(m, 20) * 0.013 + (n - 0.5) * 0.07;
        const by = y % 8,
          bx = (x + (((y / 8) | 0) % 2) * 8) % 16;
        if (by === 0 || bx === 0) v -= 0.13;
        if (by === 1) v += 0.05;
        if (d === 0) v = 0.72;
        else if (d === 1) v = 0.44;
        if (Math.min(l, r) === 0) v = 0.6;
      }
      return v;
    },
  });
  // platforms hang from chains
  for (const [left, y, w] of lv.platforms.slice(1, -1))
    for (const x of [left + 4, left + w - 5])
      for (let j = 12; j < y; j += 4) {
        t.rect(x, j, 1, 3, ir[4]);
        t.rect(x + 1, j + 1, 1, 2, ir[2]);
      }
  for (const [x, y, w] of lv.platforms.slice(1, -1)) {
    t.fill(x, y, w, 12, ir, (u, v, X, Y) =>
      v < 0.09 ? 0.95 : v < 0.2 ? 0.7 : (X - x) % 12 < 1 ? 0.2 : 0.42 - v * 0.1 + (v > 0.85 ? 0.3 : 0),
    );
    for (let i = 0; i < w - 6; i += 8)
      for (let j = 0; j < 4; j++) t.rect(x + 3 + i + j, y + 4 + j, 3, 1, [208, 120, 60]);
  }
  for (let i = 0; i < 3; i++) t.cable(24 + i * 9, 12, 110 + i * 30, 12, 18 + i * 7, ir[2], 2);
  t.cable(288, 96, 372, 30, 8, ir[2], 2);
  socketDraw(t, ...lv.socket, ir, '0d0714', '74e0e6');
  lift(t, lv.exit[0], lv.exit[1], ir, '1b2440', 'bff7f4');
  const lamps = [
    [62, 52],
    [318, 72],
    [432, 50],
    [506, 50],
  ];
  for (const [x, y] of lamps) {
    t.rect(x, 12, 1, y - 20, ir[3]);
    t.box(x - 7, y - 9, 15, 7, 2, ir, -0.2, -0.5, 1);
    t.rect(x - 4, y - 2, 9, 3, 'd8fffb');
  }
  const G1 = glow(72, 66, '7fdfe6', 1.3, 8),
    C1 = cone(100, 100, 14, '8ff0ee', 0.75),
    H1 = glow(22, 18, '58ced8', 1.8),
    B1 = cone(84, 96, 14, '3fb8c4', 0.4, 6),
    pg = glow(120, 130, 'ff7a30', 1.2, 8),
    ph = glow(46, 40, 'ff6a20', 1.6),
    gg = glow(22, 22, '8ff5e0', 1.6),
    rr = glow(22, 22, 'ff4a48', 1.6);
  const amb = (() => {
    const p = new Pix(8, H);
    const r = ramp('554463 6d4a66 945460 d06c50 ff9050 ffb868');
    p.fill(0, 0, 8, H, r, (u, v) => v * v * 1.05);
    const [C, X] = mk(576, H);
    for (let i = 0; i < 576; i += 8) X.drawImage(p.can(), i, 0);
    return C;
  })();
  const strip = (() => {
    const o = [];
    for (let f = 0; f < 8; f++) {
      const p = new Pix(64, 24),
        A = (f / 8) * Math.PI * 2;
      for (let y = 0; y < 24; y++)
        for (let x = 0; x < 64; x++) {
          const u = (x / 64) * Math.PI * 2,
            v =
              0.72 + 0.2 * Math.sin(u * 2 + y * 0.5 + A) + 0.16 * Math.sin(u * 3 - y * 0.8 - A) - y / 60;
          p.shade(x, y, heat, y < 1 ? 1 : v);
        }
      o.push(p.can());
    }
    return o;
  })();
  const wd = common({
    lv,
    vig: ['#0d0512', 1.4],
    ink: '#180c20',
    hi: '#c8fbf6',
    on: '#8ff5e0',
    off: '#3f1d3f',
    stop: '#ff4a48',
    tiles: t.can(),
    gateImg: gateImg(36, ir, '#f58332', '#150a1e'),
    bat: recolor(BAT, { k: '#150a1e', m: '#d2bba6', c: '#4fd8de', w: '#e8fffb', s: '#2586a0' }),
    sprites: sprites(
      [
        '.........a..',
        '.........o..',
        '.oooooooooo.',
        'ollllllllbbo',
        'olbbbbbbbbso',
        'olbkkkkkkkso',
        'obbkkkeeeeko',
        'obbkkkeeeeko',
        '.obbbbbbbso.',
        'rrrrrrrrro..',
        '..obbbbsso..',
        '..osssssso..',
      ],
      {
        a: '#74e0e6',
        o: '#120a18',
        l: '#ffffff',
        b: '#efe2cc',
        s: '#a08080',
        k: '#28132f',
        e: '#8ff8f4',
        r: '#e63d52',
      },
      '#a08080',
      '#3b2440',
    ),
    ghostSprites: ['#74e0e6', '#ffc05a', '#ff6f8a'].map((c) =>
      sprites(
        [
          '.........a..',
          '.........a..',
          '.aaaaaaaaaa.',
          'aaaaaaaaaaaa',
          'aaaaaaaaaaaa',
          'aaakkkkkkkaa',
          'aaakkkaaaaka',
          'aaakkkaaaaka',
          '.aaaaaaaaaa.',
          'aaaaaaaaaa..',
          '..aaaaaaaa..',
          '..aaaaaaaa..',
        ],
        { a: c, k: '#40163d' },
        c,
        c,
      ),
    ),
    eyeG: glow(28, 20, '8ff0f0', 1.5),
    batG: glow(40, 36, '66e4ea', 1.4),
    batH: glow(17, 17, '3fc4d0', 1.8),
    back(x, lay, cam, time, s, vw) {
      lay(L0, 0.1);
      const px = 268 - Math.round(cam * 0.3);
      const n = Math.ceil(lw(0.55) / 72);
      x.globalAlpha = 1;
      lay(L1, 0.3);
      // the pour, seen behind the platforms
      for (let y = 50; y < H; y++) {
        const w = 4 + Math.sin(y * 0.21 - time * 0.35) * 1.2 + (y > 180 ? (y - 180) * 0.4 : 0),
          xx = px - 60 - Math.min(7, (y - 50) * 0.35);
        x.fillStyle = ((y * 3 - time * 4) >> 3) % 5 === 0 ? '#fff6cc' : '#ffc05a';
        x.fillRect((xx - w / 2) | 0, y, w | 0, 1);
        x.fillStyle = '#f58332';
        x.fillRect(((xx - w / 2) | 0) - 1, y, 1, 1);
        x.fillRect((xx + w / 2) | 0, y, 1, 1);
      }
      x.globalCompositeOperation = 'lighter';
      x.globalAlpha = 0.6;
      x.drawImage(ph, px - 113, 30);
      x.drawImage(ph, px - 113, 150);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'source-over';
      lay(L2, 0.55);
      for (let i = -1; i < n; i++) {
        const o = (time * 0.16) % 72;
        x.drawImage(
          hs[(((i - Math.floor((time * 0.16) / 72)) % 4) + 4) % 4],
          Math.round(i * 72 + o - cam * 0.55),
          16,
        );
      }
    },
    props() {},
    ambient(x, vw) {
      x.drawImage(amb, 0, 0);
    },
    lights(time, s) {
      const o = [{ g: pg, x: 208 + this.cx * 0.7, y: 170, a: 0.75 + 0.1 * Math.sin(time / 7) }];
      lamps.forEach(([x, y], i) => {
        const f = i === 1 && Math.sin(time / 4) * Math.sin(time / 37) > 0.6 ? 0.4 : 1;
        o.push({ x, y, a: f, g: G1, c: C1, h: H1, ha: 0.7, b: B1, ba: 0.5 });
      });
      o.push({
        g: s.gate > 0.2 ? gg : rr,
        x: lv.gate[0] - 4,
        y: lv.gate[1] + 8,
        a: 0.8,
        h: s.gate > 0.2 ? gg : rr,
        ha: 0.4,
      });
      return o;
    },
    cx: 0,
    emit(x, cam, time, s, R) {
      this.cx = cam;
      for (const [lx, y] of lamps) {
        x.fillStyle = '#d8fffb';
        x.fillRect(lx - 4 - cam, y - 2, 9, 3);
      }
      this.emitCommon(x, cam, time, s);
      const im = strip[((time / 7) | 0) % 8];
      x.save();
      x.beginPath();
      x.rect(lv.platforms[0][2] - cam, 190, lv.platforms[2][0] - lv.platforms[0][2], 26);
      x.clip();
      for (let i = 0; i < 4; i++) x.drawImage(im, 96 + i * 64 - cam - (((time * 0.1) % 64) | 0), 196);
      x.restore();
    },
    front(x, cam, time, s, vw) {
      for (let i = 0; i < 54; i++) {
        const l = (time * (0.35 + (i % 5) * 0.12) + i * 41) % 210,
          px =
            ((((i * 59 + Math.sin(l / 22 + i) * 10 - cam * 0.9) % (vw + 30)) + vw + 30) % (vw + 30)) - 15,
          y = 206 - l;
        x.fillStyle = l < 70 ? '#ffeeb0' : l < 130 ? '#f58332' : '#9b2f42';
        x.fillRect(px | 0, y | 0, 1, i % 4 ? 1 : 2);
      }
      x.drawImage(this.fg, -Math.round(cam * 1.35), 0);
    },
  });
  const f = new Pix(900, H);
  f.fill(-6, 0, 15, H, ir, (u) => 0.06 + (u > 0.9 ? 0.28 : 0));
  for (let y = 4; y < H; y += 20) f.line(-6, y, 8, y + 14, ir[2], 2);
  f.cable(0, 0, 300, 0, 17, ir[0], 4);
  f.fill(590, 0, 18, H, ir, (u) => 0.06 + (u < 0.08 ? 0.3 : 0));
  for (let j = 0; j < 46; j += 6) {
    f.rect(470, j, 3, 5, ir[0]);
    f.rect(472, j + 2, 3, 5, ir[1]);
  }
  wd.fg = f.can();
  return wd;
}
// ---------- renderer ----------
// The two outdoor rooms share latticework and atmospheric depth.
function skyline(lv, night) {
  const sky = ramp(
    night
      ? '090f25 182552 25416c 2c6790 469db3 7adad4 ccfff3'
      : '351644 71365b b54e5b e47556 f7ad63 ffd98a fff5cb',
  );
  const steel = ramp(
    night
      ? '050c20 0e1b3a 1c335a 265482 3f819a 6ac2d0 b5f8ed'
      : '1a0f25 331933 502342 75344a 965154 ef8c5f ffd08a',
  );
  const rnd = rng(night ? 144 : 91),
    bg = new Pix(W, H),
    city = new Pix(W, H),
    t = new Pix(W, H);
  const sx = night ? 266 : 119,
    sy = night ? 54 : 65;
  bg.fill(0, 0, W, H, sky, (u, v, x, y) =>
    Math.min(0.99, 0.06 + v * 0.86 + 0.25 * Math.exp(-Math.hypot(x - sx, y - sy) / 72)),
  );
  if (night) {
    for (let i = 0; i < 160; i++) bg.set(rnd() * W, rnd() * 116, sky[3 + ((rnd() * 4) | 0)]);
    for (let x = 0; x < W; x++) {
      const y = 48 + Math.sin(x * 0.018) * 18 + Math.cos(x * 0.072) * 3;
      for (let j = 0; j < 52; j++)
        bg.shade(x, y - j, sky, 0.16 + (1 - j / 52) * (0.48 + Math.sin(x * 0.24) * 0.06));
    }
  }
  const radius = night ? 23 : 57;
  for (let x = -radius - 4; x <= radius + 4; x++)
    for (let y = -radius - 4; y <= radius + 4; y++) {
      const d = Math.hypot(x, y);
      if (d <= radius)
        bg.shade(
          sx + x,
          sy + y,
          sky,
          night ? 0.97 - rnd() * 0.09 : d > radius - 3 ? 1 : 0.025 + (0.4 * (y / radius + 1) ** 2) / 4,
        );
      else if (!night && d < radius + 2 + rnd() * 2) bg.shade(sx + x, sy + y, sky, 0.92 - rnd() * 0.2);
    }
  for (let band = 0; band < 3; band++) {
    for (let i = 0; i < 35; i++) {
      const x = (rnd() * W) | 0,
        w = (6 + rnd() * 20) | 0,
        h = (28 + rnd() * 96 - band * 21) | 0;
      const col = steel[3 - band];
      city.rect(x, H - h, w, h, col);
      city.rect(x, H - h, 2, h, steel[4 - band]);
      if (i % 3 === 0) city.rect(x + 5, H - h - 18, 1, 20, col);
      for (let y = H - h + 4; y < H; y += 5)
        for (let j = 3; j < w - 1; j += 4) if (rnd() < 0.19) city.rect(x + j, y, 2, 2, sky[4 + (i % 3)]);
    }
  }
  for (const [x, top] of night
    ? [
        [18, 48],
        [222, 68],
        [364, 38],
      ]
    : [
        [22, 37],
        [293, 61],
        [372, 23],
      ]) {
    city.rect(x, top, 3, H, steel[1]);
    city.rect(x + 14, top, 3, H, steel[1]);
    for (let j = top; j < H; j += 13) {
      city.line(x + 2, j, x + 14, j + 13, steel[1], 2);
      city.line(x + 14, j, x + 2, j + 13, steel[1], 2);
    }
    city.rect(x - 6, top, 29, 3, steel[2]);
    city.rect(x + 7, top - 18, 2, 18, steel[1]);
    city.rect(x + 7, top - 20, 2, 2, 'ff734c');
    city.cable(x, top, x + 146, top - 28, 41, steel[1]);
    city.cable(x - 52, top - 18, x + 6, top, 12, steel[1]);
  }
  if (night) {
    // Receiver dish tilted toward the moving beacon.
    for (let i = -45; i <= 45; i++) {
      const y = 104 - i * i * 0.014 + i * 0.54;
      city.line(91 + i, y, 91 + i, y + 7, steel[2]);
      city.rect(91 + i, y, 1, 2, steel[5]);
    }
    city.line(46, 51, 106, 58, steel[2]);
    city.line(136, 99, 106, 58, steel[2]);
    city.line(91, 104, 106, 58, steel[2], 3);
    city.ball(106, 58, 4, 4, steel);
    city.cyl(80, 105, 18, 90, steel, 0.4, 0.49);
    city.ball(89, 110, 10, 10, steel);
  } else {
    // Docked freight airship.
    city.ball(238, 51, 59, 18, steel, -0.45, -0.65, 0.75);
    city.box(203, 58, 60, 19, 4, steel, 0, -0.4, 0.5);
    for (let i = 0; i < 6; i++) city.rect(211 + i * 8, 66, 4, 3, sky[i % 2 ? 3 : 5]);
    for (let i = -15; i < 16; i++) city.rect(272, 51 + i, 26 - Math.abs(i), 1, steel[2]);
    for (const x of [211, 250]) city.line(x, 76, x + 30, 172, steel[1]);
  }
  const far = bg.can(),
    mid = city.can();
  paintTiles(t, lv, {
    ramp: steel,
    seed: 79,
    f: (x, y, u, d, l, r, m, n) =>
      u === 0
        ? 1
        : u === 1
          ? 0.76
          : u === 2
            ? 0.18
            : d === 0
              ? 0.4
              : 0.44 -
                Math.min(12, m) * 0.028 +
                (y % 8 === 0 ? -0.13 : 0) +
                (x % 22 === 2 ? 0.14 : 0) +
                n * 0.05,
  });
  for (const [left, y, width] of lv.platforms) {
    for (let i = left + 4; i < left + width - 2; i += 11) t.rect(i, y + 4, 2, 2, steel[4]);
    if (night) for (let i = left; i < left + width; i++) t.rect(i, y - 1, 1, 1 + rnd() * 3, sky[6]);
    for (let i = left + 7; i < left + width - 6; i += 36) t.cyl(i, y + 12, 5, H - y, steel, 0.7, 0.53);
  }
  socketDraw(t, ...lv.socket, steel, steel[0], sky[6]);
  lift(t, ...lv.exit, steel, steel[0], sky[6]);
  const body = [
    '.....a......',
    '.....o......',
    '.oooooooooo.',
    'olllllllllbo',
    'olkkkkkkkkbo',
    'olkkkkeekebo',
    'olkkkkeekebo',
    'obkkkkkkkkso',
    '.oooooooooo.',
    '..olbbbbso..',
    '..obbaabso..',
    '..osssssso..',
  ];
  const color = night ? '#ff8860' : '#7affe0';
  const pal = {
    a: color,
    o: '#160f24',
    l: '#fff5dc',
    b: night ? '#ffb055' : '#b8fbef',
    s: '#916581',
    k: '#212138',
    e: '#b5ffe9',
  };
  const lamp = glow(70, 70, night ? '84f6ff' : 'ff9856', 1.9),
    shine = glow(20, 20, 'ff9966', 1.2);
  return common({
    lv,
    vig: ['#090824', 1.1],
    ink: '#121127',
    hi: '#fff0be',
    tiles: t.can(),
    gateImg: gateImg(36, steel, color, '#0f0b20'),
    bat: recolor(BAT, { k: '#140920', m: '#b0ebff', c: '#ffe963', w: '#fffcec', s: '#dc7032' }),
    sprites: sprites(body, pal, pal.b, pal.o),
    ghostSprites: [sprites(body, { ...pal, b: '#4affe0', l: '#17d4f2' }, '#6afcfc', pal.o)],
    eyeG: shine,
    batG: glow(40, 36, 'ffda60'),
    batH: glow(18, 18, 'ffc745'),
    back(x, lay, cam, time) {
      lay(far, 0);
      for (let i = 0; i < 16; i++) {
        x.fillStyle = night ? '#9feeff20' : '#ffd98a65';
        x.fillRect(Math.floor((time * 0.12 + i * 139) % 484) - 100, 15 + i * 8, 30 + i * 3, 1 + (i % 3));
      }
      lay(mid, 0);
      if (night) {
        x.globalCompositeOperation = 'lighter';
        x.globalAlpha = 0.42 + 0.33 * Math.sin(time / 18);
        x.drawImage(shine, 86, 38);
        x.globalAlpha = 1;
        x.globalCompositeOperation = 'source-over';
      }
    },
    ambient(x) {
      x.fillStyle = night ? '#b0c9ff' : '#ffd4c6';
      x.fillRect(0, 0, W, H);
    },
    lights() {
      return [
        { g: lamp, x: sx, y: sy, a: 0.5 },
        { g: lamp, x: lv.exit[0], y: lv.exit[1] - 36, a: 0.5 },
      ];
    },
    emit(x, cam, time, s) {
      this.emitCommon(x, cam, time, s);
    },
    front(x, cam, time) {
      for (let i = 0; i < 85; i++) {
        const y = (i * 57 + time * (0.16 + (i % 5) * 0.08)) % 216;
        const px = (i * 83 + time * 0.24 + 10 * Math.sin(time * 0.014 + i)) % 384;
        x.fillStyle = night ? '#d5faffba' : '#ffe8ae';
        x.fillRect(px | 0, night ? y | 0 : 215 - (y | 0), i % 5 ? 1 : 2, 1);
      }
    },
  });
}

function common(world) {
  const { lv } = world;
  world.emitCommon = (x, cam, time, s) => {
    if (s.plug) x.drawImage(world.bat, lv.socket[0] - 4, lv.socket[1] - 5);
    x.fillStyle = s.gate ? '#90ffd3' : '#ff6648';
    x.fillRect(lv.exit[0] - 5, lv.exit[1] - 41, 10, 3);
    if (s.gate) {
      x.fillStyle = '#79ffe541';
      x.fillRect(lv.exit[0] - 10, lv.exit[1] - 36, 20, 36);
      x.fillStyle = '#bbfff2';
      for (let i = 0; i < 5; i++)
        x.fillRect(lv.exit[0] - 4 + i * 2, lv.exit[1] - 24 + Math.abs(i - 2) * 2, 2, 3);
    }
  };
  return world;
}

function devices(x, lv, time, s) {
  const rect = (color, ...r) => {
    x.fillStyle = color;
    x.fillRect(...r);
  };
  if (lv.switch) {
    const [a, b] = lv.switch,
      lit = s.switched ? '#87ffd9' : '#ff674c';
    rect('#091324', a - 7, b - 4, 15, 4);
    rect('#758995', a - 6, b - 4, 13, 1);
    for (let i = 0; i < 10; i++)
      rect('#232136', a + (s.switched ? 1 : -1) * (i >> 1) - 1, b - 4 - i, 4, 1);
    const h = a + (s.switched ? 4 : -4);
    rect('#161221', h - 4, b - 17, 9, 8);
    rect(lit, h - 3, b - 16, 7, 6);
    rect('#fff5c5', h - 2, b - 15, 4, 1);
    const [l, y, len] = lv.laser;
    for (const edge of [y - 4, y - len - 3]) {
      rect('#130c19', l - 6, edge, 13, 5);
      rect(lit, l - 4, edge + 1, 9, 2);
    }
    if (!s.switched) {
      rect('#ff284341', l - 5, y - len, 11, len);
      rect('#f92341', l - 2, y - len, 5, len);
      rect('#ffe9bb', l, y - len, 1, len);
      for (let i = 0; i < 9; i++)
        rect('#fff6d4', l - 4 + ((i * 17) % 9), y - (((i * 41 + time * 0.8) % len) | 0), 1, 2);
    }
  }
  if (lv.spring) {
    const [a, b] = lv.spring;
    rect('#0a1320', a - 10, b - 5, 21, 5);
    for (let j = 0; j < 5; j++) rect('#60ebeb', a - 8 + j * 4, b - 4, 2, 3);
    rect('#cbffff', a - 9, b - 6, 19, 2);
    for (let k = 0; k < 2; k++)
      for (let j = -3; j <= 3; j++)
        rect('#78ffff', a + j, b - 12 + Math.abs(j) - k * 5 - (((time / 18) % 2) | 0), 1, 2);
  }
  if (!s.plug) {
    const [a, b] = lv.socket;
    rect('#ffde86', a - 4, b - 6, 8, 1);
    rect('#ffde86', a - 4, b + 4, 8, 1);
    for (const dx of [-4, 3]) rect('#ffde86', a + dx, b - 5, 1, 10);
  }
}

class Renderer {
  constructor(cv, world, vw = W) {
    this.cv = cv;
    cv.width = vw;
    cv.height = H;
    this.vw = vw;
    this.x = cv.getContext('2d');
    this.w = world;
    [this.wc, this.wx] = mk(vw, H);
    [this.mc, this.mx] = mk(vw, H);
    [this.lc, this.lx] = mk(vw, H);
  }
  draw(s, ghosts, time) {
    const { x, wx, w, vw } = this,
      cam = 0;
    x.globalCompositeOperation = 'source-over';
    x.globalAlpha = 1;
    const lay = (c, p, yy = 0) => x.drawImage(c, -Math.round(cam * p), yy);
    w.back(x, lay, cam, time, s, vw);
    wx.globalCompositeOperation = 'source-over';
    wx.clearRect(0, 0, vw, H);
    wx.drawImage(w.tiles, -cam, 0);
    this.gate(wx, cam, s);
    // light map
    const lx = this.lx;
    lx.globalCompositeOperation = 'source-over';
    w.ambient(lx, vw, time);
    lx.globalCompositeOperation = 'lighter';
    const li = w.lights(time, s);
    const put = (g, cx, cy, a = 1) => {
      lx.globalAlpha = a;
      lx.drawImage(g, Math.round(cx - cam - g.width / 2), Math.round(cy - g.height / 2));
    };
    for (const l of li) {
      put(l.g, l.x, l.y, l.a);
      if (l.c) {
        lx.globalAlpha = l.a;
        lx.drawImage(l.c, Math.round(l.x - cam - l.c.width / 2), l.y);
      }
    }
    put(w.eyeG, s.x + 4 + s.f * 5, s.y + 5, 0.9);
    put(
      w.batG,
      s.carry ? s.x + 4 : s.bx,
      s.carry ? s.y - 4 : s.by - 5,
      0.85 + 0.15 * Math.sin(time / 14),
    );
    lx.globalAlpha = 1;
    const mx = this.mx;
    mx.globalCompositeOperation = 'copy';
    mx.drawImage(this.wc, 0, 0);
    wx.globalCompositeOperation = 'multiply';
    wx.drawImage(this.lc, 0, 0);
    wx.globalCompositeOperation = 'destination-in';
    wx.drawImage(this.mc, 0, 0);
    x.drawImage(this.wc, 0, 0);
    // emissive pass
    w.emit && w.emit(x, cam, time, s, this);
    x.globalCompositeOperation = 'lighter';
    for (const l of li)
      if (l.h) {
        x.globalAlpha = l.a * (l.ha || 0.55);
        x.drawImage(l.h, Math.round(l.x - cam - l.h.width / 2), Math.round(l.y - l.h.height / 2));
        if (l.b) {
          x.globalAlpha = l.a * (l.ba || 0.3);
          x.drawImage(l.b, Math.round(l.x - cam - l.b.width / 2), l.y);
        }
      }
    x.globalAlpha = 0.5 + 0.1 * Math.sin(time / 14);
    x.drawImage(
      w.batH,
      Math.round((s.carry ? s.x + 4 : s.bx) - cam - w.batH.width / 2),
      Math.round((s.carry ? s.y - 4 : s.by - 5) - w.batH.height / 2),
    );
    x.globalAlpha = 1;
    x.globalCompositeOperation = 'source-over';
    w.front(x, cam, time, s, vw, this);
    x.drawImage(this.vig || (this.vig = this.mkVig(w.vig)), 0, 0);
    devices(x, w.lv, time, s);
    for (const g of ghosts) {
      this.bot(x, 0, g, time, w.ghostSprites[0], 0.68);
      if (g.carry) this.battery(x, g.x + 4, g.y, 0.6);
    }
    if (s.loose) this.battery(x, s.bx, s.by, 1);
    this.bot(x, 0, s, time, w.sprites, s.dead ? 0.45 : 1);
    if (s.carry) this.battery(x, s.x + 4, s.y, 1);
    if (s.hint) this.hint(x, s.x + 4, s.y - (s.carry ? 15 : 6), time);
  }
  hint(x, cx, cy, t) {
    cx |= 0;
    cy = (cy + Math.sin(t / 12) * 1.5) | 0;
    x.fillStyle = this.w.ink;
    x.fillRect(cx - 6, cy - 10, 13, 11);
    x.fillStyle = this.w.hi;
    x.fillRect(cx - 5, cy - 9, 11, 9);
    x.fillStyle = this.w.ink;
    [
      [0, 0, 5, 1],
      [0, 1, 1, 5],
      [0, 3, 4, 1],
      [0, 6, 5, 1],
    ].forEach((r) => x.fillRect(cx - 2 + r[0], cy - 8 + r[1], r[2], r[3]));
    x.fillStyle = this.w.hi;
    x.fillRect(cx - 1, cy, 3, 2);
    x.fillRect(cx, cy + 2, 1, 1);
  }
  mkVig(v) {
    const p = new Pix(this.vw, H),
      c = hx(v[0]);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < this.vw; x++) {
        const a = Math.max(0, Math.hypot((x / this.vw - 0.5) * 1.7, (y / H - 0.5) * 1.5) - 0.78) * v[1];
        const q = Math.round((a + (bay(x, y) - 0.5) * 0.12) * 7) / 7;
        if (q > 0) p.set(x, y, c, Math.min(1, q) * 255);
      }
    return p.can();
  }
  battery(x, cx, b, a) {
    x.globalAlpha = a;
    x.drawImage(this.w.bat, Math.round(cx - 4), Math.round(b - 10));
    x.globalAlpha = 1;
  }
  bot(x, cam, s, t, sp, a) {
    x.globalAlpha = a;
    const cx = Math.round(s.x + 4 - cam),
      fy = Math.round(s.y + BH),
      run = s.gr && Math.abs(s.vx) > 0.2,
      ph = ((s.ph / 5) | 0) & 3;
    const bob = run ? ph & 1 : !s.gr ? 0 : ((t / 34) | 0) & 1 && 1,
      im = s.f > 0 ? sp.r : sp.l,
      air = !s.gr;
    const lg = (dx, dy, h) => {
      x.fillStyle = sp.leg;
      x.fillRect(cx + dx, fy - dy - h, 2, h);
      x.fillStyle = sp.foot;
      x.fillRect(cx + dx - (s.f < 0 ? 1 : 0), fy - dy - 1, 3, 1);
    };
    if (air) {
      lg(-3, s.vy < 0 ? 0 : 1, 3);
      lg(2, s.vy < 0 ? 1 : 0, 3);
    } else if (run) {
      const q = [
          [-4, 0],
          [-2, 1],
          [1, 0],
          [-1, 1],
        ],
        r = q[ph],
        r2 = q[(ph + 2) & 3];
      lg(r[0], r[1], 3);
      lg(r2[0] + 1, r2[1], 3);
    } else {
      lg(-3, 0, 3);
      lg(1, 0, 3);
    }
    x.drawImage(im, cx - (im.width >> 1), fy - 2 - im.height + (bob ? 1 : 0) - (air ? 1 : 0));
    x.globalAlpha = 1;
  }
  gate(x, cam, s) {
    const G = this.w.lv.gate,
      o = Math.round(G[2] * s.gate);
    x.save();
    x.beginPath();
    x.rect(G[0] - 6 - cam, G[1], 24, G[2]);
    x.clip();
    x.drawImage(this.w.gateImg, G[0] - 3 - cam, G[1] - o);
    x.restore();
  }
}

function sprite(frame, mask, face, lv) {
  const [bx, by] = frame.plugged ? [lv.socket[0], lv.socket[1] + 5] : lv.cell;
  return {
    ...frame,
    x: frame.x - 4,
    y: frame.y - BH,
    gr: frame.grounded,
    vx: (mask & 2) - (mask & 1) * 2,
    ph: frame.tick * 2,
    f: face,
    carry: frame.carrying,
    plug: frame.plugged,
    gate: Number(frame.open),
    bx,
    by,
  };
}

/** @param {HTMLCanvasElement} canvas @param {number} level @param {import('./sim').Room} room */
export function createScene(canvas, level, room) {
  const g = new Uint8Array(W * H);
  for (const [left, y, w] of room.platforms) {
    const height = left === 0 || (level !== 0 && left + w === W) ? H - y : 12;
    for (let row = y; row < y + height; row++) g.fill(1, row * W + left, row * W + left + w);
  }
  const lv = {
    ...room,
    pw: W,
    g,
    socket: [room.socket[0], room.socket[1] - 12],
    gate: [room.exit[0] - 6, room.exit[1] - 36, 36],
  };
  const world =
    level === 0
      ? world1(lv)
      : level === 1
        ? world2(lv)
        : level === 2
          ? world3(lv)
          : skyline(lv, level === 3);
  const renderer = new Renderer(canvas, world);
  /** @param {import('./sim').Frame} frame @param {number} mask @param {number} face
   * @param {number} time @param {boolean} hint @param {import('./sim').Frame | undefined} ghost */
  return function draw(frame, mask, face, time, hint, ghost) {
    const player = sprite(frame, mask, face, lv);
    renderer.draw({ ...player, hint }, ghost ? [sprite(ghost, 0, 1, lv)] : [], time);
  };
}
