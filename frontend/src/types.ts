// Shapes of the messages reported by backend/producer_consumer.py.
export type Role = 'producer' | 'consumer' | 'system';
export type ThreadStateName = 'STOPPED' | 'RUNNING' | 'BLOCKED' | 'WAITING' | 'PRODUCING' | 'CONSUMING';

export interface Slot { slot: number; orderId: number | null; producer?: string; placedAt?: number; }
export interface ThreadInfo { id: string; name: string; role: 'producer' | 'consumer'; state: ThreadStateName; order: number; ops: number; }

export interface EngineState {
  type: 'state';
  seq: number; ts: number;
  started: boolean; paused: boolean; auto: boolean;
  capacity: number;
  buffer: Slot[];
  in: number; out: number; count: number;
  semEmpty: number; semFull: number;
  transitProducers: number; transitConsumers: number;
  produced: number; consumed: number;
  nextOrderId: number; lastConsumed: number;
  mutexLocked: boolean; mutexHolder: string | null;
  waitingEmpty: number; waitingFull: number; waitingMutex: number;
  blockedEventsProducers: number; blockedEventsConsumers: number; mutexContention: number;
  fifoViolations: number; boundViolations: number;
  pendingAdd: number; pendingCollect: number;
  prodIntervalMs: number; consIntervalMs: number; holdMs: number;
  threads: ThreadInfo[];
}

export interface EngineEvent {
  type: 'event';
  seq: number; ts: number; time: string;
  thread: string; name: string; role: Role;
  action: string; order: number; msg: string;
}

export type Command =
  | { cmd: 'START' | 'PAUSE' | 'RESUME' | 'RESET' | 'ADD' | 'COLLECT' | 'STATE' }
  | { cmd: 'AUTO'; value: boolean }
  | { cmd: 'SPEED'; target: 'producer' | 'consumer'; ms: number }
  | { cmd: 'HOLD'; ms: number };
