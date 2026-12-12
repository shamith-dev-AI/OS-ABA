import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { EngineState } from '../types';
import { SectionHead } from './ui';

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

const STAFF: Record<string, string> = { P1: 'Kitchen Staff 1', P2: 'Kitchen Staff 2' };

function Banner({ s }: { s: EngineState }) {
  let tone = 'border-emerald-200 bg-emerald-50 text-emerald-800', title = 'Counter flowing', sub = 'Producers and consumers can both proceed.';
  if (!s.started) { tone = 'border-line bg-canvas text-neutral-600'; title = 'Engine idle'; sub = 'Press Start simulation to create the 4 threads.'; }
  else if (s.waitingEmpty > 0) { tone = 'border-red-200 bg-red-50 text-red-700'; title = 'BUFFER FULL – PRODUCER WAITING'; sub = `${s.waitingEmpty} kitchen thread${s.waitingEmpty > 1 ? 's' : ''} blocked in empty.acquire(). A collection will wake ${s.waitingEmpty > 1 ? 'one of them' : 'it'}.`; }
  else if (s.waitingFull > 0) { tone = 'border-red-200 bg-red-50 text-red-700'; title = 'BUFFER EMPTY – CONSUMER WAITING'; sub = `${s.waitingFull} delivery thread${s.waitingFull > 1 ? 's' : ''} blocked in full.acquire(). A new order will wake ${s.waitingFull > 1 ? 'one of them' : 'it'}.`; }
  else if (s.count === s.capacity) { tone = 'border-amber-200 bg-amber-50 text-amber-800'; title = 'Counter full'; sub = 'empty = 0. The next producer to arrive will block.'; }
  else if (s.count === 0) { tone = 'border-amber-200 bg-amber-50 text-amber-800'; title = 'Counter empty'; sub = 'full = 0. The next consumer to arrive will block.'; }
  return (
    <motion.div layout className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-xl border px-4 py-2.5 ${tone}`}>
      <span className="text-sm font-semibold tracking-tight">{title}</span>
      <span className="text-xs opacity-80">{sub}</span>
    </motion.div>
  );
}

export default function BufferVisualization({ state }: { state: EngineState | null }) {
  const now = useNow();
  if (!state) return <section className="card h-[320px] animate-pulse bg-canvas" />;
  const s = state;
  const queuePos = (i: number) => (i - s.out + s.capacity) % s.capacity;

  return (
    <section id="counter" className="card scroll-mt-6 p-5 sm:p-6">
      <SectionHead eyebrow="Pickup counter · bounded buffer" title={`${s.count} of ${s.capacity} slots occupied`}
        right={<div className="flex flex-wrap gap-2 font-mono text-[11px] text-neutral-500">
          <span className="rounded-full border border-line bg-canvas px-2.5 py-1"><b className="font-medium text-brand-600">in</b> = {s.in}</span>
          <span className="rounded-full border border-line bg-canvas px-2.5 py-1"><b className="font-medium text-sky-600">out</b> = {s.out}</span>
          <span className="hidden rounded-full border border-line bg-canvas px-2.5 py-1 sm:inline">(i + 1) % {s.capacity}</span>
        </div>} />

      <Banner s={s} />

      <div className="mt-5 grid grid-cols-5 gap-2 sm:gap-3">
        {s.buffer.map((slot, i) => {
          const isIn = s.started && i === s.in;
          const isOut = s.started && i === s.out && s.count > 0;
          return (
            <div key={slot.slot} className="flex min-w-0 flex-col items-center gap-1.5">
              <div className="flex h-5 items-center">
                {isIn && <motion.span layoutId="in-ptr" className="rounded-full bg-brand-50 px-2 font-mono text-[10px] font-semibold text-brand-600 ring-1 ring-brand-200">↓ in</motion.span>}
              </div>
              <div className={`relative h-36 w-full overflow-hidden rounded-2xl border sm:h-40 ${slot.orderId ? 'border-brand-200 bg-brand-50/40' : 'border-dashed border-neutral-300 bg-canvas'}`}>
                <span className="absolute left-2 top-1.5 font-mono text-[9px] font-medium text-neutral-400 sm:left-3 sm:top-2 sm:text-[10px]"><span className="hidden sm:inline">SLOT </span>{slot.slot}</span>
                {!slot.orderId && (
                  <div className="flex h-full items-center justify-center text-[9px] font-medium uppercase tracking-wider text-neutral-400 sm:text-xs sm:tracking-[.18em]">Empty</div>
                )}
                <AnimatePresence mode="popLayout">
                  {slot.orderId && (
                    <motion.div key={slot.orderId}
                      initial={{ y: -90, opacity: 0, scale: 0.9 }}
                      animate={{ y: 0, opacity: 1, scale: 1 }}
                      exit={{ y: 110, opacity: 0, scale: 0.92, transition: { duration: 0.4 } }}
                      transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                      className={`absolute inset-1.5 top-6 flex flex-col justify-between rounded-xl p-2 sm:inset-2 sm:top-7 sm:p-3 ${isOut ? 'bg-neutral-950 text-white shadow-lift' : 'bg-white text-neutral-900 shadow-card ring-1 ring-brand-200'}`}>
                      <div>
                        <div className={`text-[9px] font-medium uppercase tracking-wider sm:text-[10px] ${isOut ? 'text-brand-300' : 'text-brand-600'}`}>Order</div>
                        <div className="text-lg font-semibold leading-none tracking-tight sm:text-2xl">#{slot.orderId}</div>
                      </div>
                      <div className="space-y-0.5 text-[9px] leading-tight sm:text-[11px]">
                        <div className={`hidden truncate sm:block ${isOut ? 'text-neutral-300' : 'text-neutral-500'}`}>{STAFF[slot.producer ?? ''] ?? slot.producer}</div>
                        <div className={isOut ? 'text-neutral-400' : 'text-neutral-400'}>{slot.placedAt ? `${Math.max(0, Math.round((now - slot.placedAt) / 1000))}s ready` : ''}</div>
                        <div className={`rounded-full px-1 py-0.5 text-center font-medium ${isOut ? 'bg-brand-500 text-white' : 'bg-neutral-100 text-neutral-600'}`}>
                          {isOut ? 'Next out' : `Queue ${queuePos(i) + 1}`}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              <div className="flex h-5 items-center">
                {isOut && <motion.span layoutId="out-ptr" className="rounded-full bg-sky-50 px-2 font-mono text-[10px] font-semibold text-sky-600 ring-1 ring-sky-200">↑ out</motion.span>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-neutral-100">
        <motion.div className={`h-full rounded-full ${s.count === s.capacity ? 'bg-red-500' : 'bg-gradient-to-r from-brand-400 to-brand-600'}`}
          animate={{ width: `${(s.count / s.capacity) * 100}%` }} transition={{ type: 'spring', stiffness: 120, damping: 20 }} />
      </div>
    </section>
  );
}
