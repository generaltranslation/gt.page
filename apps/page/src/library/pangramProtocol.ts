import type { pangramErrors } from './messages.en-US.ts';

// Only findings and connection state cross back into the editor. The
// provider's credentials and raw replies stay in Electron.
export const maxPangramLength = 200_000;
export const pangramChecksPerMinute = 24;
export const pangramEditDelay = 2_000;
export type PangramAction =
  | 'status'
  | 'login'
  | 'cancel'
  | 'logout'
  | 'enable'
  | 'disable';
export type PangramConfidence = number | 'High' | 'Medium' | 'Low';
export type PangramRange = {
  start: number;
  end: number;
  confidence?: PangramConfidence;
};
export type PangramStatus = {
  connected: boolean;
  enabled: boolean;
  pending: boolean;
  notice?: keyof typeof pangramErrors;
};
export class PangramError extends Error {
  readonly code: keyof typeof pangramErrors;
  constructor(code: keyof typeof pangramErrors) {
    super(code);
    this.code = code;
  }
}
