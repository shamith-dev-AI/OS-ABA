import { motion } from 'framer-motion';
import type { EngineState, ThreadInfo } from '../types';
import { Icon, STATE_STYLE, SectionHead, StateBadge } from './ui';

function Lane({ t, paused }: { t: ThreadInfo; paused: boolean }) {
  const inCS = t.state === 'PRODUCING' || t.state === 'CONSUMING';
  const P = t.role === 'producer';
  const detail = t.state === 'BLOCKED' ? `${P ? 'empty' : 'full'}.acquire()` : STATE_STYLE[t.state].detail;
  const tone = t.state === 'BLOCKED' ? 'border-red-200 bg-red-50/60' : inCS ? 'border-emerald-200 bg-emerald-50/60' : t.state === 'WAITING' ? 'border-amber-200 bg-amber-50/50' : 'border-line bg-white';
  return (
    <motion.div layout className={`relative overflow-hidden rounded-xl border p-3 ${tone}`}>
      {inCS && <motion.div className="absolute inset-x-0 bottom-0 h-0.5 bg-emerald-500" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.35 }} style={{ originX: 0 }} />}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${P ? 'bg-brand-50 text-brand-600' : 'bg-sky-50 text-sky-600'}`}><Icon name={P ? 'chef' : 'bike'} className="h-4 w-4" /></span>
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-neutral-900">{t.name}</div>
            <div className="font-mono text-[10px] text-neutral-400">thread {t.id}</div>
          </div>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-neutral-400">{t.order ? `#${t.order} · ` : ''}{t.ops} ops</span>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="truncate font-mono text-[11px] text-neutral-500">{detail}</span>
        <StateBadge state={t.state} paused={paused} />
      </div>
    </motion.div>
  );
}

export default function ThreadMonitor({ state }: { state: EngineState | null }) {
  if (!state) return <section className="card h-full min-h-[300px] animate-pulse bg-canvas" />;
  const prod = state.threads.filter((t) => t.role === 'producer');
  const cons = state.threads.filter((t) => t.role === 'consumer');
  return (
    <section id="threads" className="card scroll-mt-6 p-5 sm:p-6">
      <SectionHead eyebrow="Concurrency" title="Thread activity" desc="Four threads share one mutex. Only the holder can touch the counter." />
      <div className="mb-4 flex flex-wrap gap-1.5">
        {(['RUNNING', 'WAITING', 'BLOCKED', 'PRODUCING', 'CONSUMING'] as const).map((k) => <StateBadge key={k} state={k} />)}
      </div>
      <div className="grid items-center gap-3 md:grid-cols-[1fr_auto_1fr]">
        <div className="min-w-0 space-y-2">{prod.map((t) => <Lane key={t.id} t={t} paused={state.paused} />)}</div>
        <div className="flex flex-row items-center justify-center gap-3 md:flex-col">
          <motion.div
            animate={state.mutexLocked ? { scale: [1, 1.05, 1] } : { scale: 1 }}
            transition={{ repeat: state.mutexLocked ? Infinity : 0, duration: 1.2 }}
            className={`flex h-20 w-20 flex-col items-center justify-center rounded-2xl ${state.mutexLocked ? 'bg-neutral-950 text-white shadow-lift' : 'border border-dashed border-neutral-300 bg-canvas text-emerald-600'}`}>
            <Icon name={state.mutexLocked ? 'lock' : 'unlock'} className="h-7 w-7" />
            <span className={`mt-1 font-mono text-[10px] font-semibold ${state.mutexLocked ? 'text-brand-300' : ''}`}>{state.mutexLocked ? state.mutexHolder : 'FREE'}</span>
          </motion.div>
          <div className="text-center font-mono text-[10px] leading-tight text-neutral-400">
            mutex<br />{state.waitingMutex} waiting<br />{state.mutexContention} contended
          </div>
        </div>
        <div className="min-w-0 space-y-2">{cons.map((t) => <Lane key={t.id} t={t} paused={state.paused} />)}</div>
      </div>
    </section>
  );
}
