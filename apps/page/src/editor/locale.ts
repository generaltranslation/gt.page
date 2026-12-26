// This module also runs inside the offline Customize sandbox.
export const locale = 'en-US';
const numbers = new Intl.NumberFormat(locale);
const plurals = new Intl.PluralRules(locale);

export function formatNumber(value: number) {
  return numbers.format(value);
}

// Substitute once. A title or filename containing braces or dollar signs
// must be displayed literally, never interpreted as part of the template.
export function formatMessage(
  template: string,
  values: Readonly<Record<string, string | number>>
) {
  return template.replace(/\{(\w+)\}/g, (token, key: string) => {
    const value = values[key];
    if (!Object.hasOwn(values, key) || value === undefined) return token;
    return typeof value === 'number' ? formatNumber(value) : value;
  });
}

export function countMessage(
  count: number,
  forms: { one: string; other: string }
) {
  return formatMessage(
    plurals.select(count) === 'one' ? forms.one : forms.other,
    { count }
  );
}
