"""The only interface available to a Glitchpit playtester. All time is in input ticks."""

import json
import sys
from typing import NoReturn, TypedDict

LEFT, RIGHT, JUMP, USE, REWIND = 1, 2, 4, 8, 16
LIMIT = 900
BUDGET = 12000


class Room(TypedDict):
    name: str
    platforms: list[list[int]]
    cell: list[int]
    socket: list[int]
    exit: list[int]
    switch: list[int] | None
    laser: list[int] | None
    spring: list[int] | None


class State(TypedDict):
    tick: int
    history: int
    x: int
    y: int
    vy: int
    grounded: bool
    loose: bool
    carrying: bool
    plugged: bool
    switched: bool
    open: bool
    dead: bool
    won: bool


def _exchange(*args: object) -> dict:
    print(json.dumps(args), flush=True)
    return json.loads(sys.stdin.readline())


room: Room
remaining: int = BUDGET


def reset() -> State:
    """Start a new attempt on this case. Costs one tick of the total budget."""
    global room, remaining
    response = _exchange("reset")
    room, remaining = response["room"], response["remaining"]
    return response["state"]


def step(mask: int, ticks: int = 1) -> State:
    """Apply the same button mask for 1..60 ticks and observe the last frame."""
    global remaining
    response = _exchange("step", mask, ticks)
    remaining = response["remaining"]
    return response["state"]


def submit(rule: str | None) -> NoReturn:
    """Report a rule broken during the current attempt, or abstain with None."""
    print(json.dumps(["submit", rule]), flush=True)
    raise SystemExit
