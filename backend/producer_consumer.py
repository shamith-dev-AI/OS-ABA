"""
Smart Restaurant Order Buffer Management System — synchronization engine
=========================================================================

Classical Bounded-Buffer (Producer–Consumer) problem in Python:

    Kitchen Staff 1, 2   -> producer threads   (threading.Thread)
    Delivery Agent 1, 2  -> consumer threads   (threading.Thread)
    Pickup counter       -> circular buffer of BUFFER_SIZE (5) orders

    empty = threading.Semaphore(5)   # free slots
    full  = threading.Semaphore(0)   # filled slots
    mutex = threading.Lock()         # one thread touches buffer/in/out at a time

This module is the single source of truth. Every step a thread takes is
reported as an event dict followed by a full state snapshot, through the
`listener` callback (server.py streams these to the browser).

Run standalone:
    python producer_consumer.py              # interactive: type START, ADD, COLLECT, ...
    python producer_consumer.py --selftest   # automated correctness check
"""
from __future__ import annotations

import json
import random
import sys
import threading
import time
from datetime import datetime
from typing import Callable, Optional

BUFFER_SIZE = 5
NUM_PRODUCERS = 2
NUM_CONSUMERS = 2
FIRST_ORDER_ID = 101
MAX_PENDING = 20

# Thread states shown on the dashboard
STOPPED, RUNNING, BLOCKED, WAITING, PRODUCING, CONSUMING = (
    "STOPPED", "RUNNING", "BLOCKED", "WAITING", "PRODUCING", "CONSUMING")


def now_ms() -> int:
    return int(time.time() * 1000)


class Worker:
    def __init__(self, idx: int, code: str, name: str, role: str):
        self.idx, self.code, self.name, self.role = idx, code, name, role
        self.thread: Optional[threading.Thread] = None
        self.rng = random.Random(idx * 7919 + 13)


