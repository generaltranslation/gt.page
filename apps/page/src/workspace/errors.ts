import { formatErrors } from '../editor/locale.ts';
import * as messages from './messages.en-US.ts';

export const workspaceErrors = /* @__PURE__ */ formatErrors(
  messages.workspaceErrors
);
export const folderErrors = /* @__PURE__ */ formatErrors(messages.folderErrors);
export const driveErrors = /* @__PURE__ */ formatErrors(messages.driveErrors);
export const connectionErrors = /* @__PURE__ */ formatErrors(
  messages.connectionErrors
);
