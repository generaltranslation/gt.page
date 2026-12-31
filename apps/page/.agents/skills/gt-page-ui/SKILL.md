---
name: gt-page-ui
description: Build or review gt.page icons, theme controls, dropdowns, selected options, pickers, sidebars, and their motion. Use for changes in the gt.page workspace, editor, or Customize preview.
---

# gt.page icons, menus and sidebars

## Icons

Follow GT’s shared UI and docs on the main branch of `gt-cloud`. Check `packages/ui/src/components/frame/ThemeToggle.tsx` and `apps/landing/src/components/docs/DocsPageActions.tsx` when refreshing the reference.

- Show ◐ in light mode and ◑ in dark mode. Hide the glyph from assistive technology, label the button “Toggle theme” and name the destination mode in the tooltip.
- Import controls by name from `lucide-react`. Keep the default stroke. Use 16px for toolbar actions and 14px for compact controls such as chevrons.
- Use `@heroicons/react/16/solid` with `inline-icon` for documents and destinations alongside text. Use `@heroicons/react/24/solid` at 18px for export formats. Keep brand marks separate.
- Keep Heroicons in the host. The sandbox includes only the named Lucide controls used in `src/editor`. Rebuild the vendor bundle after changing those imports.

## Loading states

Use `Loading` from `src/editor/Surfaces.tsx` for active progress text such as “Checking the rewrite”. Omit trailing ellipses. The shared shimmer moves across the text only and stays still with reduced motion or forced colors. Keep icons outside `Loading` and preserve the accessible status or button label.

## Menus and sidebars

Start with `src/editor/Surfaces.tsx` and `src/editor/surfaces.css`. Both the workspace and the sandboxed editor consume them. Import from the defining file. Keep host state and storage out of the sandbox.

- For a list of actions, use `Dropdown`. Pass the trigger contents and put action buttons in its children. Set `label` when the button can become icon-only, and `align="right"` near the right edge. Keep the component mounted while it closes. It owns focus, Escape, dismissal, the trigger’s expanded state, and the panel’s `inert` state.
- Give every row an icon and a short verb without an ellipsis. Use the same label, icon and order for an action in every menu that has it.
- Separate groups with `<hr />` and put Delete last in its own group with `className='danger'`.
- When a row is unavailable, disable it and end it with a `<small>` note that says why, such as “Not empty”. A tooltip alone doesn't work with touch or a keyboard.
- End a row that opens another site with `<ArrowUpRight />`.
- For a setting that is on or off, set `aria-pressed` and end the row with `<Check />` while it is on. Don’t fill the row, which looks like hover or focus.
- A row that throws away work is `danger` too, and sits last in its own group.
- Name a command for what it does now. Once an account is connected, “Connect” becomes “Open”, and a “Disconnect” row becomes “Reconnect” when the session ends.
- The editor’s right-click menu follows the operating system where that differs. Delete stays beside Cut, Copy and Paste and isn’t red, because Undo restores it. Unavailable editing commands have no reason note. The shortcut fills the end of the row, so the leading icon marks a link to another site.
- Put a command about the exact thing that was clicked, such as “Show writing suggestion”, first in its own group.
- For a dropdown that sets a value, use a labeled `Picker`. Pass `value`, `onChange`, and an `options` array of plain `{ value, label }` objects. The component owns the native select, option markup and chevron. Keep labels free of checkmarks, icons and spacer characters.
- For a side panel, use `Sidebar` with `side`, `label`, and a layout class. Mount it when shown. Put lazy content and its loading fallback inside the same sidebar to avoid replaying the entrance.
- Inline disclosures and modal dialogs have different focus and dismissal behavior. Preserve those semantics when reusing the entrance animation.

The docs section switcher fades from transparent and scales from 90% over 100 ms with CSS ease. Change the shared tokens once if the reference changes. Keep motion under `prefers-reduced-motion: no-preference` and anchor scaling to the trigger or panel edge. Use the shared transition for mounted menus and the entrance keyframes for newly mounted panels.

## Inspectors

An inspector is a `Popover` with fields or details, such as Link and Readability.

- Use one header for every view, so the title keeps its size and height when the view changes. Going back focuses the control that opened the view.
- Leave out a section that has nothing in it.
- Put an extra action, such as “Remove link”, in the content as a named `link-button`. Keep only Cancel and the main action in the action row, and disable the main action until something has changed.
- Write status text in `--muted` or `--ink`. Put a status color in a dot, bar or swatch beside it, because pale green, amber and red are hard to read as text.

## No layout shift

Nothing already on screen may move while a menu, inspector or dialog is open. The one exception is an error, which sits between the content and the buttons and may push the buttons down. Follow the [rules and check](../gt-page-dialogs/SKILL.md#no-layout-shift) for every pop-up.

## Fields and focus

`src/editor/page.css` styles every text input, select and textarea by element, so a new field anywhere gets the right border and focus ring. Don't restyle them in a feature stylesheet.

- Use `--edge` for the outline of a control, including the track of an off switch. It has at least 3:1 contrast in both themes. `--line` is only for dividers and panel edges.
- A focused field turns its border blue and joins the ring to it, so there is one outline. A border in another color shows as a second line inside the ring.
- An invalid field sets `aria-invalid`, which turns its border and ring `--danger`. In a dialog, pass `invalid` to `Modal` instead.
- Error text is `--danger` too. A fixed red doesn't match the field and is hard to read in dark mode.
- Menu rows draw the ring inside the row and add the hover background. `Dropdown` and the context menu get this from `.menu button`.
- A field inside a control that already has an outline, such as the toolbar style picker, can set `border: 0`.

`tests/fields.test.ts` checks the contrast and rejects field borders and rings set elsewhere.

## Selected rows

Keep picker row styles in `src/editor/surfaces.css`. Use the same compact padding on every option. Remove the marker with `option::checkmark { display: none; }` so it takes up no space. Keep the selected row highlighted with `--active` and `--blue` even while another row has hover or keyboard focus. Preserve the forced-color highlight and native platform fallback.

Run `pnpm lint`. Oxlint checks the JSX and `pnpm check:structure` checks the picker CSS. In both themes, open a picker and move focus with the arrow keys. Confirm the labels stay aligned, Escape keeps the value, and Enter updates the highlight when reopened. Test in the actual scroll container and in Customize → Preview changes for editor work.

For action menus, check opening, quick reversal, outside click, Escape, focus return and Tab past a closed menu. Check a narrow viewport and reduced motion. The host loads styles through `src/routes/__root.tsx` while preview compiles the editable styles independently.
