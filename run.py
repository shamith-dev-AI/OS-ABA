"""
ONE-CLICK LAUNCHER — Smart Restaurant Order Buffer Management System
=====================================================================

Open this file in VS Code and press the ▶ "Run Python File" button
(or run:  python run.py ).

It will:
  1. Check your Python version.
  2. Check every module the project needs, and install any that are missing.
  3. Check the project files are all present.
  4. Rebuild the dashboard if it is missing (only if Node.js is installed).
  5. Run a quick self-check of the semaphore / mutex engine.
  6. Find a free port, start the server and open the dashboard in your browser.

Press Ctrl+C in the terminal to stop.

Options:
  python run.py --test        also run the full stress test + scenario tests first
  python run.py --no-browser  start the server without opening a browser
"""
from __future__ import annotations

import importlib
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent


def _find_project_root() -> Path:
    """The folder holding backend/server.py: here, or up to 3 levels below
    (Windows 'Extract All' often creates  folder/folder/backend/...)."""
    if (HERE / "backend" / "server.py").is_file():
        return HERE
    for pattern in ("*/backend/server.py", "*/*/backend/server.py", "*/*/*/backend/server.py"):
        for hit in sorted(HERE.glob(pattern)):
            return hit.parent.parent
    return HERE


ROOT = _find_project_root()
BACKEND = ROOT / "backend"
STATIC = ROOT / "static"
FRONTEND = ROOT / "frontend"
MIN_PYTHON = (3, 9)
PREFERRED_PORT = int(os.environ.get("PORT", "8080"))

# Modules the project imports. All are in Python's standard library, so on a
# normal install nothing needs downloading. Third-party packages, if ever
# added, go in THIRD_PARTY as  "import_name": "pip-package-name".
STDLIB_MODULES = [
    "threading", "http.server", "json", "queue", "socket", "random",
    "mimetypes", "urllib.parse", "collections", "datetime", "webbrowser",
]
THIRD_PARTY: dict[str, str] = {}

REQUIRED_FILES = [
    BACKEND / "producer_consumer.py",
    BACKEND / "server.py",
    BACKEND / "test_scenarios.py",
]

# ---------------------------------------------------------------- output
# Never crash on consoles that can't print some characters (e.g. the VS Code
# "Output" panel used by the Code Runner extension on Windows).
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(errors="replace")
    except (AttributeError, ValueError):
        pass

_TTY = sys.stdout.isatty()
if os.name == "nt" and _TTY:
    os.system("")                      # enables colour codes in Windows terminals
if _TTY and os.environ.get("NO_COLOR") is None:
    GREEN, RED, YELLOW, BOLD, DIM, RESET = "\033[32m", "\033[31m", "\033[33m", "\033[1m", "\033[2m", "\033[0m"
else:                                  # Output panels don't render colour codes
    GREEN = RED = YELLOW = BOLD = DIM = RESET = ""

_enc = (getattr(sys.stdout, "encoding", None) or "").lower().replace("-", "")
TICK, CROSS = ("✔", "✘") if _enc in ("utf8", "utf16") else ("OK", "X")


def ok(msg: str) -> None:
    print(f"  {GREEN}{TICK}{RESET} {msg}", flush=True)


def warn(msg: str) -> None:
    print(f"  {YELLOW}!{RESET} {msg}", flush=True)


def fail(msg: str, hint: str = "") -> None:
    print(f"\n  {RED}{CROSS} {msg}{RESET}")
    if hint:
        print(f"    {hint}")
    print(flush=True)
    if sys.stdin.isatty():
        try:
            input("  Press Enter to close...")
        except EOFError:
            pass
    sys.exit(1)


def step(n: int, title: str) -> None:
    print(f"\n{BOLD}[{n}/6] {title}{RESET}", flush=True)


