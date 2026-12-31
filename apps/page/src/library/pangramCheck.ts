import { Grader } from 'gt-grader';
import { definePlugin } from 'gt-grader/plugins';
import { formatMessage, locale, UserError } from '../editor/locale.ts';
import type { Snapshot, ExternalMatch } from '../grading/document.ts';
import { scanPangram, pangramProblems } from './pangram.ts';
import { maxPangramLength, type PangramConfidence } from './pangramProtocol.ts';
import { pangram } from './messages.en-US.ts';

const percent = new Intl.NumberFormat(locale, {
  style: 'percent',
  maximumFractionDigits: 1,
  roundingMode: 'floor',
});

function describe(confidence: PangramConfidence) {
  if (typeof confidence !== 'number') return pangram.levels[confidence];
  const value =
    confidence >= 0.9995
      ? '>' + percent.format(0.999)
      : percent.format(confidence);
  return formatMessage(pangram.confidence, { confidence: value });
}

// Keep the grader's UTF-16 positions while withholding inline code and
// expressions. Block code is already absent from the writing projection.
function scanText({ text, opaque }: Snapshot) {
  if (text.length > maxPangramLength) return;
  let start = 0;
  const parts: string[] = [];
  for (const gap of opaque) {
    parts.push(text.slice(start, gap.start), ' '.repeat(gap.end - gap.start));
    start = gap.end;
  }
  parts.push(text.slice(start));
  const prose = parts.join('');
  return prose.trim() ? prose : '';
}

// This separate async grader contributes issues only. The editor's
// local grading session keeps its score, cache and update cadence.
export async function gradePangram(
  snapshot: Snapshot,
  request: AbortSignal,
  detect = scanPangram
): Promise<ExternalMatch[]> {
  request.throwIfAborted();
  const prose = scanText(snapshot);
  if (prose === undefined) throw new UserError(pangramProblems.invalid);
  if (!prose) throw new UserError(pangram.empty);
  let problem: UserError | undefined;
  const plugin = definePlugin<{
    likelyAI: { confidence?: PangramConfidence };
  }>()({
    name: 'pangram',
    scope: 'document',
    mode: 'async',
    async run({ text, signal }) {
      const active = AbortSignal.any([signal, request]);
      try {
        const ranges = await detect(text, active);
        active.throwIfAborted();
        return ranges.map(({ start, end, ...data }) => ({
          type: 'likelyAI' as const,
          range: { start, end },
          data,
        }));
      } catch (error) {
        // gradeAsync aggregates plugin failures. Preserve the host's safe
        // diagnostic without inspecting or exposing the raw failure details.
        if (error instanceof UserError) problem = error;
        throw error;
      }
    },
  });
  const result = await new Grader({ plugins: [plugin] })
    .gradeAsync(prose)
    .catch((error: unknown) => {
      request.throwIfAborted();
      throw problem ?? error;
    });
  request.throwIfAborted();
  return result.issues.map(({ type, range, data }) => ({
    type,
    ...range,
    ...(data.confidence !== undefined && { advice: describe(data.confidence) }),
  }));
}
