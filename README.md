# Smart Restaurant Order Buffer Management System (Python)

An Operating Systems project demonstrating the **Bounded-Buffer (Producer–Consumer) problem** with a restaurant pickup counter, written fully in **Python**.

| Restaurant | OS concept | Python |
|---|---|---|
| Kitchen Staff 1, 2 | Producer threads | `threading.Thread` |
| Delivery Agent 1, 2 | Consumer threads | `threading.Thread` |
| Pickup counter (5 slots) | Shared circular buffer | `buffer = [None] * 5` |
| Free slots | Counting semaphore `empty = 5` | `threading.Semaphore(5)` |
| Orders waiting | Counting semaphore `full = 0` | `threading.Semaphore(0)` |
| One person at the counter at a time | Mutex | `threading.Lock()` |

**No C, gcc or Node.js is needed to run it.** It uses only the Python standard library (no `pip install`). It runs on **Windows, macOS and Linux**.

---

## Quick start (one click)

Open the project folder in **VS Code**, open **`run.py`** and press the ▶ **Run Python File** button (or run `python run.py`).

The launcher checks your Python version and dependencies, installs anything missing, verifies the project files, runs a quick engine self-check, picks a free port and **opens the dashboard in your browser**. Press **Ctrl+C** in the terminal to stop.

- `python run.py --test` also runs the full stress test and the scenario tests first.
- `python run.py --no-browser` starts the server without opening a browser.

## Quick start (manual)

Requirements: **Python 3.9 or newer**.

```bash
cd smart-restaurant-order-buffer
python backend/server.py
```

Then open **http://127.0.0.1:8080** in your browser. Press **Ctrl+C** to stop; the server joins all threads before it exits.

> On some systems the command is `python3` instead of `python`.

---

## Architecture

```
┌──────────────────────────┐   POST /api/command   ┌──────────────────────────────────────────┐
│  Dashboard (browser)     │ ────────────────────▶ │  backend/server.py                       │
│  prebuilt in static/     │                       │  ThreadingHTTPServer + Server-Sent Events │
│                          │ ◀──────────────────── │            │                             │
└──────────────────────────┘   SSE /api/events     │            ▼                             │
                                                   │  backend/producer_consumer.py  (Engine)  │
                                                   │  2 producer + 2 consumer threads,        │
                                                   │  Semaphore empty/full, Lock mutex        │
                                                   │  = single source of truth                │
                                                   └──────────────────────────────────────────┘
```

1. **Engine** (`backend/producer_consumer.py`). It creates the 4 worker threads, which run the textbook algorithm. Every step (waiting, blocking, locking, inserting, signalling) is reported as an event, followed by a snapshot of the state.
2. **Server** (`backend/server.py`). It runs the engine in the same process, forwards button clicks to it, and streams its events to the browser. It keeps no buffer of its own.
3. **Dashboard** (`static/`). It renders each snapshot. Animations play when the engine's state changes; the dashboard never invents values.

### The algorithm (from `producer_consumer.py`)

```python
# Producer                                   # Consumer
empty.acquire()          # wait(empty)       full.acquire()           # wait(full)
mutex.acquire()          # lock              mutex.acquire()          # lock
buffer[in_] = order                          order = buffer[out]
in_ = (in_ + 1) % 5                          out = (out + 1) % 5
mutex.release()          # unlock            mutex.release()          # unlock
full.release()           # signal(full)      empty.release()          # signal(empty)
```

**How "BLOCKED" is detected honestly.** Before the real blocking `acquire()`, the thread tries `acquire(blocking=False)`. If that succeeds, the thread had a token and did not block. If it fails, the thread reports `BLOCKED` and then sleeps in the real `acquire()`. Either path decrements the semaphore exactly once, so the algorithm is unchanged. Mutex contention is detected the same way.

**How semaphore values are reported.** Python's `Semaphore` has no public way to read its value. The engine therefore keeps a counter for each semaphore, and changes it together with every real `acquire()` and `release()`. A thread that is between its `wait()` and its `post()` holds a token, which is counted as *in-transit*. So the invariant shown on the dashboard is `empty + full + in-transit = 5`, which reduces to `empty + full = 5` whenever no thread is mid-operation. The self-test also cross-checks these counters against the semaphores' real internal values.

**About the GIL.** Python threads are real OS threads, but the Global Interpreter Lock lets only one of them run Python bytecode at a time. They still interleave unpredictably and still block in `acquire()`, so race conditions and the need for semaphores and the mutex are the same as in C. The GIL does not protect a multi-step operation such as "write slot, then advance `in_`"; the mutex does.

---

## Tests and validation

```bash
cd backend
python producer_consumer.py --selftest     # stress test: about 14,000 orders, no delays
python test_scenarios.py                   # Scenarios A–D and a reset, checked automatically
```

The self-test checks that:
- occupancy is always between 0 and 5 (the maximum ever seen is recorded inside the critical section),
- no FIFO violations occur (each collected ID is exactly the last collected ID + 1),
- mutual exclusion holds (the number of threads inside the critical section never exceeds 1),
- `produced − consumed = occupancy` and `empty + full = 5` once the run has settled, cross-checked against the real semaphore values,
- producers really blocked in the "fast producers" phase and consumers really blocked in the "fast consumers" phase.

`test_scenarios.py` checks the invariants on **every** snapshot the engine reports.

### Terminal mode (no browser)

```bash
cd backend
python producer_consumer.py
START
ADD
COLLECT
AUTO ON
AUTO OFF
QUIT
```