# ----------------------------------------------------------------- steps
def check_python() -> None:
    step(1, "Python version")
    v = sys.version_info
    if v < MIN_PYTHON:
        fail(f"Python {v.major}.{v.minor} found, but {MIN_PYTHON[0]}.{MIN_PYTHON[1]}+ is required.",
             "Install the latest Python from https://www.python.org/downloads/ "
             "(tick 'Add Python to PATH'), then in VS Code choose it with "
             "Ctrl+Shift+P → 'Python: Select Interpreter'.")
    ok(f"Python {v.major}.{v.minor}.{v.micro}  ({sys.executable})")


def pip_install(package: str) -> bool:
    cmd = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", package]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0 and "externally-managed" in (r.stderr + r.stdout):
            r = subprocess.run(cmd + ["--user", "--break-system-packages"], capture_output=True, text=True)
        return r.returncode == 0
    except OSError:
        return False


def check_dependencies() -> None:
    step(2, "Dependencies")
    missing_std = []
    for mod in STDLIB_MODULES:
        try:
            importlib.import_module(mod)
        except ImportError:
            missing_std.append(mod)
    if missing_std:
        fail(f"Your Python install is missing standard modules: {', '.join(missing_std)}",
             "Reinstall Python from https://www.python.org/downloads/ (the full installer).")
    ok(f"{len(STDLIB_MODULES)} standard-library modules available")

    for mod, pkg in THIRD_PARTY.items():
        try:
            importlib.import_module(mod)
            ok(f"{pkg} already installed")
        except ImportError:
            warn(f"{pkg} missing, installing...")
            if not pip_install(pkg):
                fail(f"Could not install {pkg}.", f"Try manually:  {sys.executable} -m pip install {pkg}")
            importlib.invalidate_caches()
            importlib.import_module(mod)
            ok(f"{pkg} installed")
    if not THIRD_PARTY:
        ok("No third-party packages needed (nothing to pip install)")


def check_files() -> None:
    step(3, "Project files")
    in_zip = ".zip" in str(HERE).lower() or "\\temp\\" in str(HERE).lower()
    if in_zip and not BACKEND.is_dir():
        fail("run.py is being run from inside the zip file.",
             "Right-click the zip -> 'Extract All', then open the EXTRACTED folder in VS Code.")
    missing = [str(p.relative_to(ROOT)) for p in REQUIRED_FILES if not p.is_file()]
    if missing:
        fail(f"Could not find the project next to run.py ({HERE}).",
             "Extract the zip, then in VS Code use File -> Open Folder on the extracted "
             "'smart-restaurant-order-buffer' folder and run the run.py INSIDE it.")
    if ROOT != HERE:
        ok(f"Project found in {ROOT}")
    ok("Engine, server and tests found")


def check_dashboard() -> None:
    step(4, "Dashboard")
    if (STATIC / "index.html").is_file() and any((STATIC / "assets").glob("*.js")):
        ok("Prebuilt dashboard found in static/")
        return
    warn("Prebuilt dashboard missing, trying to rebuild it from frontend/ ...")
    npm = shutil.which("npm")
    if not (FRONTEND / "package.json").is_file() or not npm:
        fail("The dashboard (static/ folder) is missing and cannot be rebuilt.",
             "Re-extract the original zip (it includes static/), or install Node.js 18+ "
             "from https://nodejs.org so it can be rebuilt.")
    for args in (["install", "--no-audit", "--no-fund"], ["run", "build"]):
        print(f"    {DIM}npm {' '.join(args)}{RESET}")
        if subprocess.run([npm, *args], cwd=FRONTEND).returncode != 0:
            fail(f"'npm {' '.join(args)}' failed.", "See the error above.")
    ok("Dashboard rebuilt")


