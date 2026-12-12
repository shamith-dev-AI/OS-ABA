import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { useEngine } from '../hooks/useEngine';
import type { EngineState } from '../types';
import BufferVisualization from './BufferVisualization';
import ConsumerPanel from './ConsumerPanel';
import ControlBar from './ControlBar';
import EventLog from './EventLog';
import MetricsPanel from './MetricsPanel';
import ProducerPanel from './ProducerPanel';
import ScenarioGuide from './ScenarioGuide';
import ThreadMonitor from './ThreadMonitor';
import { Icon, Logo } from './ui';

function Clock() {
  const [t, setT] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setT(new Date()), 1000); return () => clearInterval(i); }, []);
  return <span className="font-mono tabular-nums">{t.toLocaleTimeString([], { hour12: false })}</span>;
}

const NAV = [
  { href: '#counter', label: 'Counter' },
  { href: '#metrics', label: 'Metrics' },
  { href: '#threads', label: 'Threads' },
  { href: '#log', label: 'Event log' },
];

/** Bordered grid of headline numbers, styled like the reference's logo grid. */
function StatStrip({ s }: { s: EngineState | null }) {
  const blocked = (s?.waitingEmpty ?? 0) + (s?.waitingFull ?? 0);
  const cells = [
    { k: 'Capacity', v: s?.capacity ?? 5, sub: 'slots' },
    { k: 'Occupied', v: s?.count ?? 0, sub: 'orders on counter', tone: 'text-brand-600' },
    { k: 'Produced', v: s?.produced ?? 0, sub: 'by kitchen staff' },
    { k: 'Consumed', v: s?.consumed ?? 0, sub: 'by delivery agents' },
    { k: 'Blocked', v: blocked, sub: 'threads in acquire()', tone: blocked ? 'text-red-600' : undefined },
    { k: 'Mutex', v: s?.mutexLocked ? s.mutexHolder : 'Free', sub: s?.mutexLocked ? 'held' : 'unlocked', tone: s?.mutexLocked ? 'text-amber-600' : 'text-emerald-600' },
  ];
  return (
    <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-line bg-white sm:grid-cols-3 lg:grid-cols-6">
      {cells.map((c) => (
        <div key={c.k} className="border-b border-r border-line px-5 py-4 [&:nth-child(2n)]:border-r-0 sm:[&:nth-child(2n)]:border-r sm:[&:nth-child(3n)]:border-r-0 lg:border-b-0 lg:[&:nth-child(3n)]:border-r lg:[&:nth-child(6n)]:border-r-0">
          <div className="text-xs font-medium text-neutral-500">{c.k}</div>
          <motion.div key={String(c.v)} initial={{ opacity: 0.4 }} animate={{ opacity: 1 }}
            className={`mt-1 text-3xl font-semibold tabular-nums tracking-tight ${c.tone ?? 'text-neutral-950'}`}>{c.v}</motion.div>
          <div className="text-[11px] text-neutral-400">{c.sub}</div>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { state, events, connected, error, send, clearLog } = useEngine();
  const live = connected && !!state;
  const status = live ? (state!.started ? (state!.paused ? 'Engine paused' : 'Engine live') : 'Engine ready') : 'No engine';

  return (
    <div className="min-h-screen bg-white">
      {/* ---------- Hero ---------- */}
      <div className="hero-glow relative">
        <nav className="mx-auto flex max-w-[1320px] items-center gap-6 px-4 py-5 sm:px-8">
          <a href="#" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[17px] font-semibold tracking-tight">CounterOS</span>
          </a>
          <div className="mx-auto hidden items-center gap-8 text-sm text-neutral-600 md:flex">
            {NAV.map((n) => <a key={n.href} href={n.href} className="transition hover:text-neutral-950">{n.label}</a>)}
          </div>
          <div className="ml-auto flex items-center gap-2 text-xs md:ml-0">
            <span className="hidden rounded-full bg-white/70 px-3 py-1.5 text-neutral-600 ring-1 ring-black/5 backdrop-blur sm:inline"><Clock /></span>
            <span className={`flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 font-medium shadow-card ring-1 ${live ? 'text-emerald-700 ring-emerald-200' : 'text-red-600 ring-red-200'}`}>
              <span className={`h-2 w-2 rounded-full ${live ? 'animate-pulse bg-emerald-500' : 'bg-red-500'}`} />
              {status}
            </span>
          </div>
        </nav>

        <header className="mx-auto max-w-[1320px] px-4 pb-8 pt-8 text-center sm:px-8 sm:pt-14">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-neutral-600 ring-1 ring-black/5 backdrop-blur">
            <Icon name="cpu" className="h-3.5 w-3.5" /> Operating Systems · Bounded-Buffer Producer–Consumer
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl text-[34px] font-semibold leading-[1.08] tracking-[-0.035em] text-neutral-950 sm:text-5xl">
            Smart Restaurant Order Buffer Management
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-[15px] leading-relaxed text-neutral-600">
            Kitchen staff place orders, delivery agents collect them. A five-slot pickup counter kept in sync with real
            semaphores and a mutex, running live in Python threads.
          </p>
          <div className="mx-auto mt-8 max-w-[1100px] text-left">
            <ControlBar state={state} send={send} />
          </div>
        </header>
      </div>

      {/* ---------- Content ---------- */}
      <main className="mx-auto max-w-[1320px] space-y-5 px-4 pb-16 sm:px-8">
        {(!connected || error) && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700">
            {error ?? 'Not connected to the server. Start it with "python backend/server.py" (port 8080).'}
          </div>
        )}

        <StatStrip s={state} />

        <div className="grid gap-5 xl:grid-cols-[1fr_340px]">
          <BufferVisualization state={state} />
          <ScenarioGuide state={state} send={send} />
        </div>

        <div className="grid gap-5 lg:grid-cols-3">
          <ProducerPanel state={state} send={send} />
          <MetricsPanel state={state} />
          <ConsumerPanel state={state} send={send} />
        </div>

        <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
          <ThreadMonitor state={state} />
          <EventLog events={events} onClear={clearLog} />
        </div>
      </main>

      {/* ---------- Footer ---------- */}
      <footer className="bg-neutral-950 text-white">
        <div className="mx-auto max-w-[1320px] px-4 pb-8 pt-12 sm:px-8">
          <div className="flex items-center gap-4">
            <Logo size={56} invert />
            <span className="text-5xl font-semibold tracking-[-0.04em] sm:text-7xl">CounterOS</span>
          </div>
          <div className="mt-10 grid gap-8 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <div className="font-medium">Project</div>
              <p className="mt-2 text-neutral-400">Smart Restaurant Order Buffer Management System</p>
            </div>
            <div>
              <div className="font-medium">Synchronization</div>
              <ul className="mt-2 space-y-1 font-mono text-[12px] text-neutral-400">
                <li>empty = Semaphore(5)</li><li>full = Semaphore(0)</li><li>mutex = Lock()</li>
              </ul>
            </div>
            <div>
              <div className="font-medium">Threads</div>
              <ul className="mt-2 space-y-1 text-neutral-400">
                <li>Kitchen Staff 1, 2 · producers</li><li>Delivery Agent 1, 2 · consumers</li>
              </ul>
            </div>
            <div>
              <div className="font-medium">Run</div>
              <p className="mt-2 font-mono text-[12px] text-neutral-400">python backend/server.py</p>
            </div>
          </div>
          <div className="mt-10 flex flex-wrap justify-between gap-2 border-t border-white/10 pt-5 text-xs text-neutral-500">
            <span>Bounded-Buffer Producer–Consumer · buffer size 5</span>
            <span>All synchronization runs in backend/producer_consumer.py</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
