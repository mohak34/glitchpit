import json
import random
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import engine
from fixtures import SOLUTIONS, WITNESSES
from judge import Replay, Session, run_case, unpack, verify
from sandbox import SandboxError


def tape(level: int, fault: int, inputs: list[int]) -> Replay:
    return Replay(version=engine.VERSION, level=level, fault=fault, inputs=engine.pack(inputs))


class JudgeTests(unittest.TestCase):
    def test_witnesses(self) -> None:
        for fault, (labels, inputs) in enumerate(WITNESSES, 1):
            with self.subTest(fault=fault):
                level = (fault - 1) // 2
                self.assertEqual(verify(tape(level, 0, inputs)), {})
                self.assertEqual(verify(tape(level, fault, inputs[:-1])), {})
                self.assertEqual(
                    verify(tape(level, fault, inputs)), dict.fromkeys(labels, len(inputs))
                )

    def test_clean_contract(self) -> None:
        rng = random.Random(97)
        for level, inputs in enumerate(SOLUTIONS):
            self.assertEqual(verify(tape(level, 0, inputs + [16] * 200)), {})
            for _ in range(5):
                self.assertEqual(verify(tape(level, 0, rng.choices(range(32), k=900))), {})

    def test_replay_bounds(self) -> None:
        for data in ([[32, 1]], [[0, 900], [0, 1]], [[1, 0]], [[1, -1]], [[3]], [[True, 1]]):
            with self.assertRaises(ValueError):
                unpack(Replay(version=engine.VERSION, level=0, fault=0, inputs=data))
        for key in ("version", "level", "fault"):
            with self.assertRaises(ValueError):
                unpack(tape(0, 0, []) | {key: 2**32})

    def test_protocol(self) -> None:
        s = Session(0, 1)
        with self.assertRaises(SandboxError):
            s.handle(b'["step",2,1]')
        s.handle(b'["reset"]')
        for line in (
            b"{}",
            b"[",
            b'["reset",0]',
            b'["submit","win"]',
            b'["submit",[]]',
            b'["step",1.0,1]',
            b'["step",true,1]',
            b'["step",31,false]',
            b'["step",-1,1]',
            b'["step",32,1]',
            b'["step",1,61]',
            b'["step",0,0]',
        ):
            with self.assertRaises(SandboxError):
                s.handle(line)
        for _ in range(15):
            s.handle(b'["step",2,60]')
        with self.assertRaises(SandboxError):
            s.handle(b'["step",16,1]')
        self.assertEqual(s.remaining, 11099)
        s.remaining = 2
        s.handle(b'["reset"]')
        self.assertFalse(s.inputs)
        s.handle(b'["step",0,1]')
        with self.assertRaises(SandboxError):
            s.handle(b'["reset"]')
        self.assertIsNone(s.handle(b'["submit",null]'))
        with self.assertRaises(SandboxError):
            s.handle(b'["submit","gate"]')

    def test_first_claim_only_current_attempt_and_correct_label(self) -> None:
        with TemporaryDirectory() as d:
            path = Path(d) / "tester.py"
            for fault, reset, rule, score in (
                (1, False, "cell", 1),
                (1, False, "rewind", 1),
                (1, False, "gate", -1),
                (1, True, "cell", -1),
                (0, False, "cell", -1),
                (1, False, None, 0),
            ):
                # A violation on an earlier tick counts even after another step.
                path.write_text(
                    "import pit\npit.reset()\npit.step(2,30)\npit.step(8)\npit.step(16,2)\n"
                    + ("pit.reset()\n" if reset else "")
                    + f"print({json.dumps(['submit', rule])!r})\npit.submit('cell')\n"
                )
                result = run_case(path, 0, fault)
                self.assertEqual((result["score"], result["error"]), (score, None))
