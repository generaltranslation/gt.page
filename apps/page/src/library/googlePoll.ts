// Schedule from the start of a request, so a slow response doesn't incur
// another entire interval. A hidden tab does no work until it becomes visible.
export function watchGoogle(
  refresh: () => void | Promise<void | number>,
  interval = 350,
  visibility: Pick<
    Document,
    'hidden' | 'addEventListener' | 'removeEventListener'
  > = document
) {
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout>;
  const paused = () => stopped || visibility.hidden;
  async function poll() {
    clearTimeout(timer);
    if (running || paused()) return;
    running = true;
    const start = Date.now();
    let delay = interval;
    try {
      // A changed document needs two requests. Respect the longer interval
      // for that pair directly instead of skipping the next scheduled tick.
      const requested = await refresh();
      if (typeof requested === 'number') delay = Math.max(delay, requested);
    } finally {
      running = false;
      if (!paused())
        timer = setTimeout(wake, Math.max(0, delay - (Date.now() - start)));
    }
  }
  function wake() {
    void poll();
  }
  visibility.addEventListener('visibilitychange', wake);
  wake();
  return () => {
    stopped = true;
    clearTimeout(timer);
    visibility.removeEventListener('visibilitychange', wake);
  };
}
