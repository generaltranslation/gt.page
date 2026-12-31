// Keep budgets generous enough for virtualized CI. Times include the UI and
// the live grader's debounce, so the engine benchmarks have separate limits.
const budgets = {
  coldStart: ['median', 2000],
  typing: ['p95', 50],
  initialGrade: ['median', 500],
  regrade: ['median', 350],
  reopen: ['median', 2000],
};

export function summarize(trials) {
  if (trials.some(({ typing }) => !Array.isArray(typing) || !typing.length))
    throw new Error('Missing typing samples');
  return Object.entries(budgets).map(([metric, [statistic, limit]]) => {
    const times = trials.flatMap((trial) => trial[metric]);
    if (!times.length || times.some((v) => !Number.isFinite(v) || v < 0))
      throw new Error('Missing or invalid timing for ' + metric);
    times.sort((a, b) => a - b);
    const n = times.length;
    const median =
      (times[Math.floor((n - 1) / 2)] + times[Math.floor(n / 2)]) / 2;
    const p95 = times[Math.ceil(0.95 * n) - 1];
    return {
      metric,
      samples: n,
      median: Number(median.toFixed(2)),
      p95: Number(p95.toFixed(2)),
      statistic,
      limit,
      exceeded: { median, p95 }[statistic] > limit,
    };
  });
}
