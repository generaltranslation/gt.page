import { formatErrors } from './locale.ts';
import * as messages from './messages.en-US.ts';

export const editorErrors = /* @__PURE__ */ formatErrors(messages.editorErrors);
export const clipboardErrors = /* @__PURE__ */ formatErrors(
  messages.clipboardErrors
);
export const writingErrors = /* @__PURE__ */ formatErrors(
  messages.writingErrors
);
