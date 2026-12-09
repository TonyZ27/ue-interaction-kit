# Panel drag-and-drop experiment

## Question

Can Flowchart (Annotation, Process, Condition) and Gesture items be dragged from the plugin UI onto a canvas target, with absolute positioning inside Auto Layout, while retaining their native node or library component identity?

## Run

1. Run `node experiments/panel-drop/build.mjs`.
2. Import this directory's `manifest.json` as a regular Figma development plugin.
3. Open the user-designated Kit document's Test page with its existing Foundation. Run **UE Interaction Kit — Panel Drop**.
4. Drag each Flowchart option and a Gesture to the canvas, an ordinary Frame, horizontal/vertical Auto Layout Frames, and a rotated Frame. Gesture size defaults to 160.
5. Inspect the result IDs printed in the panel and the corresponding layers.

## Pass criteria

- Each external drop inserts exactly one chosen item centered on the release point, using the drop target rather than the current selection.
- Process and Condition retain SHAPE_WITH_TEXT. Annotation and Gesture retain linked component instances.
- Auto Layout siblings keep their positions. Instances use ABSOLUTE. Native shapes use a transparent, unclipped, absolute Frame carrier because the native shape API lacks layoutPositioning.
- Nested and rotated destinations preserve the local drop point. Page drops use canvas coordinates.
- Drops within the panel and cancelled drags create nothing.
- Page changes during import, removed/locked targets, resource targets and component-internal destinations reject with a toast.
- Failed placement removes only the item and carrier created by that drop.
- Undo, save/reopen, and component linkage work. Original layers and Foundation remain intact.
- Test cleanup is limited to current-test nodes confirmed safe to remove.

## Results and evidence

Environment is the local macOS repository with installed Figma plugin typings and esbuild. Type checking and bundle generation passed on 2026-11-19. The isolated browser test passed for outside-drop coordinates, inside-panel suppression, Gesture payload and size validation (tests/ui/panel-drop.spec.ts).

During macOS Figma Desktop testing on 2026-11-19:
- Initial `pluginDrop` payload omitted `items` and `files`, causing Figma Desktop to ignore the drop silently. Adding `items: [{ type: 'text/plain', data: label }]` and `files: []` resolved transport so `figma.on('drop')` fires reliably.
- Confirmed that macOS Figma Desktop canvas does not natively accept HTML5 drops from a null-origin plugin iframe (`dropEffect` stays `'none'`), so macOS AppKit plays its native fly-back animation on release before `dragend` fires.
- User confirmed functional verification passed in macOS Figma Desktop and authorized integrating panel drag-and-drop into the main plugin.

## Remaining gaps

- macOS native AppKit fly-back animation on null-origin iframe `pluginDrop` is a platform limitation and cannot be disabled from inside the plugin iframe while keeping the cross-boundary drag preview.
- Main-plugin end-to-end checks (Foundation gating, card collapse cancellation, Auto Layout/rotated targets, undo, save/reopen, and Connector auto-connect non-interference) remain to be verified in regular Figma Desktop per `docs/manual-verification.md`.

## References

- [Figma UI drop transport](https://developers.figma.com/docs/plugins/creating-ui/#triggering-drop-events-from-the-ui)
- [Figma drop event](https://developers.figma.com/docs/plugins/api/properties/figma-on/)
