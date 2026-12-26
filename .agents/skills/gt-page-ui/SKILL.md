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

## Menus and sidebars

Start with `src/editor/Surfaces.tsx` and `src/editor/surfaces.css`. Both the workspace and the sandboxed editor consume them. Import from the defining file. Keep host state and storage out of the sandbox.

- For a list of actions, use `Dropdown`. Pass the trigger contents and put action buttons in its children. Set `label` when the button can become icon-only, and `align="right"` near the right edge. Keep the component mounted while it closes. It owns focus, Escape, dismissal, the trigger’s expanded state, and the panel’s `inert` state.
- For a dropdown that sets a value, use a labeled `Picker`. Pass `value`, `onChange`, and an `options` array of plain `{ value, label }` objects. The component owns the native select, option markup and chevron. Keep labels free of checkmarks, icons and spacer characters.
- For a side panel, use `Sidebar` with `side`, `label`, and a layout class. Mount it when shown. Put lazy content and its loading fallback inside the same sidebar to avoid replaying the entrance.
- Inline disclosures and modal dialogs have different focus and dismissal behavior. Preserve those semantics when reusing the entrance animation.

The docs section switcher fades from transparent and scales from 90% over 100 ms with CSS ease. Change the shared tokens once if the reference changes. Keep motion under `prefers-reduced-motion: no-preference` and anchor scaling to the trigger or panel edge. Use the shared transition for mounted menus and the entrance keyframes for newly mounted panels.

## Selected rows

Keep picker row styles in `src/editor/surfaces.css`. Use the same compact padding on every option. Remove the marker with `option::checkmark { display: none; }` so it takes up no space. Keep the selected row highlighted with `--active` and `--blue` even while another row has hover or keyboard focus. Preserve the forced-color highlight and native platform fallback.

Run `pnpm lint`. Oxlint checks the JSX and `pnpm check:structure` checks the picker CSS. In both themes, open a picker and move focus with the arrow keys. Confirm the labels stay aligned, Escape keeps the value, and Enter updates the highlight when reopened. Test in the actual scroll container and in Customize → Preview changes for editor work.

For action menus, check opening, quick reversal, outside click, Escape, focus return and Tab past a closed menu. Check a narrow viewport and reduced motion. The host loads styles through `src/routes/__root.tsx` while preview compiles the editable styles independently.
