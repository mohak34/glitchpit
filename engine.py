"""Host-only binding. Each thread has one game; every replay starts with reset."""

import ctypes
import json
from collections.abc import Iterable
from itertools import groupby
from pathlib import Path

from pit import Room, State

ROOT = Path(__file__).parent
_lib = ctypes.CDLL(str(ROOT / "target/release/libglitchpit.so"))
_lib.describe.restype = _lib.observe.restype = ctypes.c_char_p
_lib.step.restype = None
VERSION: int = _lib.version()


def reset(level: int, fault: int = 0) -> Room:
    if not _lib.reset(level, fault):
        raise ValueError("invalid level/fault pair")
    return json.loads(_lib.describe())


def state() -> State:
    return json.loads(_lib.observe())


def step(mask: int, ticks: int = 1) -> State:
    for _ in range(ticks):
        _lib.step(mask)
    return state()


def replay(level: int, fault: int, inputs: Iterable[int]) -> list[State]:
    reset(level, fault)
    return [state(), *(step(mask) for mask in inputs)]


def pack(inputs: Iterable[int]) -> list[list[int]]:
    return [[mask, len(list(group))] for mask, group in groupby(inputs)]
