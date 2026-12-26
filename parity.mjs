import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim, pack, unpack } from './web/src/lib/sim.ts';

const sim = new Sim(new WebAssembly.Module(readFileSync('web/static/sim.wasm')));
const cases = JSON.parse(readFileSync(0, 'utf8'));
let count = 0;
for (const { tape, room, frames } of cases) {
  assert.deepEqual(sim.reset(tape.level, tape.fault), room);
  assert.deepEqual(pack(tape.level, tape.fault, unpack(tape)), tape);
  assert.deepEqual(sim.replay(tape), frames);
  count += frames.length;
}
for (const inputs of [[[0, 901]], [[32, 1]], [[1, 0]], [[1, 1.5]], [[false, 1]]]) {
  assert.throws(() => unpack({ ...cases[0].tape, inputs }));
}
console.log(`${count} identical native/WASM frames across ${cases.length} traces`);
