import unittest

import engine
from pit import JUMP, LEFT, REWIND, RIGHT, USE


def route(*targets: int | str) -> list[int]:
    x = 28
    inputs: list[int] = []
    for mark in targets:
        if isinstance(mark, int):
            inputs.extend([RIGHT if mark > x else LEFT] * (abs(mark - x) // 2))
            x = mark
        else:
            inputs.extend({"u": USE, "j": JUMP, "r": REWIND, ".": 0}[c] for c in mark)
    return inputs


SOLUTIONS = [
    route(86, "u", 108, "j", 180, "u", 214, "j", 350),
    route(54, "u", 102, "u", 108, "j", 214, "j", 292, "u", 352),
    route(172, "u", 222, "u", 304, "u", 354),
    route(164, "u", 118, "........j", 56, "u", 264, "u", 354),
    route(68, "u", 190, "u", 270, "u", 298, "j", 352),
]


class EngineTests(unittest.TestCase):
    def test_clean_exits(self) -> None:
        for level, inputs in enumerate(SOLUTIONS):
            with self.subTest(level=level):
                frames = engine.replay(level, 0, inputs)
                self.assertTrue(frames[-1]["won"], frames[-1])
                self.assertLess(len(inputs), 400)

    def test_rewind(self) -> None:
        frames = engine.replay(0, 0, [RIGHT] * 20 + [0] * 180 + [REWIND] * 190)
        self.assertEqual(frames[-1]["tick"], 390)
        self.assertEqual(frames[-1]["history"], 0)
        self.assertEqual(frames[-1]["x"], frames[20]["x"])
