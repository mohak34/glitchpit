import {
  LIMIT,
  Sim,
  VERSION,
  pack,
  unpack,
  type Frame,
  type Point,
  type Report,
  type Room,
  type Tape,
} from './sim';
import { asset } from './assets';

export const rooms = ['Pump hall', 'Greenhouse', 'Foundry', 'Relay peak', 'Eclipse dock'];
export const tips = [
  'Use the glowing battery, jump to the square socket and use it again. Reach the exit on the right.',
  'Flip the red lever first. Take the battery across the two gaps to power the exit.',
  'Walk onto the spring. Keep moving right in the air to land on the hanging platform.',
  'Bring the battery back to the left. Jump over the spring to reach the socket, then cross to the lever.',
  'Flip the switch, spring up to the battery and drop to the socket. Jump from the right edge to reach the exit.',
];
export const faults = [
  [
    'Two batteries',
    'Pick up the battery and rewind through the pickup.',
    'The battery is both loose and carried.',
  ],
  [
    'Sticky gate',
    'Plug in the battery, release Use, then unplug it.',
    'The gate stays open for one tick after losing power.',
  ],
  [
    'Heavy hands',
    'Bring the battery back to the switch before using it.',
    'The switch ignores Use while the robot is carrying a battery.',
  ],
  [
    'Insulated',
    'Leave the laser on. Carry the battery into the beam.',
    'The robot survives laser contact while carrying the battery.',
  ],
  [
    'Wrong direction',
    'Jump onto the spring while moving left.',
    'A leftward landing fails to launch the robot.',
  ],
  [
    'Second wind',
    'Carry the battery. Jump again exactly at the top of a jump.',
    'A new jump at zero vertical speed works in midair.',
  ],
  [
    'Stored energy',
    'Walk onto the spring, then rewind past the launch.',
    'Rewind keeps the spring velocity instead of restoring it.',
  ],
  [
    'Missed pickup',
    'Press Use on the exact frame you land beside the battery.',
    'The battery ignores a pickup on the landing frame.',
  ],
  [
    'Spare parts',
    'Carry the battery into the active laser, then rewind.',
    'Restoring the robot after death leaves a second battery behind.',
  ],
  [
    'Late power',
    'Turn off the laser. Plug in the battery as you land at the socket.',
    'The gate stays closed for one tick when power arrives from a jump.',
  ],
] as const;

export const modes = ['Play', 'Glitch hunt', 'Replays', 'Leaderboard'] as const;
export type Mode = (typeof modes)[number];
export const controls = [
  { label: 'Left', key: 'A', bit: 1, icon: 'left' },
  { label: 'Right', key: 'D', bit: 2, icon: 'right' },
  { label: 'Jump', key: 'Space', bit: 4, icon: 'up' },
  { label: 'Use', key: 'E', bit: 8, icon: 'plug' },
  { label: 'Rewind', key: 'R', bit: 16, icon: 'rewind' },
] as const;
export const keys: Record<string, number> = {
  ArrowLeft: 1,
  KeyA: 1,
  ArrowRight: 2,
  KeyD: 2,
  ArrowUp: 4,
  KeyW: 4,
  Space: 4,
  KeyE: 8,
  KeyR: 16,
};
export const seconds = (n: number) => (n / 60).toFixed(2);
export const index = (n: number) => String(n + 1).padStart(2, '0');
export interface Recording {
  name: string;
  tape: Tape;
  claim?: string;
  steps?: number;
}
const fields = [
  'x',
  'y',
  'vy',
  'grounded',
  'loose',
  'carrying',
  'plugged',
  'switched',
  'open',
  'dead',
  'won',
  'history',
] as const;
export function differences(a: Frame, b: Frame) {
  return fields.filter((field) => a[field] !== b[field]);
}
function near(f: Frame, point: Point | null) {
  return point && Math.max(Math.abs(f.x - point[0]), Math.abs(f.y - point[1])) <= 13;
}
function objective(room: Room, f: Frame) {
  if (f.dead) return 'Hold rewind to recover';
  if (f.won) return 'Exit reached';
  if (near(f, room.switch) && !f.switched) return 'Use the switch';
  if (!f.switched && room.switch && room.switch[0] < room.cell[0]) return 'Turn off the laser';
  if (f.loose) return near(f, room.cell) ? 'Use to pick up the battery' : 'Pick up the battery';
  if (f.carrying && near(f, room.socket)) return 'Use to plug it in';
  if (room.switch && !f.switched && room.switch[0] < room.socket[0]) return 'Turn off the laser';
  if (f.carrying) return 'Take the battery to the socket';
  return f.open ? 'Reach the exit' : 'Turn off the laser';
}

