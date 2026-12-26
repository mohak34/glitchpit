export type Point = [number, number];
export interface Room {
  name: string;
  platforms: [number, number, number][];
  cell: Point;
  socket: Point;
  exit: Point;
  spring: Point | null;
  switch: Point | null;
  laser: [number, number, number] | null;
}
export interface Frame {
  tick: number;
  history: number;
  x: number;
  y: number;
  vy: number;
  grounded: boolean;
  loose: boolean;
  carrying: boolean;
  plugged: boolean;
  switched: boolean;
  open: boolean;
  dead: boolean;
  won: boolean;
}
export interface Tape {
  version: number;
  level: number;
  fault: number;
  inputs: [number, number][];
}
export interface Case {
  level: number;
  fault: number;
  steps: number;
  attempts: number;
  claim: string | null;
  error: string | null;
  replay: Tape | null;
  violations: Record<string, number>;
  score: number;
}
export interface Trial {
  name: string;
  baseline: boolean;
  sha256: string;
  cases: Case[];
  score: number;
  hits: number;
  false: number;
  errors: number;
  recall: number;
  precision: number | null;
  ticks: number;
  steps: number;
}
export interface Report {
  version: number;
  runs: Trial[];
  exits: Tape[];
  gold: Tape[];
}

interface Exports extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  version(): number;
  reset(level: number, fault: number): number;
  observe(): number;
  describe(): number;
  step(mask: number): void;
}

export const VERSION = 1;
export const LIMIT = 900;
export function unpack(tape: Tape): number[] {
  const { version, level, fault, inputs } = tape;
  if (
    version !== VERSION ||
    !Number.isInteger(level) ||
    level < 0 ||
    level >= 5 ||
    ![0, 2 * level + 1, 2 * level + 2].includes(fault) ||
    !Array.isArray(inputs)
  ) {
    throw new Error('Invalid replay header');
  }
  const keys: number[] = [];
  for (const pair of inputs) {
    if (
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every(Number.isInteger) ||
      pair[0] < 0 ||
      pair[0] > 31 ||
      pair[1] <= 0 ||
      pair[1] > LIMIT - keys.length
    ) {
      throw new Error('Invalid replay input');
    }
    for (let n = 0; n < pair[1]; n++) keys.push(pair[0]);
  }
  return keys;
}

export function pack(level: number, fault: number, keys: number[]): Tape {
  const inputs: Tape['inputs'] = [];
  for (const mask of keys) {
    const last = inputs.at(-1);
    if (last?.[0] === mask) last[1]++;
    else inputs.push([mask, 1]);
  }
  return { version: VERSION, level, fault, inputs };
}

export class Sim {
  private api: Exports;
  private decoder = new TextDecoder();

  constructor(module: WebAssembly.Module) {
    this.api = new WebAssembly.Instance(module).exports as Exports;
    if (this.api.version() !== VERSION) throw new Error('Engine version mismatch');
  }
  private read<T>(ptr: number): T {
    const view = new Uint8Array(this.api.memory.buffer, ptr);
    return JSON.parse(this.decoder.decode(view.subarray(0, view.indexOf(0))));
  }
  reset(level: number, fault = 0): Room {
    if (!this.api.reset(level, fault)) throw new Error('Invalid room');
    return this.read(this.api.describe());
  }
  state(): Frame {
    return this.read(this.api.observe());
  }
  step(mask: number): Frame {
    this.api.step(mask);
    return this.state();
  }
  replay(tape: Tape): Frame[] {
    const keys = unpack(tape);
    this.reset(tape.level, tape.fault);
    return [this.state(), ...keys.map((mask) => this.step(mask))];
  }
}
