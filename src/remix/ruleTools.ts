import {
  parseRule,
  changeRules,
  writeRule,
  ruleLimits,
  type Rule,
} from './rules.ts';
import type { ToolCall } from './toolDefinitions.ts';
import { object } from './edits.ts';
import type { RuleSpan } from './ruleEngine.ts';
import { ruleErrors, ruleStorageErrors } from './messages.en-US.ts';
import type { RuleMatch, RuleRunner } from '../grading/document.ts';

export type RuleDraft = {
  id: string;
  rule: Rule;
  previous: Rule | null;
  sample: string;
  matches: RuleSpan[];
};

export type RuleState = {
  rules?: Rule[];
  disabled: string[];
  preview?: RuleDraft;
  paused: boolean;
  show: (preview?: RuleDraft) => void;
  commit: (rules: Rule[], removed?: string) => void;
};

function checkId(id: string) {
  return 'custom-' + id;
}

export function ruleInfo({ id, name, description, color }: Rule) {
  return { id: checkId(id), name, description, color };
}

async function evaluate(source: string, text: string, signal?: AbortSignal) {
  const { evaluateRule } = await import('./ruleRuntime.ts');
  return evaluateRule(source, text, signal);
}

// Live checks and previews share a sandbox, but only caller-supplied samples
// can reach the tool response. Never forward a failure from live writing.
export function runChecks(
  current: () => RuleState,
  run = evaluate
): RuleRunner {
  return async (text) => {
    const { rules, disabled } = current();
    const issues: RuleMatch[] = [];
    const ruleErrors: string[] = [];
    let units = 0;
    for (const rule of rules ?? []) {
      const type = checkId(rule.id);
      if (disabled.includes(type)) continue;
      if (current().rules !== rules || current().disabled !== disabled) break;
      if (text.length > ruleLimits.text) {
        ruleErrors.push(type);
        continue;
      }
      try {
        const ranges = await run(rule.source, text);
        const size = ranges.reduce(
          (total, { start, end }) => total + end - start,
          0
        );
        if (issues.length + ranges.length > 1000 || units + size > 1_000_000) {
          ruleErrors.push(type);
          continue;
        }
        units += size;
        for (const { start, end } of ranges) issues.push({ type, start, end });
      } catch {
        ruleErrors.push(type);
      }
    }
    return {
      issues: issues.sort((a, b) => a.start - b.start || a.end - b.end),
      ruleErrors,
    };
  };
}

export function createRuleTools(
  current: () => RuleState,
  run = evaluate,
  write = writeRule
): ToolCall {
  let busy = false;
  return async (name, input, signal) => {
    const state = current();
    const { rules, preview } = state;
    if (signal?.aborted || !rules) return { error: ruleStorageErrors.access };
    if (!object(input)) return { error: 'Invalid rule arguments.' };
    const saved = rules.find((rule) => rule.id === input.id);
    const pending =
      preview && preview.rule.id === input.id ? preview.rule : undefined;
    if (name === 'list_rules') {
      return {
        rules: rules.map(({ id, name, description, color }) => ({
          id,
          name,
          description,
          color,
          enabled: !state.disabled.includes(checkId(id)),
        })),
        preview: preview
          ? { previewId: preview.id, rule: preview.rule.id }
          : null,
      };
    }
    if (name === 'read_rule') {
      return saved || pending
        ? { saved: saved ?? null, draft: pending ?? null }
        : { error: 'Unknown rule ID.' };
    }
    if (busy || state.paused)
      return { error: 'Finish the current action in gt.page first.' };
    busy = true;
    try {
      if (name === 'discard_rule_preview') {
        if (input.previewId !== undefined && input.previewId !== preview?.id)
          return { error: 'The rule preview changed. Check list_rules.' };
        if (preview) state.show();
        return { discarded: !!preview };
      }
      if (name === 'save_rule') {
        if (!preview || input.previewId !== preview.id)
          return { error: 'Supply the exact current rule preview ID.' };
        const updated = await write(preview.previous, preview.rule);
        current().commit(updated);
        return { saved: preview.rule.id };
      }
      if (name === 'delete_rule') {
        if (!saved || preview)
          return { error: 'Discard any preview and supply a saved rule ID.' };
        const updated = await write(saved, null);
        current().commit(updated, checkId(saved.id));
        return { deleted: saved.id };
      }
      const sample = input.sample;
      if (
        typeof sample !== 'string' ||
        !sample.trim() ||
        sample.length > ruleLimits.sample
      )
        return { error: 'Supply a nonempty sample up to 4,000 characters.' };
      if (name === 'test_rule') {
        const source = input.source;
        if (typeof source !== 'string') return { error: ruleErrors.syntax };
        if (source.length > ruleLimits.source)
          return { error: ruleErrors.input };
        return { matches: await run(source, sample, signal) };
      }
      if (preview && !pending)
        return { error: 'Save or discard the other pending rule first.' };
      let rule: Rule;
      switch (name) {
        case 'create_rule':
          if (saved) return { error: 'Rule already exists. Use update_rule.' };
          rule = parseRule(input);
          break;
        case 'update_rule':
          if (!pending && !saved) return { error: 'Unknown rule ID.' };
          rule = parseRule({ ...(pending ?? saved), ...input });
          break;
        case 'preview_rule':
          if (!pending && !saved) return { error: 'Unknown rule ID.' };
          rule = pending ?? saved!;
          break;
        default:
          return { error: 'Unknown rule tool.' };
      }
      const previous = saved ?? null;
      changeRules(rules, previous, rule);
      const matches = await run(rule.source, sample, signal);
      const now = current();
      if (
        signal?.aborted ||
        now.paused ||
        now.rules !== rules ||
        now.preview !== preview
      )
        return { error: 'Rule preview canceled. Check list_rules.' };
      const id = crypto.randomUUID();
      now.show({ id, rule, previous, sample, matches });
      return { previewId: id, rule: rule.id, matches, saved: false };
    } catch (error) {
      return {
        error: error instanceof Error ? error.message : ruleErrors.failed,
      };
    } finally {
      busy = false;
    }
  };
}
