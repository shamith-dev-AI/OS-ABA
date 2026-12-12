import { motion } from 'framer-motion';
import type { ThreadStateName } from '../types';

export const STATE_STYLE: Record<ThreadStateName, { label: string; cls: string; dot: string; detail: string }> = {
  STOPPED:   { label: 'Stopped',   cls: 'bg-neutral-100 text-neutral-500 ring-neutral-200', dot: 'bg-neutral-400', detail: 'thread not created' },
  RUNNING:   { label: 'Running',   cls: 'bg-sky-50 text-sky-700 ring-sky-200',              dot: 'bg-sky-500',     detail: 'alive, awaiting next job' },
  BLOCKED:   { label: 'Blocked',   cls: 'bg-red-50 text-red-700 ring-red-200',              dot: 'bg-red-500',     detail: 'asleep in acquire()' },
  WAITING:   { label: 'Waiting',   cls: 'bg-amber-50 text-amber-700 ring-amber-200',        dot: 'bg-amber-500',   detail: 'in mutex.acquire()' },
  PRODUCING: { label: 'Producing', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200',  dot: 'bg-emerald-500', detail: 'critical section: insert' },
  CONSUMING: { label: 'Consuming', cls: 'bg-emerald-50 text-emerald-700 ring-emerald-200',  dot: 'bg-emerald-500', detail: 'critical section: remove' },
};

export function StateBadge({ state, paused }: { state: ThreadStateName; paused?: boolean }) {
  const s = STATE_STYLE[state];
  const showPaused = paused && state === 'RUNNING';
  const active = state === 'PRODUCING' || state === 'CONSUMING' || state === 'BLOCKED';
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ring-inset ${showPaused ? 'bg-neutral-100 text-neutral-600 ring-neutral-200' : s.cls}`}>
      <span className="relative flex h-1.5 w-1.5">
        {active && <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-60 ${s.dot}`} />}
        <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${showPaused ? 'bg-neutral-400' : s.dot}`} />
      </span>
      {showPaused ? 'Paused' : s.label}
    </span>
  );
}

export function Stat({ label, value, tone = 'default', sub }: { label: string; value: React.ReactNode; tone?: 'default' | 'brand' | 'ok' | 'stop'; sub?: string }) {
  const color = { default: 'text-neutral-950', brand: 'text-brand-600', ok: 'text-emerald-600', stop: 'text-red-600' }[tone];
  return (
    <div className="min-w-0 rounded-xl border border-line bg-canvas px-3 py-2.5">
      <div className="truncate text-[11px] font-medium text-neutral-500">{label}</div>
      <motion.div key={String(value)} initial={{ opacity: 0.4, y: -3 }} animate={{ opacity: 1, y: 0 }}
        className={`text-2xl font-semibold tabular-nums tracking-tight ${color}`}>
        {value}
      </motion.div>
      {sub && <div className="text-[11px] text-neutral-400">{sub}</div>}
    </div>
  );
}

export function SectionHead({ eyebrow, title, desc, right }: { eyebrow: string; title: string; desc?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <div className="eyebrow">{eyebrow}</div>
        <h2 className="h-section mt-1">{title}</h2>
        {desc && <p className="mt-1 text-sm text-neutral-500">{desc}</p>}
      </div>
      {right}
    </div>
  );
}

type IconName = 'chef' | 'bike' | 'lock' | 'unlock' | 'play' | 'pause' | 'reset' | 'plus' | 'bag' | 'bolt' | 'cpu' | 'arrow';
export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const paths: Record<IconName, JSX.Element> = {
    chef: <><path {...p} d="M7 14v5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-5" /><path {...p} d="M7 14a4 4 0 1 1 1.5-7.7A4 4 0 0 1 15.5 6.3 4 4 0 1 1 17 14Z" /><path {...p} d="M7 17h10" /></>,
    bike: <><circle {...p} cx="5.5" cy="17" r="3" /><circle {...p} cx="18.5" cy="17" r="3" /><path {...p} d="M5.5 17 9 9h5l4.5 8M9 9 7.5 6H5m9 3 2-3h2" /></>,
    lock: <><rect {...p} x="5" y="11" width="14" height="9" rx="2" /><path {...p} d="M8 11V8a4 4 0 0 1 8 0v3" /></>,
    unlock: <><rect {...p} x="5" y="11" width="14" height="9" rx="2" /><path {...p} d="M8 11V8a4 4 0 0 1 7.5-2" /></>,
    play: <path {...p} d="M7 5v14l11-7Z" />,
    pause: <path {...p} d="M8 5v14M16 5v14" />,
    reset: <><path {...p} d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" /><path {...p} d="M4 4v4.5h4.5" /></>,
    plus: <path {...p} d="M12 5v14M5 12h14" />,
    bag: <><path {...p} d="M6 8h12l-1 12H7Z" /><path {...p} d="M9 8V6a3 3 0 0 1 6 0v2" /></>,
    bolt: <path {...p} d="M13 3 5 14h6l-1 7 8-11h-6Z" />,
    cpu: <><rect {...p} x="7" y="7" width="10" height="10" rx="1.5" /><path {...p} d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>,
    arrow: <path {...p} d="M9 6l6 6-6 6" />,
  };
  return <svg viewBox="0 0 24 24" className={className} aria-hidden>{paths[name]}</svg>;
}

/** Brand mark: black tile with an orange counter bar (echoes the reference's monogram). */
export function Logo({ size = 32, invert = false }: { size?: number; invert?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" fill={invert ? '#fff' : '#0a0a0a'} />
      <path d="M9 9h9a5 5 0 0 1 0 10h-4" fill="none" stroke={invert ? '#0a0a0a' : '#fff'} strokeWidth="2.6" strokeLinecap="round" />
      <rect x="7" y="21" width="18" height="3.4" rx="1.7" fill="#ff6b2c" />
    </svg>
  );
}