---

## Demonstration scenarios

The **Demonstration scenarios** card in the dashboard has one-click steps for each scenario.

| | What to do | What you will see |
|---|---|---|
| **A · Normal** | Fresh start → Add, Add → Collect | Order 101 leaves first. The log shows wait → lock → insert → unlock → signal. |
| **B · Buffer full** | Fresh start → 5 × Add → Add | **BUFFER FULL – PRODUCER WAITING**. Kitchen Staff is `BLOCKED` in `empty.acquire()` and the empty semaphore is 0. Collect one, and the thread logs "Woken up" and places order 106. |
| **C · Buffer empty** | Fresh start → Collect | **BUFFER EMPTY – CONSUMER WAITING**. Delivery Agent is `BLOCKED` in `full.acquire()`. Add one, and it wakes and collects order 101. |
| **D · Concurrent** | Fresh start → fast speeds + Auto ON | All 4 threads run at once. `WAITING` (mutex busy) lines appear and the lock icon changes hands. The invariants stay green. |

### Thread states

| State | Meaning in the code |
|---|---|
| RUNNING | Thread is alive and waiting for its next job (auto timer or manual request) |
| BLOCKED | Sleeping inside `empty.acquire()` or `full.acquire()` |
| WAITING | Sleeping inside `mutex.acquire()` |
| PRODUCING / CONSUMING | Holding the mutex, inside the critical section |
| STOPPED | Thread not created yet, or joined after a reset |

---

## API documentation

Base URL: `http://127.0.0.1:8080`

### `POST /api/command`
JSON body. The response is `202 {"ok": true, ...}`, or `400` for an invalid command.

| Body | Effect |
|---|---|
| `{"cmd":"START"}` | Create the semaphores and the mutex, start the 4 threads |
| `{"cmd":"PAUSE"}` / `{"cmd":"RESUME"}` | Threads stop or resume *starting* new operations. A thread already blocked stays blocked. |
| `{"cmd":"RESET"}` | Wake and join all threads, recreate the semaphores, clear the buffer |
| `{"cmd":"ADD"}` | One producer thread runs one full produce cycle (it can block) |
| `{"cmd":"COLLECT"}` | One consumer thread runs one full consume cycle (it can block) |
| `{"cmd":"AUTO","value":true}` | Threads produce and consume continuously at their set speeds |
| `{"cmd":"SPEED","target":"producer","ms":800}` | Average gap between auto jobs (200–10000 ms, ±25 % jitter per thread) |
| `{"cmd":"HOLD","ms":350}` | Time spent inside the critical section (0–3000 ms), so that holding the mutex is visible |
| `{"cmd":"STATE"}` | Ask the engine to report a fresh snapshot |

Manual requests queue up (at most 20 per role). Each one is picked up by an idle thread of that role.

### `GET /api/events` (Server-Sent Events)
- `event: history`: up to 300 recent log events (sent when a client connects)
- `event: state`: full snapshot, reported after every event
- `event: event`: one log line, for example:

```json
{"type":"event","seq":57,"ts":1765346401123,"time":"11:20:02.004","thread":"P1","name":"Kitchen Staff 1",
 "role":"producer","action":"INSERT","order":101,"msg":"Order 101 inserted into slot 1 (manual). in -> 2."}
```

Actions: `THREAD_START, WAIT_EMPTY, BLOCKED_EMPTY, UNBLOCKED_EMPTY, ACQ_EMPTY, WAIT_FULL, BLOCKED_FULL, UNBLOCKED_FULL, ACQ_FULL, WAIT_MUTEX, ACQ_MUTEX, INSERT, REMOVE, REL_MUTEX, POST_FULL, POST_EMPTY`, plus the system actions `READY, INIT, START, PAUSE, RESUME, AUTO, REQ_ADD, REQ_COLLECT, RESET, REJECT`.

**State** fields: `started, paused, auto, capacity, buffer[{slot,orderId,producer,placedAt}], in, out, count, semEmpty, semFull, transitProducers, transitConsumers, produced, consumed, nextOrderId, lastConsumed, mutexLocked, mutexHolder, waitingEmpty, waitingFull, waitingMutex, blockedEventsProducers, blockedEventsConsumers, mutexContention, fifoViolations, boundViolations, pendingAdd, pendingCollect, prodIntervalMs, consIntervalMs, holdMs, threads[{id,name,role,state,order,ops}]`.

### `GET /api/state`
Returns the latest snapshot.

### `GET /api/events/recent`
Returns up to 300 recent events.

---

## Project structure

```
run.py                   one-click launcher (checks, self-test, server, opens browser)
backend/
  producer_consumer.py   engine: buffer, Semaphores, Lock, threads, commands, self-test
  server.py              web server + API + live event stream (standard library only)
  test_scenarios.py      automated Scenario A–D checks
static/                  prebuilt dashboard (served by server.py)
frontend/                OPTIONAL: React + TypeScript + Tailwind + Framer Motion source of the dashboard
```

### Changing the dashboard (optional)
You only need this if you want to edit the UI. It requires Node.js 18 or newer.

```bash
cd frontend
npm install
npm run build        # rebuilds ../static
# or, for live editing: npm run dev   (http://localhost:5173, with python backend/server.py running)
```

## Troubleshooting
- **Port 8080 is busy**: on Linux or macOS run `PORT=9000 python backend/server.py`; on Windows run `set PORT=9000` first.
- **Fonts look plain when offline**: the dashboard falls back to system fonts.