type Sound = 'cell' | 'jump' | 'power' | 'switch' | 'rewind' | 'dead' | 'win';
export class Game {
  sim: Sim;
  reference: Sim;
  report: Report;
  mode = $state<Mode>('Play');
  level = $state(0);
  fault = $state(0);
  room = $state.raw<Room>()!;
  frame = $state.raw<Frame>()!;
  clean = $state.raw<Frame>()!;
  mask = $state(0);
  facing = 1;
  paused = $state(false);
  begun = $state(false);
  slow = $state(false);
  stepping = $state(false);
  sound = $state(true);
  hint = $state(false);
  found = $state(false);
  expired = $derived(this.mode === 'Glitch hunt' && !this.found && this.frame.tick >= LIMIT);
  replaying = $state(false);
  speed = $state(1);
  selected = $state(0);
  compare = $state(-1);
  tapes = $state.raw<Recording[]>([]);
  trace = $state.raw<Frame[]>([]);
  original = $state.raw<Frame[]>([]);
  ghost = $state.raw<Frame[]>([]);
  showGhost = $state(false);
  inputs = $state.raw<number[]>([]);
  best = $state<Record<string, Tape>>({});
  recording = $derived(this.tapes[this.selected]);
  agent = $derived(this.tapes.find((t) => t.claim));
  target = $derived(this.agent ? unpack(this.agent.tape).length : 0);
  objective = $derived(objective(this.room, this.frame));
  interact = $derived(
    !!(
      near(this.frame, this.room.switch) ||
      (this.frame.loose && near(this.frame, this.room.cell)) ||
      (!this.frame.loose && near(this.frame, this.room.socket))
    ),
  );
  atEnd = $derived(this.found || this.expired || this.frame.won);
  private sounds = new Map<Sound, HTMLAudioElement>();
  storageError = $state(false);

  constructor(module: WebAssembly.Module, report: Report) {
    this.sim = new Sim(module);
    this.reference = new Sim(module);
    this.report = report;
    if (report.version !== VERSION || report.exits.length !== 5 || report.gold.length !== 10)
      throw new Error('Incompatible results');
    for (const tape of [...report.exits, ...report.gold]) unpack(tape);
    for (const run of report.runs) for (const c of run.cases) if (c.replay) unpack(c.replay);
    try {
      this.sound = localStorage.getItem('pit-sound') !== 'off';
      const saved: Record<string, Tape> = JSON.parse(localStorage.getItem('pit-best-v1') || '{}');
      for (const [key, tape] of Object.entries(saved)) {
        if (key !== `${tape.level}:${tape.fault}`) continue;
        const frames = this.sim.replay(tape);
        const clean = this.reference.replay({ ...tape, fault: 0 });
        const end = frames.length - 1;
        if (tape.fault ? differences(frames[end], clean[end]).length : frames[end].won)
          this.best[key] = tape;
      }
    } catch {
      this.storageError = true;
    }
    this.start('Play', 0, 0);
  }

  play(name: Sound) {
    if (!this.sound) return;
    let audio = this.sounds.get(name);
    if (!audio) {
      audio = new Audio(asset(`/sfx/${name}.mp3`));
      audio.volume = 0.22;
      this.sounds.set(name, audio);
    }
    audio.currentTime = 0;
    void audio.play().catch(() => {});
  }
  toggleSound() {
    this.sound = !this.sound;
    if (this.sound) this.play('switch');
    else for (const audio of this.sounds.values()) audio.pause();
    try {
      localStorage.setItem('pit-sound', this.sound ? 'on' : 'off');
    } catch {
      this.storageError = true;
    }
  }

  recordings(level: number, fault: number): Recording[] {
    const mine = this.best[`${level}:${fault}`];
    const list: Recording[] = [];
    if (fault) {
      for (const run of this.report.runs) {
        const c = run.cases.find((c) => c.fault === fault);
        if (c?.score === 1 && c.replay && c.claim)
          list.push({ name: run.name, tape: c.replay, claim: c.claim, steps: c.steps });
      }
      list.sort((a, b) => unpack(a.tape).length - unpack(b.tape).length);
      list.push({ name: 'Reference solution', tape: this.report.gold[fault - 1] });
    } else list.push({ name: 'Exit route', tape: this.report.exits[level] });
    if (mine) list.push({ name: 'Personal best', tape: mine });
    return list;
  }

