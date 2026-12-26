import os
import socket
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from textwrap import dedent
from time import monotonic
from unittest.mock import patch

from sandbox import SandboxError, run


class SandboxTests(unittest.TestCase):
    def setUp(self) -> None:
        directory = TemporaryDirectory(dir=Path(__file__).parent)
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.submission = self.root / "candidate.py"
        self.client = self.root / "client.py"
        self.client.write_text("def ask():\n    print('ping')\n    return input()\n")

    def test_client_main_and_line_boundary(self) -> None:
        self.submission.write_text(
            dedent("""
            import pit
            if __name__ == "__main__":
                assert pit.ask() == "pong"
                print("x" * 4096)
                assert input() == ""
                print("done")
                while True: pass
        """)
        )
        received: list[bytes] = []

        def handle(line: bytes) -> bytes | None:
            received.append(line)
            return {b"ping": b"pong", b"x" * 4096: b""}.get(line)

        run(self.submission, self.client, handle)
        self.assertEqual(received, [b"ping", b"x" * 4096, b"done"])

    def test_isolation(self) -> None:
        marker = self.root / "private"
        marker.write_text("host only")
        with (
            socket.create_server(("127.0.0.1", 0)) as server,
            patch.dict(os.environ, {"HOST_ONLY": "host only"}),
        ):
            self.submission.write_text(
                dedent(f"""
                import os, socket
                from pathlib import Path
                assert not Path({str(marker)!r}).exists()
                assert set(os.listdir(".")) == {{"pit.py", "submission.py"}}
                assert "HOST_ONLY" not in os.environ
                assert not any(Path(p).exists() for p in ("/proc", "/home", "/etc"))
                assert all(os.statvfs(p).f_flag & os.ST_RDONLY for p in
                           ("/", "pit.py", "submission.py", "/usr/lib/python3.12"))
                with socket.socket() as s:
                    s.settimeout(0.2)
                    assert s.connect_ex({server.getsockname()!r}) != 0
                try:
                    os.fork()
                except BlockingIOError:
                    print("isolated")
            """)
            )
            received: list[bytes] = []
            run(self.submission, self.client, received.append)
            self.assertEqual(received, [b"isolated"])

    def test_invalid_output_and_exit(self) -> None:
        for program, error in (
            ("pass", "before completion"),
            ("raise SystemExit(7)", "before completion"),
            ("print('partial', end='')", "before completion"),
            ("print('x' * 4097, end='')", "4096"),
            ("print('x' * 4097)", "4096"),
            ("print(('x' * 4095 + '\\n') * 1025)", "output limit"),
        ):
            with (
                self.subTest(program=program),
                self.assertRaisesRegex(SandboxError, error),
            ):
                self.submission.write_text(program)
                run(self.submission, self.client, lambda _: b"")

    def test_timeout_reading_and_writing(self) -> None:
        received: list[bytes] = []

        def reply(line: bytes) -> bytes:
            received.append(line)
            return b"x" * 1_000_000

        for prefix in ("", "print('ping')"):
            program = f"import time\n{prefix}\ntime.sleep(10)"
            with self.subTest(program=program):
                self.submission.write_text(program)
                received.clear()
                start = monotonic()
                with self.assertRaisesRegex(SandboxError, "timed out"):
                    run(self.submission, self.client, reply, timeout=0.5)
                self.assertLess(monotonic() - start, 2)
                self.assertEqual(received, [b"ping"] if prefix else [])

    def test_handler_failure(self) -> None:
        self.submission.write_text("print('ping')\nwhile True: pass")

        def fail(_: bytes) -> None:
            raise RuntimeError("handler failed")

        with self.assertRaises(SandboxError) as failure:
            run(self.submission, self.client, fail)
        self.assertIsInstance(failure.exception.__cause__, RuntimeError)

    def test_refuse_symlink(self) -> None:
        self.submission.symlink_to(self.client)
        with self.assertRaisesRegex(SandboxError, "regular file"):
            run(self.submission, self.client, lambda _: None)
