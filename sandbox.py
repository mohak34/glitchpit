"""Run one Glitchpit submission under Bubblewrap on unprivileged Ubuntu Linux."""

import math
import os
import select
import stat
import subprocess
from collections.abc import Callable
from contextlib import ExitStack
from pathlib import Path
from time import monotonic

type Handler = Callable[[bytes], bytes | None]

_LINE = 4096
_OUTPUT = 4 * 1024 * 1024
_PYTHON = "/usr/bin/python3.12"
_BOOTSTRAP = """
import resource, runpy, sys
for limit, value in (
    (resource.RLIMIT_NPROC, 0),
    (resource.RLIMIT_AS, 128 * 1024 * 1024),
    (resource.RLIMIT_CPU, 12),
    (resource.RLIMIT_NOFILE, 32),
    (resource.RLIMIT_CORE, 0),
    (resource.RLIMIT_FSIZE, 0),
):
    resource.setrlimit(limit, (value, value))
sys.path.insert(0, "/app")
runpy.run_path("/app/submission.py", run_name="__main__")
"""


class SandboxError(Exception):
    """The sandbox failed or the submission did not complete the protocol."""


def _launch(submission: Path, client: Path) -> subprocess.Popen[bytes]:
    arch = os.uname().machine
    loader = {
        "aarch64": "/lib/ld-linux-aarch64.so.1",
        "x86_64": "/lib64/ld-linux-x86-64.so.2",
    }.get(arch)
    if not loader or os.getuid() == 0 or os.geteuid() == 0:
        raise SandboxError("requires unprivileged Linux on aarch64 or x86_64")

    args = [
        "/usr/bin/bwrap",
        "--unshare-all",
        "--unshare-user",
        "--disable-userns",
        "--cap-drop",
        "ALL",
        "--new-session",
        "--die-with-parent",
        "--clearenv",
        "--hostname",
        "sandbox",
        "--chdir",
        "/app",
    ]
    libraries = ("libc.so.6", "libm.so.6", "libz.so.1", "libexpat.so.1")
    paths = [f"/lib/{arch}-linux-gnu/{lib}" for lib in libraries]
    for path in (_PYTHON, "/usr/lib/python3.12", loader, *paths):
        args.extend(("--ro-bind", path, path))

    with ExitStack() as files:
        fds: list[int] = []
        for source, name in ((submission, "submission.py"), (client, "pit.py")):
            fd = os.open(source, os.O_PATH | os.O_NOFOLLOW)
            files.callback(os.close, fd)
            if not stat.S_ISREG(os.fstat(fd).st_mode):
                raise SandboxError(f"{name} must be a regular file")
            fds.append(fd)
            args.extend(("--ro-bind-fd", str(fd), f"/app/{name}"))
        args.extend(("--remount-ro", "/", "--", _PYTHON, "-ISBu", "-c", _BOOTSTRAP))
        return subprocess.Popen(
            args,
            env={},
            pass_fds=fds,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        )


def _wait(fd: int, event: int, deadline: float) -> None:
    remaining = deadline - monotonic()
    poll = select.poll()
    poll.register(fd, event)
    if remaining <= 0 or not poll.poll(math.ceil(remaining * 1000)):
        raise SandboxError("sandbox timed out")


def _exchange(
    process: subprocess.Popen[bytes], handle: Handler, deadline: float
) -> None:
    assert process.stdout is not None and process.stdin is not None
    reader, writer = process.stdout.fileno(), process.stdin.fileno()
    os.set_blocking(reader, False)
    os.set_blocking(writer, False)
    pending = b""
    total = 0
    while True:
        _wait(reader, select.POLLIN, deadline)
        chunk = os.read(reader, _LINE + 1 - len(pending))
        if not chunk:
            raise SandboxError("sandbox exited or closed stdout before completion")
        total += len(chunk)
        if total > _OUTPUT:
            raise SandboxError("sandbox output limit exceeded")
        lines = (pending + chunk).split(b"\n")
        pending = lines.pop()
        if len(pending) > _LINE:
            raise SandboxError("request exceeds 4096 bytes")
        for line in lines:
            if monotonic() >= deadline:
                raise SandboxError("sandbox timed out")
            reply = handle(line)
            if reply is None:
                return
            data = memoryview(reply + b"\n")
            while data:
                _wait(writer, select.POLLOUT, deadline)
                data = data[os.write(writer, data) :]


def run(
    submission: Path, client: Path, handle: Handler, *, timeout: float = 12.0
) -> None:
    """Serve requests until handle returns None. The trusted handler must not block."""
    if not math.isfinite(timeout) or timeout <= 0:
        raise SandboxError("timeout must be finite and positive")
    deadline = monotonic() + timeout
    try:
        with _launch(submission, client) as process:
            try:
                _exchange(process, handle, deadline)
                if monotonic() >= deadline:
                    raise SandboxError("sandbox timed out")
                if status := process.poll():
                    raise SandboxError(f"sandbox exited with status {status}")
            finally:
                process.kill()
    except SandboxError:
        raise
    except Exception as exc:
        raise SandboxError("sandbox run failed") from exc
