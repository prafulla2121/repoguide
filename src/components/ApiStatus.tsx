'use client';

import { useEffect, useState } from 'react';

type State = 'checking' | 'ok' | 'waking' | 'not-configured' | 'down';

const POLL_MS = 4000;
const GIVE_UP_AFTER = 30; // about two minutes; Render free cold starts take ~1 minute

/** Banner shown while the free Render API wakes up (it sleeps after 15 idle minutes). */
export default function ApiStatus() {
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const check = async () => {
      tries += 1;
      let next: State = 'waking';
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        next = ((await res.json()).state as State) || 'waking';
      } catch {
        next = 'waking';
      }
      if (stopped) return;
      if (next === 'waking' && tries >= GIVE_UP_AFTER) next = 'down';
      setState(next);
      if (next === 'waking') timer = setTimeout(check, POLL_MS);
    };
    check();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  if (state === 'ok' || state === 'checking') return null;
  const text = {
    waking: 'The free API server is waking up. This takes about a minute after it has been idle. You can keep reading meanwhile.',
    'not-configured': 'This preview is not connected to the RepoGuide API yet, so mapping repos is turned off.',
    down: 'The RepoGuide API is not answering. Try again in a few minutes.',
  }[state];

  return (
    <div role="status" aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto sm:max-w-md z-[60] rounded-[10px] rg-sign px-4 py-3 text-sm shadow-custom flex gap-3 items-start">
      <span aria-hidden="true" className={`mt-1 inline-block w-3 h-3 rounded-full shrink-0 border-2 border-[var(--on-sign)] ${state === 'waking' ? 'bg-[var(--line-4)] animate-pulse' : 'bg-[var(--line-1)]'}`} />
      <span>{text}</span>
    </div>
  );
}
