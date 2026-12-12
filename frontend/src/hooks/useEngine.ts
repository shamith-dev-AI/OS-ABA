import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command, EngineEvent, EngineState } from '../types';

const MAX_LOG = 500;

/** Live connection to the Python engine (via the server's SSE stream). */
export function useEngine() {
  const [state, setState] = useState<EngineState | null>(null);
  const [events, setEvents] = useState<EngineEvent[]>([]);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<EngineEvent[]>([]);

  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onopen = () => setConnected(true);
    es.onerror = () => setConnected(false);
    es.addEventListener('state', (e) => setState(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('history', (e) => setEvents(JSON.parse((e as MessageEvent).data)));
    es.addEventListener('event', (e) => queue.current.push(JSON.parse((e as MessageEvent).data)));
    // Batch log lines per animation frame so bursts don't re-render 50x.
    let raf = 0;
    const flush = () => {
      if (queue.current.length) {
        const batch = queue.current;
        queue.current = [];
        setEvents((prev) => {
          const next = prev.concat(batch);
          return next.length > MAX_LOG ? next.slice(next.length - MAX_LOG) : next;
        });
      }
      raf = requestAnimationFrame(flush);
    };
    raf = requestAnimationFrame(flush);
    return () => { cancelAnimationFrame(raf); es.close(); };
  }, []);

  const send = useCallback(async (command: Command) => {
    try {
      const res = await fetch('/api/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(command),
      });
      if (!res.ok) setError((await res.json()).error ?? 'Command failed');
      else setError(null);
    } catch {
      setError('Server unreachable');
    }
  }, []);

  const clearLog = useCallback(() => setEvents([]), []);
  return { state, events, connected, error, send, clearLog };
}
