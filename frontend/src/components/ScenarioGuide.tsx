import { useState } from 'react';
import type { Command, EngineState } from '../types';

type Step = { label: string; cmds: Command[] };
interface Scenario { id: string; title: string; goal: string; steps: Step[]; watch: string }

const add = (n: number): Command[] => Array.from({ length: n }, () => ({ cmd: 'ADD' as const }));
const prepare: Step = { label: 'Fresh start (reset + start, manual)', cmds: [{ cmd: 'RESET' }, { cmd: 'START' }] };

const SCENARIOS: Scenario[] = [
  { id: 'A', title: 'Normal operation', goal: 'Producers add, consumers collect, nobody blocks.',
    steps: [prepare, { label: 'Add order', cmds: add(1) }, { label: 'Add order', cmds: add(1) }, { label: 'Collect order', cmds: [{ cmd: 'COLLECT' }] }],
    watch: 'Order 101 leaves first (FIFO). The log shows wait → lock → insert → unlock → post.' },
  { id: 'B', title: 'Buffer full', goal: 'A 6th order blocks on the empty semaphore.',
    steps: [prepare, { label: 'Fill counter (5 × ADD)', cmds: add(5) }, { label: 'Try a 6th order', cmds: add(1) }, { label: 'Collect one', cmds: [{ cmd: 'COLLECT' }] }],
    watch: 'Kitchen thread turns red: BLOCKED in empty.acquire(). After a collection it wakes and places order 106.' },
  { id: 'C', title: 'Buffer empty', goal: 'A consumer blocks on the full semaphore.',
    steps: [prepare, { label: 'Collect from empty counter', cmds: [{ cmd: 'COLLECT' }] }, { label: 'Add one order', cmds: add(1) }],
    watch: 'Delivery thread is BLOCKED in full.acquire() until order 101 is placed, then collects it at once.' },
  { id: 'D', title: 'Concurrent execution', goal: 'Two producers and two consumers run at once.',
    steps: [prepare, { label: 'Fast speeds + Auto ON', cmds: [{ cmd: 'SPEED', target: 'producer', ms: 600 }, { cmd: 'SPEED', target: 'consumer', ms: 700 }, { cmd: 'AUTO', value: true }] }],
    watch: 'Look for WAITING (mutex busy) lines and the lock changing hands. Invariants stay green throughout.' },
];

export default function ScenarioGuide({ state, send }: { state: EngineState | null; send: (c: Command) => Promise<void> }) {
  const [active, setActive] = useState('A');
  const sc = SCENARIOS.find((s) => s.id === active)!;
  const run = async (cmds: Command[]) => { for (const c of cmds) await send(c); };
  return (
    <section id="scenarios" className="card scroll-mt-6 p-5">
      <div className="eyebrow">Demonstration</div>
      <h2 className="text-lg font-semibold tracking-tight text-neutral-950">Scenarios</h2>
      <div className="mt-3 grid grid-cols-4 gap-1 rounded-full border border-line bg-canvas p-1">
        {SCENARIOS.map((s) => (
          <button key={s.id} onClick={() => setActive(s.id)}
            className={`rounded-full px-2 py-1.5 text-xs font-semibold transition ${active === s.id ? 'bg-neutral-950 text-white' : 'text-neutral-500 hover:text-neutral-900'}`}>
            {s.id}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <div className="text-base font-semibold tracking-tight text-neutral-950">{sc.id}. {sc.title}</div>
        <p className="text-sm text-neutral-500">{sc.goal}</p>
      </div>
      <ol className="mt-3 space-y-1.5">
        {sc.steps.map((st, i) => (
          <li key={i}>
            <button disabled={!state} onClick={() => run(st.cmds)}
              className="group flex w-full items-center gap-3 rounded-xl border border-line bg-white px-3 py-2 text-left text-sm text-neutral-800 transition hover:border-neutral-900 disabled:opacity-40">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-neutral-100 font-mono text-[11px] text-neutral-600 transition group-hover:bg-neutral-950 group-hover:text-white">{i + 1}</span>
              {st.label}
            </button>
          </li>
        ))}
      </ol>
      <p className="mt-3 rounded-xl bg-brand-50 px-3 py-2 text-xs leading-relaxed text-neutral-600"><span className="font-semibold text-brand-700">Watch: </span>{sc.watch}</p>
    </section>
  );
}
