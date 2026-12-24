import { useEffect } from 'react';

// Keeps the screen on while a session runs: with it off, a phone stops the page and the bells with it.
// The browser takes the lock back when the page is hidden, so it is asked for again on return.
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return undefined;
    let lock = null;
    let done = false;
    async function acquire() {
      if (done || document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) next.release();
        else lock = next;
      } catch { /* low battery or not allowed: the session goes on without it */ }
    }
    acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', acquire);
      lock?.release();
    };
  }, [active]);
}
