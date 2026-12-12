import { useEffect, useState } from 'react';
import type { Command, EngineState } from '../types';
import { Icon } from './ui';

function SpeedSlider({ label, value, onCommit, disabled }: { label: string; value: number; onCommit: (ms: number) => void; disabled: boolean }) {
  const [local, setLocal] = useState(value);
  const [dragging, setDragging] = useState(false);
  useEffect(() => { if (!dragging) setLocal(value); }, [value, dragging]);
  const commit = () => { setDragging(false); if (local !== value) onCommit(local); };
  return (
    <label className="flex min-w-[150px] flex-1 flex-col gap-1.5">
      <span className="flex justify-between gap-2 whitespace-nowrap text-xs font-medium text-neutral-500">
        {label}<span className="font-mono text-neutral-900">every {(local / 1000).toFixed(1)}s</span>
      </span>
      <input type="range" min={200} max={5000} step={100} value={local} disabled={disabled} aria-label={label}
        onChange={(e) => { setDragging(true); setLocal(Number(e.target.value)); }}
        onPointerUp={commit} onKeyUp={commit} onBlur={() => dragging && commit()} />
    </label>
  );
}

export default function ControlBar({ state, send }: { state: EngineState | null; send: (c: Command) => void }) {
  const started = !!state?.started;
  return (
    <section className="card flex flex-wrap items-center gap-3 p-3 shadow-lift sm:p-4">
      <button className="btn-dark" disabled={!state || started} onClick={() => send({ cmd: 'START' })}>
        Start simulation <Icon name="arrow" className="h-4 w-4" />
      </button>
      <button className="btn-outline" disabled={!started} onClick={() => send({ cmd: state?.paused ? 'RESUME' : 'PAUSE' })}>
        <Icon name={state?.paused ? 'play' : 'pause'} className="h-4 w-4" /> {state?.paused ? 'Resume' : 'Pause'}
      </button>
      <button className="btn-danger" disabled={!state} onClick={() => send({ cmd: 'RESET' })}>
        <Icon name="reset" className="h-4 w-4" /> Reset
      </button>
      <button role="switch" aria-checked={!!state?.auto} disabled={!started}
        onClick={() => send({ cmd: 'AUTO', value: !state?.auto })}
        className={`btn border ${state?.auto ? 'border-brand-300 bg-brand-50 text-brand-700' : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'}`}>
        <span className={`relative h-5 w-9 rounded-full transition ${state?.auto ? 'bg-brand-500' : 'bg-neutral-300'}`}>
          <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${state?.auto ? 'left-[18px]' : 'left-0.5'}`} />
        </span>
        Auto mode {state?.auto ? 'on' : 'off'}
      </button>
      <div className="flex w-full flex-wrap gap-5 border-t border-line pt-3 lg:ml-auto lg:w-auto lg:min-w-[400px] lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
        <SpeedSlider label="Production" value={state?.prodIntervalMs ?? 1800} disabled={!state}
          onCommit={(ms) => send({ cmd: 'SPEED', target: 'producer', ms })} />
        <SpeedSlider label="Consumption" value={state?.consIntervalMs ?? 2400} disabled={!state}
          onCommit={(ms) => send({ cmd: 'SPEED', target: 'consumer', ms })} />
      </div>
    </section>
  );
}
