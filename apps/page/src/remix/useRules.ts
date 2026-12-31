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
import { loadRules, type Rule } from './rules.ts';
import { ruleInfo, runChecks } from './ruleTools.ts';
import type { Settings, RuleRunner } from '../grading/document.ts';

export function useRules(
  safe: boolean,
  settings: Settings,
  onError: (message: string) => void
) {
  const [rules, setRules] = useState<Rule[]>();
  const current = useRef({ rules, disabled: settings.disabled });
  useLayoutEffect(() => {
    current.current = { rules, disabled: settings.disabled };
  }, [rules, settings.disabled]);
  useEffect(() => {
    if (safe) return;
    let canceled = false;
    loadRules()
      .then((saved) => {
        if (!canceled) setRules(saved);
      })
      .catch((e: unknown) => {
        if (!canceled) onError(userMessage(e, ruleStorageErrors.access));
      });
    return () => {
      canceled = true;
    };
  }, [safe, onError]);
  const run = useCallback<RuleRunner>(
    (text) => runChecks(() => current.current)(text),
    []
  );
  const active = useMemo(
    () =>
      rules?.length ? { ...settings, rules: rules.map(ruleInfo) } : settings,
    [settings, rules]
  );
  return { run, settings: active };
}
