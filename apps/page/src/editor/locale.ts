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

// Use complete, independently translatable sentences. Include only known facts
// and always give the reader a next step, even if it is a workaround.
export type ErrorMessage = {
  whatHappened: string;
  why?: string;
  reassurance?: string;
} & ({ fix: string; wayOut?: string } | { fix?: string; wayOut: string });

export type ErrorCatalog = Readonly<Record<string, ErrorMessage>>;

export function formatError({
  whatHappened,
  why,
  reassurance,
  fix,
  wayOut,
}: ErrorMessage) {
  return [whatHappened, why, reassurance, fix, wayOut]
    .filter(Boolean)
    .join(' ');
}

// Leave named placeholders intact for formatMessage at the point of use.
export function formatErrors<T extends ErrorCatalog>(catalog: T) {
  return Object.fromEntries(
    Object.entries(catalog).map(([key, message]) => [key, formatError(message)])
  ) as { readonly [K in keyof T]: string };
}

// Only deliberately written diagnostics should cross into the interface.
export class UserError extends Error {}

export function userMessage(error: unknown, fallback: string) {
  return error instanceof UserError ? error.message : fallback;
}
