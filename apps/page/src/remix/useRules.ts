import { userMessage } from '../editor/locale.ts';
import { ruleStorageErrors } from './errors.ts';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { loadRules, type Rule } from './rules.ts';
import {
  createRuleTools,
  ruleInfo,
  runChecks,
  type RuleState,
  type RuleDraft,
} from './ruleTools.ts';
import type { Settings, RuleRunner } from '../grading/document.ts';
import type { ToolCall } from './toolDefinitions.ts';

export function useRules(
  safe: boolean,
  paused: boolean,
  settings: Settings,
  onSettings: (next: Settings) => void,
  onError: (message: string) => void
) {
  const [rules, setRules] = useState<Rule[]>();
  const [preview, setPreview] = useState<RuleDraft>();
  const state: RuleState = {
    rules,
    preview,
    paused: safe || paused,
    disabled: settings.disabled,
    show: (next) => flushSync(() => setPreview(next)),
    commit(updated, removed) {
      flushSync(() => {
        if (removed && settings.disabled.includes(removed)) {
          onSettings({
            ...settings,
            disabled: settings.disabled.filter((id) => id !== removed),
          });
        }
        setRules(updated);
        setPreview(undefined);
      });
    },
  };
  const current = useRef(state);
  const error = useRef(onError);
  useLayoutEffect(() => {
    current.current = state;
    error.current = onError;
  });
  useEffect(() => {
    if (safe) return;
    let canceled = false;
    loadRules()
      .then((saved) => {
        if (!canceled) setRules(saved);
      })
      .catch((e: unknown) => {
        if (!canceled) error.current(userMessage(e, ruleStorageErrors.access));
      });
    return () => {
      canceled = true;
    };
  }, [safe]);
  const controller = useRef<ToolCall>(undefined);
  const call = useCallback<ToolCall>((name, args, signal) => {
    controller.current ??= createRuleTools(() => current.current);
    return controller.current(name, args, signal);
  }, []);
  const run = useCallback<RuleRunner>(
    (text) => runChecks(() => current.current)(text),
    []
  );
  const active = useMemo(
    () =>
      rules?.length ? { ...settings, rules: rules.map(ruleInfo) } : settings,
    [settings, rules]
  );
  return { call, run, preview, settings: active };
}
