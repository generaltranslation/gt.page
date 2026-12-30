import { formatErrors, userMessage } from '../editor/locale.ts';
import * as messages from './messages.en-US.ts';

export const libraryErrors = /* @__PURE__ */ formatErrors(
  messages.libraryErrors
);
export const integrationErrors = /* @__PURE__ */ formatErrors(
  messages.integrationErrors
);
export const googleErrors = /* @__PURE__ */ formatErrors(messages.googleErrors);
export const githubErrors = /* @__PURE__ */ formatErrors(messages.githubErrors);
export const githubAuthErrors = /* @__PURE__ */ formatErrors(
  messages.githubAuthErrors
);
export const githubCommitErrors = /* @__PURE__ */ formatErrors(
  messages.githubCommitErrors
);

export function googleErrorMessage(error: unknown) {
  return userMessage(error, googleErrors.unavailable);
}
