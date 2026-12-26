import unittest

import engine
from fixtures import SOLUTIONS
from pit import REWIND, RIGHT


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
