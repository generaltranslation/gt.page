# Working on gt.page

Read [the local setup](README.md) before building. For icons, theme controls, dropdowns, pickers, sidebars or panel motion, use the [gt-page-ui skill](.agents/skills/gt-page-ui/SKILL.md).

## Module ownership

- Reserve the root of `src/` for the router and generated route tree. Keep routes thin. Put application controls in `workspace/` and document persistence, import and export in `library/`.
- `editor/` owns the editable UI, shared surfaces, ProseMirror schema and `PageProps`. `grading/` owns the document projection, analysis and worker. The editor can depend on grading. Neither can import the host. Pass host data through props.
- `remix/` owns customization, compilation and the isolated frame. Keep it lazy. Check incoming data at the frame and storage boundaries. Preserve the flat editor and grading source lists used by Studio, the compiler tests and `scripts/vendor.mjs`. A new runtime dependency must also work in preview.
- Import from the defining module. Prefer named exports and string unions. The sandbox loads the default export from `Page.tsx`, and React lazy-loads the defaults from `Frame.tsx` and `Studio.tsx`.
- Give shared types, values and defaults one owner. Handle missing indexed data at trust boundaries. Reserve React effects for synchronization with external systems.

## Keyboard access

Use `Modal` from `editor/Surfaces` for dialogs. Put the primary command in `onSubmit` and give its button `type="submit"`. Set `type="button"` on secondary actions. Enter must run the primary command on open, including Delete, and respect any control the user tabs to. Escape dismisses the dialog and restores focus. Cover each new document dialog in `tests/dialogs.test.ts`.

Use `Dropdown`, `ContextMenu` or `Picker` for menus and choices. Check arrow navigation, Enter and Escape with the keyboard alone. Test editor pop-ups in Customize Preview too.

## Verification

Use the pinned Node and pnpm versions. Run `pnpm check` from the workspace root for typed Oxlint, motion checks, formatting, typechecking, tests and production build. Add behavioral tests in `tests/*.test.ts`. Change source files and regenerate build outputs. Keep unrelated work intact.