class Engine:
    def __init__(self, listener: Optional[Callable[[dict], None]] = None, quiet: bool = False):
        self.listener = listener or (lambda msg: None)
        self.quiet = quiet

        self.workers = [
            Worker(0, "P1", "Kitchen Staff 1", "producer"),
            Worker(1, "P2", "Kitchen Staff 2", "producer"),
            Worker(2, "C1", "Delivery Agent 1", "consumer"),
            Worker(3, "C2", "Delivery Agent 2", "consumer"),
        ]

        # ---- simulation control: decides WHEN a worker attempts an operation ----
        self.ctrl = threading.Condition()
        self.started = self.paused = self.auto = self.stopping = False
        self.pending_add = self.pending_collect = 0
        self.prod_interval_ms = 1800
        self.cons_interval_ms = 2400
        self.hold_ms = 350          # time spent placing / picking up inside the critical section

        # ---- telemetry (reporting only, never guards the real buffer) ----
        self.diag = threading.Lock()
        self.out_lock = threading.Lock()
        self.seq = 0

        # ---- self-test instrumentation ----
        self.check_lock = threading.Lock()
        self.cs_occupants = 0
        self.exclusion_violations = 0
        self.max_count_seen = 0

        self._reset_shared_state()

    # =====================================================================
    # 1. CLASSICAL SHARED STATE
    # =====================================================================
    def _reset_shared_state(self) -> None:
        self.buffer: list[Optional[dict]] = [None] * BUFFER_SIZE
        self.in_ = 0                 # next slot to fill    (mutex)
        self.out = 0                 # next slot to empty   (mutex)
        self.count = 0               # occupied slots       (mutex)
        self.next_order_id = FIRST_ORDER_ID
        self.produced = 0
        self.consumed = 0
        self.last_consumed = FIRST_ORDER_ID - 1
        self.fifo_violations = 0
        self.bound_violations = 0

        self.empty = threading.Semaphore(BUFFER_SIZE)
        self.full = threading.Semaphore(0)
        self.mutex = threading.Lock()

        self.exclusion_violations = 0
        self.max_count_seen = 0
        self.cs_occupants = 0

        with self.diag:
            self.tel = {
                "buf": [None] * BUFFER_SIZE, "in": 0, "out": 0, "count": 0,
                "produced": 0, "consumed": 0, "next_order_id": FIRST_ORDER_ID,
                "last_consumed": FIRST_ORDER_ID - 1, "fifo": 0, "bound": 0,
                # logical semaphore values, changed together with the real
                # acquire()/release() so empty + full + in-transit == 5 always
                "sem_empty": BUFFER_SIZE, "sem_full": 0,
                "mutex_holder": None,
                "waiting_empty": 0, "waiting_full": 0, "waiting_mutex": 0,
                "transit_p": 0, "transit_c": 0,
                "blocked_p": 0, "blocked_c": 0, "contention": 0,
                "state": [STOPPED] * len(self.workers),
                "order": [0] * len(self.workers),
                "ops": [0] * len(self.workers),
            }

    # =====================================================================
    # 2. REPORTING
    # =====================================================================
    def snapshot(self) -> dict:
        with self.ctrl:
            started, paused, auto = self.started, self.paused, self.auto
            pa, pc = self.pending_add, self.pending_collect
            pi, ci, hold = self.prod_interval_ms, self.cons_interval_ms, self.hold_ms
        with self.diag:
            t = self.tel
            holder = t["mutex_holder"]
            return {
                "type": "state", "seq": self.seq, "ts": now_ms(),
                "started": started, "paused": paused, "auto": auto,
                "capacity": BUFFER_SIZE,
                "buffer": [
                    {"slot": i + 1, "orderId": o["order_id"], "producer": o["producer"], "placedAt": o["placed"]}
                    if o else {"slot": i + 1, "orderId": None}
                    for i, o in enumerate(t["buf"])
                ],
                "in": t["in"], "out": t["out"], "count": t["count"],
                "semEmpty": t["sem_empty"], "semFull": t["sem_full"],
                "transitProducers": t["transit_p"], "transitConsumers": t["transit_c"],
                "produced": t["produced"], "consumed": t["consumed"],
                "nextOrderId": t["next_order_id"], "lastConsumed": t["last_consumed"],
                "mutexLocked": holder is not None,
                "mutexHolder": self.workers[holder].code if holder is not None else None,
                "waitingEmpty": t["waiting_empty"], "waitingFull": t["waiting_full"],
                "waitingMutex": t["waiting_mutex"],
                "blockedEventsProducers": t["blocked_p"], "blockedEventsConsumers": t["blocked_c"],
                "mutexContention": t["contention"],
                "fifoViolations": t["fifo"], "boundViolations": t["bound"],
                "pendingAdd": pa, "pendingCollect": pc,
                "prodIntervalMs": pi, "consIntervalMs": ci, "holdMs": hold,
                "threads": [
                    {"id": w.code, "name": w.name, "role": w.role, "state": t["state"][w.idx],
                     "order": t["order"][w.idx], "ops": t["ops"][w.idx]}
                    for w in self.workers
                ],
            }

    def emit(self, w: Optional[Worker], action: str, order: int, msg: str) -> None:
        """Report one event, followed by a fresh state snapshot."""
        if self.quiet:
            return
        with self.out_lock:
            self.seq += 1
            self.listener({
                "type": "event", "seq": self.seq, "ts": now_ms(),
                "time": datetime.now().strftime("%H:%M:%S.%f")[:-3],
                "thread": w.code if w else "SYS", "name": w.name if w else "System",
                "role": w.role if w else "system",
                "action": action, "order": order, "msg": msg,
            })
            self.listener(self.snapshot())

    def emit_state(self) -> None:
        if self.quiet:
            return
        with self.out_lock:
            self.seq += 1
            self.listener(self.snapshot())

    def _set_state(self, w: Worker, state: str, order: int = 0) -> None:
        with self.diag:
            self.tel["state"][w.idx] = state
            self.tel["order"][w.idx] = order

    def _publish_buffer(self) -> None:
        """Copy the real buffer into telemetry. Caller holds `mutex`."""
        with self.diag:
            t = self.tel
            t["buf"] = [dict(o) if o else None for o in self.buffer]
            t["in"], t["out"], t["count"] = self.in_, self.out, self.count
            t["produced"], t["consumed"] = self.produced, self.consumed
            t["next_order_id"], t["last_consumed"] = self.next_order_id, self.last_consumed
            t["fifo"], t["bound"] = self.fifo_violations, self.bound_violations

    def _is_stopping(self) -> bool:
        with self.ctrl:
            return self.stopping

    # =====================================================================
    # 3. SYNCHRONIZATION PRIMITIVES WITH REPORTING
    # =====================================================================
    def _take_token(self, is_empty: bool) -> None:
        with self.diag:
            if is_empty:
                self.tel["sem_empty"] -= 1
                self.tel["transit_p"] += 1
            else:
                self.tel["sem_full"] -= 1
                self.tel["transit_c"] += 1

    def _sem_wait(self, w: Worker, is_empty: bool) -> None:
        """
        wait(S) = S.acquire().
        A non-blocking acquire is tried first ONLY to learn whether this call
        is about to block, so a genuine "BLOCKED" event can be reported. If it
        fails, the thread sleeps in the real blocking acquire(). Either path
        decrements the semaphore exactly once, so the algorithm is unchanged.
        """
        sem = self.empty if is_empty else self.full
        nm = "empty" if is_empty else "full"
        self.emit(w, "WAIT_EMPTY" if is_empty else "WAIT_FULL", 0,
                  f"Waiting for {nm} semaphore: {nm}.acquire().")

        if sem.acquire(blocking=False):
            self._take_token(is_empty)
            return

        with self.diag:     # about to block for real
            self.tel["waiting_empty" if is_empty else "waiting_full"] += 1
            self.tel["blocked_p" if is_empty else "blocked_c"] += 1
            self.tel["state"][w.idx] = BLOCKED
        self.emit(w, "BLOCKED_EMPTY" if is_empty else "BLOCKED_FULL", 0,
                  "BLOCKED: buffer full, sleeping in empty.acquire() until a slot is freed."
                  if is_empty else
                  "BLOCKED: buffer empty, sleeping in full.acquire() until an order is placed.")

        t0 = now_ms()
        sem.acquire()                                   # the real blocking wait
        with self.diag:
            self.tel["waiting_empty" if is_empty else "waiting_full"] -= 1
        self._take_token(is_empty)
        if self._is_stopping():
            return                                      # woken only to shut down
        self.emit(w, "UNBLOCKED_EMPTY" if is_empty else "UNBLOCKED_FULL", 0,
                  f"Woken up: {nm} semaphore was signalled after {now_ms() - t0} ms.")

    def _sem_post(self, w: Worker, is_empty: bool) -> None:
        """signal(S) = S.release()."""
        with self.diag:
            (self.empty if is_empty else self.full).release()
            if is_empty:
                self.tel["sem_empty"] += 1
                self.tel["transit_c"] -= 1
            else:
                self.tel["sem_full"] += 1
                self.tel["transit_p"] -= 1
            self.tel["state"][w.idx] = RUNNING
            self.tel["order"][w.idx] = 0

    def _mutex_lock(self, w: Worker) -> None:
        """
        Lock the buffer mutex; reports contention if it is already held.
        The non-blocking attempt and the holder bookkeeping happen together
        under the telemetry lock, so a thread that finds the mutex busy can
        always name who holds it. (A non-blocking acquire never waits, so
        this cannot deadlock.)
        """
        with self.diag:
            if self.mutex.acquire(blocking=False):
                self.tel["mutex_holder"] = w.idx
                return
            h = self.tel["mutex_holder"]
            # h is None only in the instant the lock is being handed to a
            # thread that was waiting in the blocking acquire().
            holder = self.workers[h].name if h is not None else "a thread it was just handed to"
            self.tel["waiting_mutex"] += 1
            self.tel["contention"] += 1
            self.tel["state"][w.idx] = WAITING
        self.emit(w, "WAIT_MUTEX", 0, f"Mutex busy (held by {holder}). Waiting in mutex.acquire().")
        self.mutex.acquire()                       # the real blocking lock
        with self.diag:
            self.tel["waiting_mutex"] -= 1
            self.tel["mutex_holder"] = w.idx

    def _mutex_unlock(self) -> None:
        with self.diag:
            self.tel["mutex_holder"] = None
            self.mutex.release()

    def _enter_cs(self, w: Worker, state: str) -> None:
        with self.diag:
            self.tel["state"][w.idx] = state
        with self.check_lock:
            self.cs_occupants += 1
            if self.cs_occupants != 1:
                self.exclusion_violations += 1

    def _leave_cs(self) -> None:
        with self.check_lock:
            self.cs_occupants -= 1

    # =====================================================================
    # 4. PRODUCER — wait(empty); lock; insert; unlock; signal(full)
    # =====================================================================
    def produce_one(self, w: Worker, manual: bool) -> None:
        # 1. Wait on empty
        self._sem_wait(w, is_empty=True)
        if self._is_stopping():
            return
        self.emit(w, "ACQ_EMPTY", 0, "Acquired empty semaphore: one free slot reserved.")

        # 2. Acquire mutex
        self._mutex_lock(w)
        self._enter_cs(w, PRODUCING)

        # 3. Insert a newly generated order (critical section)
        order_id = self.next_order_id
        self.next_order_id += 1
        slot = self.in_
        self.buffer[self.in_] = {"order_id": order_id, "producer": w.code, "placed": now_ms()}
        # 4. Update the insertion index (circular)
        self.in_ = (self.in_ + 1) % BUFFER_SIZE
        self.count += 1
        self.produced += 1
        if self.count > BUFFER_SIZE:
            self.bound_violations += 1
        self.max_count_seen = max(self.max_count_seen, self.count)
        self._publish_buffer()
        with self.diag:
            self.tel["order"][w.idx] = order_id
            self.tel["ops"][w.idx] += 1
        self.emit(w, "ACQ_MUTEX", order_id, "Acquired mutex. Entering critical section.")
        self.emit(w, "INSERT", order_id,
                  f"Order {order_id} inserted into slot {slot + 1} "
                  f"({'manual' if manual else 'auto'}). in -> {self.in_ + 1}.")
        time.sleep(self.hold_ms / 1000)        # time to place the order on the counter

        # 5. Release mutex
        self._leave_cs()
        self._mutex_unlock()
        self.emit(w, "REL_MUTEX", order_id, "Released mutex.")

        # 6. Signal full
        self._sem_post(w, is_empty=False)
        self.emit(w, "POST_FULL", order_id, "Signalled full semaphore: full.release().")

    # =====================================================================
    # 5. CONSUMER — wait(full); lock; remove; unlock; signal(empty)
    # =====================================================================
    def consume_one(self, w: Worker, manual: bool) -> None:
        # 1. Wait on full
        self._sem_wait(w, is_empty=False)
        if self._is_stopping():
            return
        self.emit(w, "ACQ_FULL", 0, "Acquired full semaphore: one order reserved for pickup.")

        # 2. Acquire mutex
        self._mutex_lock(w)
        self._enter_cs(w, CONSUMING)

        # 3. Remove the oldest order (FIFO)
        slot = self.out
        order = self.buffer[self.out]
        self.buffer[self.out] = None
        # 4. Update the removal index (circular)
        self.out = (self.out + 1) % BUFFER_SIZE
        self.count -= 1
        self.consumed += 1
        order_id = order["order_id"] if order else -1
        if self.count < 0 or order is None:
            self.bound_violations += 1
        fifo_ok = order_id == self.last_consumed + 1
        if not fifo_ok:
            self.fifo_violations += 1
        self.last_consumed = order_id
        self._publish_buffer()
        with self.diag:
            self.tel["order"][w.idx] = order_id
            self.tel["ops"][w.idx] += 1
        self.emit(w, "ACQ_MUTEX", order_id, "Acquired mutex. Entering critical section.")
        self.emit(w, "REMOVE", order_id,
                  f"Order {order_id} collected from slot {slot + 1} "
                  f"({'manual' if manual else 'auto'}, FIFO {'ok' if fifo_ok else 'VIOLATION'}). "
                  f"out -> {self.out + 1}.")
        time.sleep(self.hold_ms / 1000)        # time to pick the bag up

        # 5. Release mutex
        self._leave_cs()
        self._mutex_unlock()
        self.emit(w, "REL_MUTEX", order_id, "Released mutex.")

        # 6. Signal empty
        self._sem_post(w, is_empty=True)
        self.emit(w, "POST_EMPTY", order_id, "Signalled empty semaphore: empty.release().")

    # =====================================================================
    # 6. WORKER LOOP — waits for a job (manual request or auto tick)
    # =====================================================================
    def _wait_for_job(self, w: Worker) -> Optional[bool]:
        """Returns True for a manual job, False for an auto job, None to exit."""
        producer = w.role == "producer"
        jitter = 0.75 + w.rng.random() * 0.5       # 0.75–1.25 × interval
        since = time.monotonic()
        with self.ctrl:
            while True:
                if self.stopping:
                    return None
                t = time.monotonic()
                if self.paused or not self.auto:
                    since = t                       # auto timer restarts
                if not self.paused:
                    if producer and self.pending_add > 0:
                        self.pending_add -= 1
                        return True
                    if not producer and self.pending_collect > 0:
                        self.pending_collect -= 1
                        return True
                    interval = self.prod_interval_ms if producer else self.cons_interval_ms
                    due = since + interval * jitter / 1000
                    if self.auto:
                        if t >= due:
                            return False
                        self.ctrl.wait(timeout=due - t)
                        continue
                self.ctrl.wait()

    def _worker_main(self, w: Worker) -> None:
        self._set_state(w, RUNNING)
        self.emit(w, "THREAD_START", 0, "Thread created and running.")
        while True:
            job = self._wait_for_job(w)
            if job is None:
                break
            if w.role == "producer":
                self.produce_one(w, job)
            else:
                self.consume_one(w, job)
            if self._is_stopping():
                break
        self._set_state(w, STOPPED)

    # =====================================================================
    # 7. LIFECYCLE
    # =====================================================================
    def start(self) -> None:
        with self.ctrl:
            if self.started:
                already = True
            else:
                already = False
        if already:
            self.emit(None, "INFO", 0, "Simulation already running.")
            return
        self._reset_shared_state()
        self.emit(None, "INIT", 0,
                  f"Initialised: empty = Semaphore({BUFFER_SIZE}), full = Semaphore(0), "
                  f"mutex = Lock() unlocked, in = out = 0.")
        with self.ctrl:
            self.stopping = False
            self.started = True
        for w in self.workers:
            w.thread = threading.Thread(target=self._worker_main, args=(w,), name=w.name, daemon=True)
            w.thread.start()
        self.emit(None, "START", 0, "Started 2 producer and 2 consumer threads.")

    def stop(self) -> None:
        """Stop all workers, including any blocked inside acquire(), and join them."""
        with self.ctrl:
            if not self.started:
                return
            self.stopping = True
            self.ctrl.notify_all()
        # Wake threads sleeping in acquire(); they see `stopping` and exit
        # without touching the buffer.
        for _ in self.workers:
            self.empty.release()
            self.full.release()
        for w in self.workers:
            if w.thread:
                w.thread.join()
        with self.ctrl:
            self.started = self.stopping = self.paused = self.auto = False
            self.pending_add = self.pending_collect = 0

    def reset(self) -> None:
        self.stop()
        self._reset_shared_state()
        self.emit(None, "RESET", 0, "Reset: all threads joined, semaphores recreated, buffer cleared.")

    # =====================================================================
    # 8. COMMANDS
    # =====================================================================
    def command(self, cmd: str, value=None, target: Optional[str] = None, ms: Optional[int] = None) -> bool:
        cmd = cmd.upper()
        clamp = lambda v, lo, hi: max(lo, min(hi, int(v)))
        if cmd == "START":
            self.start()
        elif cmd in ("PAUSE", "RESUME"):
            with self.ctrl:
                self.paused = cmd == "PAUSE"
                self.ctrl.notify_all()
            self.emit(None, cmd, 0, "Paused: threads will not start new operations."
                      if cmd == "PAUSE" else "Resumed.")
        elif cmd == "AUTO":
            on = bool(value)
            with self.ctrl:
                self.auto = on
                self.ctrl.notify_all()
            self.emit(None, "AUTO", 0, "Auto mode ON: threads produce and consume continuously."
                      if on else "Auto mode OFF: manual control.")
        elif cmd in ("ADD", "COLLECT"):
            add = cmd == "ADD"
            with self.ctrl:
                ok = self.started and not self.stopping
                pending = self.pending_add if add else self.pending_collect
                room = pending < MAX_PENDING
                if ok and room:
                    if add:
                        self.pending_add += 1
                    else:
                        self.pending_collect += 1
                    self.ctrl.notify_all()
            if not ok:
                self.emit(None, "REJECT", 0, "Start the simulation first.")
            elif not room:
                self.emit(None, "REJECT", 0, f"Too many queued {cmd} requests.")
            else:
                self.emit(None, "REQ_ADD" if add else "REQ_COLLECT", 0,
                          "Manual request: a kitchen staff thread will produce one order." if add else
                          "Manual request: a delivery agent thread will collect one order.")
        elif cmd == "SPEED" and ms is not None and target in ("producer", "consumer"):
            with self.ctrl:
                if target == "producer":
                    self.prod_interval_ms = clamp(ms, 200, 10000)
                else:
                    self.cons_interval_ms = clamp(ms, 200, 10000)
                self.ctrl.notify_all()
            self.emit_state()
        elif cmd == "HOLD" and ms is not None:
            with self.ctrl:
                self.hold_ms = clamp(ms, 0, 3000)
            self.emit_state()
        elif cmd == "RESET":
            self.reset()
        elif cmd == "STATE":
            self.emit_state()
        else:
            return False
        return True


