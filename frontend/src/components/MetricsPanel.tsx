import type { EngineState } from '../types';

function Row({ k, v, note, tone }: { k: string; v: React.ReactNode; note?: string; tone?: string }) {
  return (
    <tr className="border-t border-line first:border-t-0">
      <td className="py-2.5 pr-2 text-sm text-neutral-600">{k}{note && <div className="font-mono text-[10px] text-neutral-400">{note}</div>}</td>
      <td className={`py-2.5 text-right font-mono text-[15px] font-medium tabular-nums ${tone ?? 'text-neutral-950'}`}>{v}</td>
    </tr>
  );
}

function Check({ ok, label, expr }: { ok: boolean; label: string; expr: string }) {
  return (
    <div className={`rounded-xl border px-3 py-2 ${ok ? 'border-emerald-200 bg-emerald-50/60' : 'border-red-200 bg-red-50'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-neutral-600">{label}</span>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{ok ? '✓ Holds' : '✗ Broken'}</span>
      </div>
      <div className="mt-0.5 font-mono text-[12px] text-neutral-800">{expr}</div>
    </div>
  );
}

export default function MetricsPanel({ state }: { state: EngineState | null }) {
  if (!state) return <section className="card h-full min-h-[300px] animate-pulse bg-canvas" />;
  const s = state;
  const transit = s.transitProducers + s.transitConsumers;
  const semSum = s.semEmpty + s.semFull + transit;
  return (
    <section id="metrics" className="card flex scroll-mt-6 flex-col p-5">
      <div className="eyebrow">Live OS metrics</div>
      <h2 className="text-lg font-semibold tracking-tight text-neutral-950">Engine state</h2>
      <p className="mb-2 text-xs text-neutral-500">Reported by the Python engine · snapshot #{s.seq}</p>
      <table className="w-full">
        <tbody>
          <Row k="Buffer capacity" v={s.capacity} />
          <Row k="Occupied slots" v={s.count} tone="text-brand-600" />
          <Row k="Empty slots" v={s.capacity - s.count} />
          <Row k="Full semaphore" v={s.semFull} tone="text-sky-700" />
          <Row k="Empty semaphore" v={s.semEmpty} tone="text-sky-700" />
          <Row k="Total produced" v={s.produced} />
          <Row k="Total consumed" v={s.consumed} />
          <Row k="Mutex status" v={s.mutexLocked ? `Locked · ${s.mutexHolder}` : 'Unlocked'} tone={s.mutexLocked ? 'text-amber-600' : 'text-emerald-600'}
            note={s.waitingMutex ? `${s.waitingMutex} waiting in mutex.acquire()` : undefined} />
        </tbody>
      </table>

      <div className="mt-4 space-y-2">
        <Check ok={semSum === s.capacity || !s.started} label="Semaphore invariant"
          expr={transit ? `${s.semEmpty} + ${s.semFull} + ${transit} in-transit = ${semSum}` : `empty + full = ${s.semEmpty} + ${s.semFull} = ${semSum}`} />
        <Check ok={s.produced - s.consumed === s.count} label="Conservation"
          expr={`${s.produced} − ${s.consumed} = ${s.produced - s.consumed} = occupancy ${s.count}`} />
        <Check ok={s.fifoViolations === 0 && s.boundViolations === 0} label="FIFO & bounds (checked in engine)"
          expr={`fifo violations ${s.fifoViolations} · bound violations ${s.boundViolations}`} />
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-neutral-400">
        In-transit = a thread holding a semaphore token between its wait() and its signal(). Semaphore values and blocked-thread counts are tracked alongside every real acquire()/release().
      </p>
    </section>
  );
}
