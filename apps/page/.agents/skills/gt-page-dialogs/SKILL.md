---
name: gt-page-dialogs
description: Build, change or review any gt.page dialog, confirmation, prompt or other pop-up. Covers the shared Modal frame, sizing, buttons, wording, initial focus, unsaved input, scrolling and touch, so pop-ups stay compact, safe and consistent.
---

# gt.page dialogs

Use this with [gt-page-ui](../gt-page-ui/SKILL.md), which covers menus, pickers and motion.

## One frame

Build every dialog with `Modal` from `src/editor/Surfaces.tsx`. Its styles live in `src/editor/surfaces.css`, so the workspace and the sandboxed editor share them. `Modal` renders the heading, scrolling body, error and buttons. Callers pass content and behavior.

- `title`, `command` and `onSubmit` name and run the action. `subtitle` says whose account or which file it is about. `dismiss` changes the Cancel label. Set it to `null` for a message with one acknowledgement, or with no `command` for a dialog that only shows information, such as Settings. `Modal` then puts an ✕ in the corner and drops the button row.
- `size` is `small` (360px) for one question or field, `medium` (440px) for a short form or list, and `large` (680px) for source or a diff.
- `error` shows a failure between the content and the buttons, next to the field it explains, where scrolling can't hide it.
- `invalid` says the error is about the dialog's field. It turns the field red, links the message for screen readers and returns focus to the field. Leave it off for failures the field can't fix, such as a lost connection.
- `status` reports the result of a command that keeps the dialog open, beside the buttons.
- `danger` ends what the dialog is about, such as Disconnect. It is red text at the left of the action row, across from the other buttons.
- `destructive`, `dirty` and `busy` set the safety behavior below.

If a dialog needs something new, extend `Modal`. Never write a `<dialog>`, a heading row or an action row in a caller, and never restyle the frame from a feature stylesheet. `tests/dialogs.test.ts` enforces this.

## Layout mistakes to avoid