# =========================================================================
# SELF-TEST — hammers the algorithm and checks every invariant
# =========================================================================
def _run_phase(name: str, pint: int, cint: int, seconds: float) -> bool:
    e = Engine(quiet=True)
    e.hold_ms = 0
    e.prod_interval_ms, e.cons_interval_ms = pint, cint
    e.start()
    with e.ctrl:
        e.auto = True
        e.ctrl.notify_all()
    time.sleep(seconds)
    with e.ctrl:
        e.auto = False                      # let in-flight operations finish
    time.sleep(0.3)
    with e.mutex:
        p, c, cnt, maxc = e.produced, e.consumed, e.count, e.max_count_seen
        fifo, bound = e.fifo_violations, e.bound_violations
    with e.diag:
        t = e.tel
        sem_sum = t["sem_empty"] + t["sem_full"]
        sem_full = t["sem_full"]
        bp, bc, mc = t["blocked_p"], t["blocked_c"], t["contention"]
    real_full = e.full._value                # CPython internal, used for cross-check only
    real_empty = e.empty._value
    e.stop()
    ok = (0 <= cnt <= BUFFER_SIZE and maxc <= BUFFER_SIZE and fifo == 0 and bound == 0
          and e.exclusion_violations == 0 and p - c == cnt
          and sem_sum == BUFFER_SIZE and sem_full == cnt
          and real_full == cnt and real_empty == BUFFER_SIZE - cnt)
    print(f"[{'PASS' if ok else 'FAIL'}] {name:<26} produced={p} consumed={c} occupancy={cnt} "
          f"max={maxc} empty+full={sem_sum} fifo_viol={fifo} bound_viol={bound} "
          f"excl_viol={e.exclusion_violations} prod_blocked={bp} cons_blocked={bc} mutex_contention={mc}")
    return ok


