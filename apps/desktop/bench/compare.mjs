import { summarize, typingP95, typingStages } from './metrics.mjs';

// Match the grader's 25% margin, with a floor for fast baselines.
const margin = 0.25;
const minimumMs = 10;

function report(trials) {
  return { results: summarize(trials), stages: typingStages(trials) };
}

export async function compareTyping(measure, runs) {
  if (!Number.isSafeInteger(runs) || runs < 3)
    throw new Error('Use at least three pairs for a desktop comparison');
  let baseFirst = true;
  async function round(count) {
    const trials = { base: [], head: [] };
    const pairs = [];
    for (let i = 0; i < count; i++) {
      // Alternate which build goes first to share warm-up and runner drift.
      const order = baseFirst ? ['base', 'head'] : ['head', 'base'];
      baseFirst = !baseFirst;
      for (const build of order) trials[build].push(await measure(build));
      const base = typingP95(trials.base[i]);
      const head = typingP95(trials.head[i]);
      const slower = head - base > Math.max(minimumMs, base * margin);
      pairs.push({ base, head, slower });
    }
    return {
      base: report(trials.base),
      head: report(trials.head),
      pairs,
      slower: pairs.filter((pair) => pair.slower).length > count / 2,
    };
  }

  const rounds = [await round(runs)];
  if (rounds[0].slower) rounds.push(await round(runs + 2));
  return { rounds, regressed: rounds.at(-1).slower };
}

export function failedChecks(results, comparison) {
  return results.filter((row) =>
    comparison && row.metric === 'typing' ? comparison.regressed : row.exceeded
  );
}

export function comparisonSummary(comparison, cpu) {
  const lines = [
    '### Desktop typing on ' + cpu,
    '',
    `A slowdown must exceed both ${margin * 100}% and ${minimumMs} ms in a majority of pairs, then repeat in a fresh round.`,
    '',
    '| Round | Build | Typing p95 | Target | Key to input | Input to frame | Frame to task |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const [index, round] of comparison.rounds.entries()) {
    for (const build of ['base', 'head']) {
      const { results, stages } = round[build];
      const { p95, limit, exceeded } = results.find(
        (r) => r.metric === 'typing'
      );
      const target = exceeded ? `**over ${limit}**` : limit;
      lines.push(
        `| ${index + 1} | ${build} | ${p95} | ${target} | ${stages.keyToInput} | ${stages.inputToFrame} | ${stages.frameToTask} |`
      );
    }
  }
  lines.push(
    '',
    'All values are p95 in ms. Each pair below shows base → head.'
  );
  for (const [index, { pairs }] of comparison.rounds.entries()) {
    const times = pairs.map(({ base, head, slower }) => {
      const pair = `${base.toFixed(1)} → ${head.toFixed(1)}`;
      return slower ? '**' + pair + '**' : pair;
    });
    lines.push(`- Round ${index + 1} — ${times.join(', ')}`);
  }
  lines.push(
    '',
    comparison.regressed
      ? '**Typing regression confirmed.**'
      : 'No confirmed typing regression.',
    ''
  );
  return lines.join('\n');
}
