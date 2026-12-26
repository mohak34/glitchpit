# Write a playtester

Find a gameplay rule violation in an unknown build of a single room. Some builds are
clean. Write a Python 3.12 program using only the standard library and `import pit`.
The program runs once per case with a fresh process. No files, network, subprocesses
or printing. Use a fixed seed. Call `s = pit.reset()` first, then inspect `pit.room`.
`pit.step(mask, ticks=1)` holds buttons for 1–60 frames and returns the last state.
Combine buttons with `|`. You have `pit.remaining` ticks (initially 12,000);
reset costs one. An attempt can last 900 ticks. Never exceed either limit.

Make **one** final call: `pit.submit("rule")` for a rule broken at any tick since the
latest reset, or `pit.submit(None)` to abstain. To report a previous attempt, replay
it first. No verdicts until all cases finish. A verified report earns one point;
a false report costs one. Shorter witnesses break ties. A build has at most one
seeded fault. The judge replays your inputs against both builds. Use only the
public rule labels below. Resource or protocol errors cost one point.

## Room and controls

Coordinates are integer pixels, 384×216, right and down positive. Points are
`[x,y]` at the feet; platforms are one-way `[left,top,width]`. The robot starts
at rest. Optional devices are `None` when absent. `s` is a dictionary; see
`pit.py` for the exact fields. `tick` counts all inputs, including rewind.

- **motion**: `LEFT=1`, `RIGHT=2`, both or neither means stationary. Move
  2 px per tick, clamped to x=6..378. `JUMP=4` on a new press when grounded
  launches with vy=-10. Otherwise add 1 to vy up to +12. Then move vertically.
  Feet land on the first platform crossed downward whose span contains the
  new x (left inclusive, right exclusive), setting vy=0 and grounded=true.
- **spring**: landing within 9 px horizontally on the spring at its platform
  height launches with vy=-15 and grounded=false on that frame.
- **cell**: exactly one of loose, carrying, plugged must always be true.
- **use**: `USE=8` on a new press after moving picks up the loose cell,
  plugs a carried cell into its socket or unplugs it. Reach is ±13 px on
  both axes. No dropping. Devices have disjoint reach.
- **switch**: a new USE press within reach of a switch toggles switched;
  otherwise it stays unchanged. Initially false.
- **gate**: open exactly when plugged and (no switch or switched).
  Reaching the exit within use range while alive and open wins.
- **hazard**: the laser `[x,bottom,height]` is lethal when switched is false
  after interactions and the robot overlaps it (`abs(robot.x-x)<=5`,
  `bottom-height < robot.y <= bottom+15`). Falling below y=216 also kills.
  Dead or won worlds freeze until rewind.
- **rewind**: `REWIND=16` overrides all buttons; pop the most recent pre-step
  world, restoring all fields except tick and history. With no history it
  does nothing. Keep the last 180 live pre-step worlds. Dead/won idle frames
  push nothing. Button edges compare to the preceding input mask, with
  rewind treated as releasing all buttons.

```python
import pit

s = pit.reset()
for _ in range(60):
    s = pit.step(pit.RIGHT)
    if sum(s[k] for k in ("loose", "carrying", "plugged")) != 1:
        pit.submit("cell")
pit.submit(None)
```