  start(mode: Mode, level = this.level, fault = this.fault, name?: string) {
    this.paused =
      this.replaying =
      this.begun =
      this.found =
      this.hint =
      this.showGhost =
      this.stepping =
        false;
    this.mode = mode;
    if (mode === 'Leaderboard') return;
    this.level = level;
    this.fault = mode === 'Play' ? 0 : mode === 'Glitch hunt' && !fault ? level * 2 + 1 : fault;
    this.tapes = this.recordings(level, this.fault);
    this.room = this.sim.reset(level, this.fault);
    this.reference.reset(level);
    this.frame = this.clean = this.sim.state();
    this.mask = 0;
    this.facing = 1;
    this.inputs = [];
    this.trace = this.original = this.ghost = [];
    this.compare = -1;
    this.selected = Math.max(
      0,
      this.tapes.findIndex((t) => t.name === name),
    );
    if (mode === 'Replays') this.select(this.selected);
    else this.setGhost(0);
  }
  reset() {
    const { showGhost, hint, stepping } = this;
    this.start(this.mode);
    this.showGhost = showGhost;
    this.hint = hint;
    this.stepping = stepping;
  }
  select(i: number) {
    this.replaying = false;
    this.selected = i;
    const tape = this.tapes[i].tape;
    this.inputs = unpack(tape);
    this.trace = this.sim.replay(tape);
    this.original = this.reference.replay({ ...tape, fault: 0 });
    this.setGhost(-1);
    this.seek(0);
  }
  setGhost(i: number) {
    this.compare = i;
    if (i < 0) this.ghost = this.original;
    else {
      this.ghost = this.reference.replay(this.tapes[i].tape);
      this.reference.reset(this.level);
    }
  }
  seek(i: number) {
    i = Math.min(this.inputs.length, Math.max(0, i));
    this.frame = this.trace[i];
    this.clean = this.original[i];
    this.mask = this.inputs[i - 1] ?? 0;
    this.facing = 1;
    for (let j = i - 1; j >= 0; j--) {
      const dir = this.inputs[j] & 3;
      if (dir === 1 || dir === 2) {
        this.facing = dir === 1 ? -1 : 1;
        break;
      }
    }
  }
  toggleReplay() {
    if (this.frame.tick === this.inputs.length) this.seek(0);
    this.replaying = !this.replaying;
  }
  save() {
    if (this.frame.tick > LIMIT) return;
    const key = `${this.level}:${this.fault}`;
    if (this.best[key] && unpack(this.best[key]).length <= this.inputs.length) return;
    this.best[key] = pack(this.level, this.fault, this.inputs);
    try {
      localStorage.setItem('pit-best-v1', JSON.stringify(this.best));
    } catch {
      this.storageError = true;
    }
  }
  tick(mask: number) {
    if (this.mode === 'Replays') {
      if (this.replaying) {
        this.seek(this.frame.tick + 1);
        if (this.frame.tick === this.inputs.length) this.replaying = false;
      }
      return;
    }
    if (this.mode === 'Leaderboard' || this.paused || this.atEnd) return;
    if ((!this.begun && !mask) || (this.frame.dead && !(mask & 16))) return;
    this.begun = true;
    const prev = this.frame;
    const old = this.mask;
    this.mask = mask;
    if ((mask & 3) === 1) this.facing = -1;
    if ((mask & 3) === 2) this.facing = 1;
    if (this.inputs.length < LIMIT) this.inputs.push(mask);
    const f = (this.frame = this.sim.step(mask));
    if (this.fault) {
      this.clean = this.reference.step(mask);
      this.found = !!differences(f, this.clean).length;
    }
    if (this.found || f.won) {
      this.play('win');
      if (this.found || !this.fault) this.save();
    } else if (mask & 16) {
      if (!(old & 16)) this.play('rewind');
    } else if (f.dead) this.play('dead');
    else if (f.open !== prev.open) this.play('power');
    else if (f.carrying !== prev.carrying) this.play('cell');
    else if (f.switched !== prev.switched) this.play('switch');
    else if (f.vy === -15 || (prev.grounded && f.vy === -10)) this.play('jump');
  }
}
