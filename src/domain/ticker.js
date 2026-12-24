// A steady clock. In a hidden tab the page's own timers slow down to one a second, and after some
// minutes of silence to one a minute: the bell that ends the session would come late. A worker's do not.
export function startTicker(callback, milliseconds) {
  let worker = null;
  let interval = null;
  const fallback = () => { interval ??= setInterval(callback, milliseconds); };
  try {
    const source = `setInterval(() => postMessage(0), ${Number(milliseconds)});`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = callback;
    worker.onerror = fallback;
    URL.revokeObjectURL(url);
  } catch {
    fallback();
  }
  return () => {
    worker?.terminate();
    clearInterval(interval);
  };
}
