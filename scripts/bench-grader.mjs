// One process per size so a previous run cannot set the RSS high-water mark.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { Grader } from '../packages/grader/dist/index.js';

const sample = 'The report was quickly reviewed. We sent it home today.\n';
const rounds = 5;

function measure(words) {
  const grader = new Grader();
  const text = sample.repeat(words / 10);
  grader.grade(sample.repeat(500));
  const times = [];
  for (let round = 0; round < rounds; round++) {
    global.gc();
    const start = performance.now();
    const result = grader.grade(text);
    times.push(performance.now() - start);
    assert.equal(result.counts.words, words);
    assert.equal(result.counts.sentences, words / 5);
    assert.equal(result.issues.length, words / 5);
  }
  return {
    words,
    characters: text.length,
    medianMs: Math.round(times.sort((a, b) => a - b)[Math.floor(rounds / 2)]),
    peakProcessMiB: Math.ceil(process.resourceUsage().maxRSS / 1024),
  };
}

if (process.argv[2] === '--measure') {
  console.log(JSON.stringify(measure(Number(process.argv[3]))));
} else {
  const results = [10_000, 100_000, 500_000].map((words) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        ['--expose-gc', import.meta.filename, '--measure', String(words)],
        {
          encoding: 'utf8',
        }
      )
    )
  );
  console.log(
    JSON.stringify({ node: process.version, sample, rounds, results }, null, 2)
  );
}