def self_check(full: bool) -> None:
    step(5, "Engine self-check")
    sys.path.insert(0, str(BACKEND))
    try:
        from producer_consumer import BUFFER_SIZE, Engine
    except Exception as exc:  # noqa: BLE001
        fail(f"Could not load the engine: {exc}")

    # Quick check: fill the buffer, confirm a 6th producer really blocks,
    # then drain it and confirm FIFO order.
    msgs: list[dict] = []
    e = Engine(listener=msgs.append)
    e.hold_ms = 0
    e.start()
    def wait_for(cond, seconds: float = 8.0) -> dict:
        end = time.monotonic() + seconds
        snap = e.snapshot()
        while not cond(snap) and time.monotonic() < end:
            time.sleep(0.05)
            snap = e.snapshot()
        return snap

    for _ in range(BUFFER_SIZE + 1):
        e.command("ADD")
    snap = wait_for(lambda s: s["waitingEmpty"] == 1 and s["count"] == BUFFER_SIZE)
    blocked = snap["waitingEmpty"] == 1 and snap["count"] == BUFFER_SIZE
    for _ in range(BUFFER_SIZE + 1):
        e.command("COLLECT")
    snap = wait_for(lambda s: s["consumed"] == BUFFER_SIZE + 1 and s["count"] == 0)
    e.stop()
    good = (blocked and snap["count"] == 0 and snap["consumed"] == BUFFER_SIZE + 1
            and snap["fifoViolations"] == 0 and snap["boundViolations"] == 0)
    if not good:
        fail("Engine self-check failed.", "Run  python backend/producer_consumer.py --selftest  for details.")
    ok("Semaphores, mutex, blocking and FIFO order all working")

    if full:
        for script, args in (("producer_consumer.py", ["--selftest"]), ("test_scenarios.py", [])):
            print(f"    {DIM}python backend/{script} {' '.join(args)}{RESET}")
            if subprocess.run([sys.executable, script, *args], cwd=BACKEND).returncode != 0:
                fail(f"backend/{script} reported failures.")
        ok("Full stress test and scenario tests passed")


def port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as c:
        c.settimeout(0.3)
        if c.connect_ex(("127.0.0.1", port)) == 0:
            return False                       # something is already serving here
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        if os.name != "nt":                    # same rule the server uses, so a port
            s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)   # just released still counts as free
        try:
            s.bind(("127.0.0.1", port))
            return True
        except OSError:
            return False


def pick_port() -> int:
    for port in range(PREFERRED_PORT, PREFERRED_PORT + 50):
        if port_free(port):
            return port
    fail("No free port found between "
         f"{PREFERRED_PORT} and {PREFERRED_PORT + 49}.", "Close other servers and try again.")
    return -1


def open_when_ready(url: str, open_browser: bool) -> None:
    for _ in range(100):                       # up to ~10 s
        try:
            with urllib.request.urlopen(url + "/api/state", timeout=1):
                break
        except OSError:
            time.sleep(0.1)
    else:
        warn(f"Server did not answer yet. Open {url} manually.")
        return
    print(f"\n  {GREEN}{BOLD}Dashboard ready → {url}{RESET}")
    stop = "Press Ctrl+C here to stop." if _TTY else "Stop it with the square Stop button (or Ctrl+Alt+M in Code Runner)."
    print(f"  {DIM}Click 'Start simulation' in the browser. {stop}{RESET}\n", flush=True)
    if open_browser and not webbrowser.open(url):
        warn(f"Could not open a browser automatically. Open {url} yourself.")


def start_server(open_browser: bool) -> None:
    step(6, "Start server")
    port = pick_port()
    if port != PREFERRED_PORT:
        warn(f"Port {PREFERRED_PORT} is busy, using {port} instead")
    os.environ["PORT"] = str(port)             # server.py reads PORT at import
    os.chdir(ROOT)
    import server                              # backend/ is already on sys.path

    url = f"http://127.0.0.1:{port}"
    threading.Thread(target=open_when_ready, args=(url, open_browser), daemon=True).start()
    server.main()                              # blocks until Ctrl+C, then joins all threads


def main() -> None:
    print(f"{BOLD}Smart Restaurant Order Buffer Management System - launcher{RESET}", flush=True)
    check_python()
    check_dependencies()
    check_files()
    check_dashboard()
    self_check(full="--test" in sys.argv)
    start_server(open_browser="--no-browser" not in sys.argv)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001  — show a readable message instead of a bare traceback
        import traceback
        traceback.print_exc()
        fail(f"Unexpected error: {exc}",
             "Copy the red text above and send it, so it can be fixed.")
