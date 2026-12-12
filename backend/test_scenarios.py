"""
Drives the real engine through the four demonstration scenarios and checks
every state snapshot it reports.   Usage:  python test_scenarios.py
"""
import sys
import threading
import time

from producer_consumer import BUFFER_SIZE, Engine

state = None
events = []
invariant_failures = 0
lock = threading.Lock()


def listener(msg):
    global state, invariant_failures
    with lock:
        if msg["type"] == "event":
            events.append(msg)
            return
        state = msg
        s = msg
        ok = (0 <= s["count"] <= BUFFER_SIZE and s["produced"] - s["consumed"] == s["count"]
              and s["fifoViolations"] == 0 and s["boundViolations"] == 0
              and (not s["started"] or s["semEmpty"] + s["semFull"]
                   + s["transitProducers"] + s["transitConsumers"] == BUFFER_SIZE))
        if not ok:
            invariant_failures += 1
            print("INVARIANT FAIL", s)


e = Engine(listener=listener)
failures = 0


def expect(label, cond):
    global failures
    print(f"{'PASS' if cond else 'FAIL'}  {label}")
    if not cond:
        failures += 1


def blocked(role):
    return sum(1 for t in state["threads"] if t["role"] == role and t["state"] == "BLOCKED")


def any_event(action):
    return any(ev["action"] == action for ev in events)


e.command("HOLD", ms=50)
e.command("START")
time.sleep(0.3)

print("\n-- Scenario A: normal operation")
e.command("ADD"); e.command("ADD"); time.sleep(0.5)
expect("two orders on counter (101, 102)",
       state["count"] == 2 and state["buffer"][0]["orderId"] == 101 and state["buffer"][1]["orderId"] == 102)
e.command("COLLECT"); time.sleep(0.4)
expect("oldest order 101 collected first (FIFO)", state["lastConsumed"] == 101 and state["count"] == 1)
e.command("COLLECT"); time.sleep(0.4)
expect("buffer empty again", state["count"] == 0 and state["consumed"] == 2)

print("\n-- Scenario B: buffer full")
for _ in range(5):
    e.command("ADD")
time.sleep(1.0)
expect("5/5 slots occupied, empty semaphore = 0", state["count"] == 5 and state["semEmpty"] == 0)
e.command("ADD"); time.sleep(0.5)
expect("6th producer BLOCKED in empty.acquire()", blocked("producer") == 1 and state["waitingEmpty"] == 1)
expect("engine reported BLOCKED_EMPTY event", any_event("BLOCKED_EMPTY"))
e.command("COLLECT"); time.sleep(0.6)
expect("producer woke and inserted order 108",
       any_event("UNBLOCKED_EMPTY") and any(b["orderId"] == 108 for b in state["buffer"])
       and state["count"] == 5 and blocked("producer") == 0)
for _ in range(5):
    e.command("COLLECT")
time.sleep(1.0)

print("\n-- Scenario C: buffer empty")
expect("buffer empty", state["count"] == 0)
e.command("COLLECT"); time.sleep(0.5)
expect("consumer BLOCKED in full.acquire()", blocked("consumer") == 1 and state["waitingFull"] == 1)
e.command("ADD"); time.sleep(0.6)
expect("consumer woke and collected the new order",
       any_event("UNBLOCKED_FULL") and state["count"] == 0 and blocked("consumer") == 0)

print("\n-- Scenario D: concurrent execution (2 producers + 2 consumers, auto)")
e.command("SPEED", target="producer", ms=200)
e.command("SPEED", target="consumer", ms=200)
e.command("AUTO", value=True)
time.sleep(4)
e.command("AUTO", value=False)
time.sleep(0.6)
active = {ev["thread"] for ev in events if ev["action"] in ("INSERT", "REMOVE")}
expect("all four threads did work", {"P1", "P2", "C1", "C2"} <= active)
expect("mutex contention observed and serialised", any_event("WAIT_MUTEX"))
expect(f"FIFO kept across {state['consumed']} collections", state["fifoViolations"] == 0)

print("\n-- Reset with blocked threads")
for _ in range(7):
    e.command("COLLECT")
time.sleep(1.0)
e.command("RESET"); time.sleep(0.3)
expect("reset joined all threads",
       all(t["state"] == "STOPPED" for t in state["threads"]) and state["count"] == 0 and not state["started"])

expect("invariants held in every snapshot", invariant_failures == 0)
e.stop()
print(f"\n{'ALL SCENARIOS PASSED' if failures == 0 else f'{failures} FAILURE(S)'}")
sys.exit(1 if failures else 0)