- **Dead space.** Pick the smallest size that fits the content. Look for empty areas beside a lone button. Size a source field to its text with a few spare rows, and keep that height while the user types.
- **Inconsistent buttons.** Actions sit at the bottom right, Cancel first and the command last, at one height. Never add a third button, because the row then wraps. The one exception is `danger`, with a label of one word. Put a different way to do the same thing in the content as a `link-button`, such as “Use a token instead”. The same action must look the same for a document and a folder.
- **Redundant close button.** Give each pop-up one visible way to close. A dialog with a command has Cancel or Close at the bottom, so it has no ✕. Use an ✕ only where there are no buttons at the bottom, such as Settings or the Readability inspector.
- **Misaligned edges.** Line up the visible edges of the title, content and buttons. An icon button's padding insets its glyph, so align the glyph and not its invisible box.
- **Forced line breaks.** Let messages wrap naturally at the full width. Don't balance lines, add line breaks or reword a sentence to make it fit, because the result changes with text size and language.
- **Layout shift.** Nothing already on screen may move while a pop-up is open. Follow [No layout shift](#no-layout-shift).
- **A pop-up inside a pop-up.** Never put a `Picker`, dropdown or menu in a dialog. Show the choices in the dialog with `ChoiceList`, which takes an icon, a note and an indent for each row. Above 10 choices it adds a search field and scrolls in a box of fixed height. Pass `context` when two choices can share a name, so results can tell them apart. Test with 200 choices.
- **Missing context.** When the same command can act in several places, name the place in the title, such as “New folder in “Travel””.
- **Rows that look the same.** In a list, lead with what tells the rows apart, such as the time of a version. Leave out anything every row repeats. A preview of a version starts where its text differs from the current draft (`versionPreview`), since an opening line looks the same in every row. Say when the list is empty.
- **Faint fields and double rings.** Leave field borders and focus rings to the [shared defaults](../gt-page-ui/SKILL.md#fields-and-focus).

## Connection settings

Google Docs, GitHub, ChatGPT and Pangram share one layout. Build it from `Modal` and `src/workspace/ConnectionActions.tsx`.

- Put the brand mark, title and account in the heading. Say “Connected” when the provider gives no account name.
- List everyday actions as equal `ConnectionAction` rows. Leave out `command`, so the first row is the submit button that Enter runs, and set `dismiss` to Done.
- Give each setting a `ConnectionSwitch` or a `connection-setting` group with one short note. Say what is sent, where and what it costs. Leave limits and edge cases to the docs.
- Save settings with an explicit command when a change can send text, cost money or clear a cache.
- Keep sign-in progress and cancellation in the Library. Open setup for ChatGPT and Pangram only after sign-in succeeds. Start with the switch on and keep the writer’s choice however they close the window. Say what is sent, and send nothing until the window has closed.
- Pass `disconnectAction` as `danger`. Connecting again undoes it, so it needs no “Danger zone” heading or confirmation.

## No layout shift

A reader who is about to click must never have the target move. This covers dialogs, menus and inspectors, in both directions. The one exception is an error, which goes above the buttons and may push them down. It appears after a failed command, and reading it beside its field matters more than keeping the buttons still. `Modal` handles most of it:

- It fixes its top edge on open, so it only grows downward. The title and content stay still when an `error` appears.
- `status` wraps in the space beside the buttons. On submit the body stops growing, so new rows scroll inside it, and a message uses the room kept below the dialog.
- `loading` keeps the dialog closed until its content is ready. Pass it for anything fetched on open, so the dialog never opens small and then resizes. When the wait can be long, show a notice with Cancel instead.
- `labels` lists every label the command can change to, so the button fits the longest and Cancel stays put. Use `Label` for any other button whose text changes.

In the caller:

- When a dialog explains what happened, put that sentence directly under the title, before account or file details.
- Keep a field last in the content so its error appears right under it.
- Put an error directly after the content it explains and before the buttons, in inspectors too. Never put one above the content or below the buttons, and never reserve an empty gap for it.
- Never let a success or status message move the buttons. Pass `status` instead.
- Keep the last result on screen while it is checked again. Don't swap it for a spinner.
- Don't change `size` or `key` in response to a result the user is waiting for.
- Give an empty state the height of the row that replaces it.
- In a menu, disable an action that stops applying while the menu is open. Don't remove its row.
- Place an anchored panel as if its error were already showing, as `LinkPopover` does. Otherwise it jumps when it grows near the edge of the window.

Only three things may move: the buttons below a new error, older rows below a new one in the same list, and content after the user switches to a different view. The title stays still in all of them.

Measure it in the running app. Open the pop-up, run this, trigger each error, result, label change and slow response, then call `moved()`. It must return an empty list, except for the button row after an error. Repeat it at phone width with a list long enough to scroll.

```js
const open = document.querySelector('dialog[open], :popover-open');
const at = [open, ...open.querySelectorAll('*')].map((el) => [
  el,
  el.getBoundingClientRect(),
]);
const moved = () =>
  at.filter(([el, was]) => {
    const now = el.getBoundingClientRect();
    return (
      el.isConnected &&
      now.width &&
      Math.hypot(now.left - was.left, now.top - was.top) > 0.5
    );
  });
```

## Behavior mistakes to avoid

- **Losing work.** An outside click or Escape must not discard substantial input. Pass `dirty` once the user has changed it. `Modal` then ignores outside clicks and asks before discarding. A one-field prompt such as Rename doesn't need this.
- **A command that does nothing.** Pass `disabled` until the choice differs from what is already set, and mark that row with a note such as “Current”. Start focus on the choice or field, not the command, so a stray Enter can’t run it.
- **Closing on resize.** A dialog must survive a change of window size with its input intact. Don't unmount its owner at a breakpoint while a dialog is open.
- **Losing a failed step.** When a step fails, keep its dialog open with the instructions unchanged and pass the reason as `error`, so the user can retry there. Don't close it and report the failure elsewhere, or replace the instructions with it. If a provider draws its own dialog in the page, such as Google Picker, close ours for that step, because a modal dialog covers it, and reopen it if the step fails.
- **Loading a dialog's code.** Give a failed import a “Try again” command. `React.lazy` remembers the failure, so load the module in an effect instead.
- **Confirming by accident.** Pass `destructive` for anything hard to undo. Focus starts on Cancel, so Enter alone never deletes.
- **Hiding a result.** Pass `busy` while an operation can't be cancelled. Don't block `onClose` in the caller, because browsers can force the dialog shut on repeated Escape presses.
- **Dimming.** Dim the page only behind a modal dialog, never behind a menu or popover, and never stack two dimmed layers. Keep the page recognisable: don't blur it. Set the light and dark values separately in `dialog::backdrop`, because a tint that works on white barely shows on a dark page.
- **Scrolling the page behind.** Keep `overscroll-behavior: contain` on the dialog, its body and its backdrop. Don't set `overflow: hidden` on the page.
- **Browser suggestions.** Set `autoComplete='off'` on names and messages, so old entries don't cover the dialog.
- **Small touch controls.** On coarse pointers, fields use 16px text so iOS doesn't zoom, and controls are at least 44px tall.

## Wording

- Name the action and its object in the title. Ask a short question for a confirmation, such as “Delete “Field notes”?”. Never use “Are you sure?”.
- Explain the consequence in the body. Don't repeat the title.
- Before a loss, name exactly what is lost, such as unsaved edits rather than all edits, and say what the user will see next. Add “You can’t undo this.” when it's true. Promise only what holds in every state, including after a failed save.
- Put a link to another site on its own line after the text. Name where it goes and add `ArrowUpRight`, such as “View in Google Docs ↗”. `ExternalLink` does this.
- Label the command with the verb from the title, such as Delete. Never use Yes, OK or Confirm.
- Skip the confirmation when the action is easy to undo.

## Before handing off

1. Compare the dialog with its closest sibling. Differences need a reason in the content.
2. Take a screenshot of the running app and check each mistake above. Include a long title, a filled list and an error message. Run the [layout shift check](#no-layout-shift) for each change of state. Check in light and dark themes and at a narrow width.
3. With the keyboard alone, check the initial focus, Enter, Escape and focus return. For `dirty` dialogs, check Escape, Cancel, an outside click, Keep editing and Discard.
4. Cover the dialog in `tests/dialogs.test.ts`.

## Sources

[W3C modal dialog pattern](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/), [Chrome dialog guide](https://developer.chrome.com/docs/modern-web-guidance/guides/ui-components/dialog), [Nielsen Norman on confirmations](https://www.nngroup.com/articles/confirmation-dialog/), [Primer confirmation dialogs](https://primer.style/product/components/confirmation-dialog/guidelines) and [Vercel interface guidelines](https://github.com/vercel-labs/web-interface-guidelines).
