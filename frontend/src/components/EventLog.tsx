import { useEffect, useMemo, useRef, useState } from 'react';
import type { EngineEvent } from '../types';

const ACTION_TONE: Record<string, string> = {
  INSERT: 'text-emerald-700', REMOVE: 'text-emerald-700',
  BLOCKED_EMPTY: 'text-red-600 font-semibold', BLOCKED_FULL: 'text-red-600 font-semibold',
  UNBLOCKED_EMPTY: 'text-amber-700', UNBLOCKED_FULL: 'text-amber-700',
  WAIT_MUTEX: 'text-amber-700', REJECT: 'text-red-600',
};
type Filter = 'all' | 'key' | 'producer' | 'consumer' | 'system';
const KEY = new Set(['INSERT', 'REMOVE', 'BLOCKED_EMPTY', 'BLOCKED_FULL', 'UNBLOCKED_EMPTY', 'UNBLOCKED_FULL', 'WAIT_MUTEX']);

export default function EventLog({ events, onClear }: { events: EngineEvent[]; onClear: () => void }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [follow, setFollow] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const shown = useMemo(() => events.filter((e) =>
    filter === 'all' ? true : filter === 'key' ? KEY.has(e.action) : e.role === filter), [events, filter]);

  useEffect(() => { if (follow && box.current) box.current.scrollTop = box.current.scrollHeight; }, [shown, follow]);

  return (
    <section id="log" className="card flex min-h-[440px] scroll-mt-6 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4">
        <div className="min-w-0">
          <div className="eyebrow">Live event log</div>
          <h2 className="text-lg font-semibold tracking-tight text-neutral-950">producer_consumer.py</h2>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1 rounded-full border border-line bg-canvas p-1">
          {(['all', 'key', 'producer', 'consumer', 'system'] as Filter[]).map((f) => (
            <button key={f} onClick={() => setFilter(f)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-medium capitalize transition ${filter === f ? 'bg-neutral-950 text-white' : 'text-neutral-500 hover:text-neutral-900'}`}>{f}</button>
          ))}
        </div>
        <div className="flex gap-1">
          <button onClick={() => setFollow(!follow)} className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${follow ? 'text-emerald-600' : 'text-neutral-400'}`}>{follow ? '● Follow' : '○ Follow'}</button>
          <button onClick={onClear} className="rounded-full px-2.5 py-1 text-[11px] font-medium text-neutral-400 hover:text-neutral-900">Clear</button>
        </div>
      </div>
      <div ref={box} className="scroll-thin flex-1 overflow-y-auto bg-canvas px-5 py-3 font-mono text-[12px] leading-relaxed" style={{ maxHeight: 470 }}
        onWheel={(e) => { if (e.deltaY < 0) setFollow(false); }}>
        {shown.length === 0 && <div className="text-neutral-400">Waiting for the engine…</div>}
        {shown.map((e) => (
          <div key={e.seq} className="flex gap-2 whitespace-pre-wrap break-words">
            <span className="shrink-0 text-neutral-400">[{e.time.slice(0, 8)}]</span>
            <span className={`w-24 shrink-0 truncate sm:w-28 ${e.role === 'producer' ? 'text-brand-600' : e.role === 'consumer' ? 'text-sky-700' : 'text-neutral-500'}`}>
              {e.role === 'system' ? 'System' : e.name.replace('Kitchen Staff', 'Producer').replace('Delivery Agent', 'Consumer')}:
            </span>
            <span className={`min-w-0 ${ACTION_TONE[e.action] ?? 'text-neutral-700'}`}>{e.msg}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