def selftest() -> int:
    print(f"Self-test: {NUM_PRODUCERS} producers, {NUM_CONSUMERS} consumers, buffer size {BUFFER_SIZE}")
    results = [
        _run_phase("max contention", 0, 0, 2),
        _run_phase("fast producers (full)", 0, 2, 2),
        _run_phase("fast consumers (empty)", 2, 0, 2),
    ]
    print("ALL CHECKS PASSED" if all(results) else "SELF-TEST FAILED")
    return 0 if all(results) else 1


def interactive() -> None:
    """Drive the engine from the terminal; prints events as JSON lines."""
    def show(msg: dict) -> None:
        if msg["type"] == "event":
            print(f"[{msg['time']}] {msg['name']}: {msg['msg']}", flush=True)

    e = Engine(listener=show)
    print("Commands: START, ADD, COLLECT, AUTO ON|OFF, PAUSE, RESUME, "
          "SPEED PRODUCER|CONSUMER <ms>, HOLD <ms>, STATE, RESET, QUIT")
    try:
        for line in sys.stdin:
            parts = line.split()
            if not parts:
                continue
            cmd = parts[0].upper()
            if cmd == "QUIT":
                break
            if cmd == "STATE":
                print(json.dumps(e.snapshot(), indent=1))
            elif cmd == "AUTO":
                e.command("AUTO", value=len(parts) > 1 and parts[1].upper() == "ON")
            elif cmd == "SPEED" and len(parts) == 3:
                e.command("SPEED", target=parts[1].lower(), ms=int(parts[2]))
            elif cmd == "HOLD" and len(parts) == 2:
                e.command("HOLD", ms=int(parts[1]))
            elif not e.command(cmd):
                print("Unknown command.")
    except KeyboardInterrupt:
        pass
    e.stop()
    print("Engine shut down cleanly.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--selftest":
        sys.exit(selftest())
    interactive()
