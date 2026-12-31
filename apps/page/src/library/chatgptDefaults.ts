import type { ModelFamily } from './chatgptModels.ts';

// Set one family per feature. Automatic selection follows the newest release
// available on the connected plan. A writer's saved model takes precedence.
export const chatGPTDefaults = {
  suggestedFixes: 'sol',
} as const satisfies Record<string, ModelFamily>;
