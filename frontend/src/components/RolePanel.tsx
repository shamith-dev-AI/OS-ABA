import { AnimatePresence, motion } from 'framer-motion';
import type { Command, EngineState } from '../types';
import { Icon, StateBadge, Stat } from './ui';

interface Props { state: EngineState | null; send: (c: Command) => void; role: 'producer' | 'consumer' }

/** Shared layout for the Kitchen Staff (producer) and Delivery Agent (consumer) panels. */
export function RolePanel({ state, send, role }: Props) {
  const P = role === 'producer';
  const threads = state?.threads.filter((t) => t.role === role) ?? [];
  const waiting = P ? state?.waitingEmpty ?? 0 : state?.waitingFull ?? 0;
  const pending = P ? state?.pendingAdd ?? 0 : state?.pendingCollect ?? 0;
  const active = threads.some((t) => t.state === (P ? 'PRODUCING' : 'CONSUMING'));
  const sem = P ? 'empty' : 'full';

  return (
    <section className={`card flex flex-col gap-4 p-5 transition-shadow ${waiting ? 'shadow-danger' : active ? 'shadow-brand' : ''}`}>
      <header className="flex items-start gap-3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${P ? 'bg-brand-50 text-brand-600' : 'bg-sky-50 text-sky-600'}`}>
          <Icon name={P ? 'chef' : 'bike'} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="eyebrow">{P ? 'Producers' : 'Consumers'}</div>
          <h2 className="text-lg font-semibold tracking-tight text-neutral-950">{P ? 'Kitchen staff' : 'Delivery agents'}</h2>
          <p className="mt-0.5 font-mono text-[11px] leading-snug text-neutral-400">{P ? 'wait(empty) → lock → insert → unlock → signal(full)' : 'wait(full) → lock → remove → unlock → signal(empty)'}</p>
        </div>
        <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${active ? 'animate-pulse bg-emerald-500' : waiting ? 'bg-red-500' : 'bg-neutral-300'}`} title="activity" />
      </header>

      <button className={`${P ? 'btn-dark' : 'btn-brand'} w-full py-3`}
        disabled={!state?.started || pending >= 20}
        onClick={() => send({ cmd: P ? 'ADD' : 'COLLECT' })}>
        <Icon name={P ? 'plus' : 'bag'} className="h-4 w-4" />
        {P ? 'Add order' : 'Collect order'}
        {state?.started && <span className="font-mono text-xs opacity-70">{P ? `next #${state.nextOrderId}` : state.count ? `oldest #${state.lastConsumed + 1}` : 'none ready'}</span>}
      </button>

      <AnimatePresence>
        {waiting > 0 && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-xl border border-red-200 bg-red-50 px-3 py-2.5">
            <div className="text-sm font-semibold tracking-tight text-red-700">
              {P ? 'BUFFER FULL – PRODUCER WAITING' : 'BUFFER EMPTY – CONSUMER WAITING'}
            </div>
            <div className="mt-0.5 font-mono text-[11px] text-red-600/80">{waiting} thread(s) blocked on {sem}.acquire()</div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-3 gap-2">
        <Stat label={P ? 'Produced' : 'Consumed'} value={P ? state?.produced ?? 0 : state?.consumed ?? 0} tone={P ? 'brand' : 'default'} />
        <Stat label="Blocked now" value={waiting} tone={waiting ? 'stop' : 'default'} />
        <Stat label="Queued" value={pending} sub="manual" />
      </div>

      <ul className="divide-y divide-line rounded-xl border border-line">
        {threads.map((t) => (
          <li key={t.id} className="flex items-center justify-between gap-2 px-3 py-2.5">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-neutral-900">{t.name}</div>
              <div className="font-mono text-[11px] text-neutral-400">{t.id} · {t.ops} {P ? 'placed' : 'collected'}{t.order ? ` · #${t.order}` : ''}</div>
            </div>
            <StateBadge state={t.state} paused={state?.paused} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export const ProducerPanel = (p: Omit<Props, 'role'>) => <RolePanel {...p} role="producer" />;
export const ConsumerPanel = (p: Omit<Props, 'role'>) => <RolePanel {...p} role="consumer" />;
