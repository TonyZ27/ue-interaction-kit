# Annotation feasibility and integration

Question: can Library Marking `44376:1483` be imported as a linked 120×120 instance and placed with its bottom-right (120,120) aligned to the target's local origin (0,0) using Gesture's insertion rules, always adding rather than swapping?

Source: read-only Library `a5e4KMPtzlA3k18SxpTWUN`; exact component key `16d1288239717179825058c8078a749f9a2bf2ee` collected through MCP on 2026-11-16. MCP identity collection does not prove runtime import.

## Run

1. `node experiments/annotation/build.mjs`
2. In the designated Kit document (`CCyBxZhUwZ8zSEUoG7TBMt`), import this directory's `manifest.json` as a development plugin. Do not run it in Library.
3. Ensure the Kit Foundation already exists. The probe checks the designated `Test` page (`47:11997`) and creates a named area to the right of existing content.
4. Click **Run annotation suite**. Copy the full JSON result. On failure, keep the error; clean the probe area before retrying.
5. Close and reopen this development plugin; click **Inspect after reopen**. Copy the JSON result to establish persistence.
6. **Clean probe nodes** deletes only the stored frame with the exact experiment name on the exact Test page. Original layers, Foundation and Library are protected. Use Figma Undo if necessary.

## Pass criteria

The run reports `success: true`: viewport center for no selection, annotation bottom-right alignment to a nested target local origin inside its outermost Frame, distinct result IDs when an existing annotation is selected, two additions for multi-selection, Auto layout absolute positioning, stale selection rejection. Every created instance must retain remote key and 120×120 size. Reopen inspection must report the same retained instances.

The runtime also rejects locked targets, Foundation templates, connectors/slices, invalid geometry and restricted component containers before writing. Mid-batch failure rolls back through a dedicated undo boundary. Automated geometry and failure checks are separate from ordinary plugin acceptance.

## Results, environment and gaps

- Environment: macOS Figma Desktop, local TypeScript/esbuild development plugin.
- The independent plugin was built before integration; its verified runtime now lives in `src/plugin/annotation.ts`. The probe reuses it through `annotation.ts`.
- 2026-11-16 desktop automation returned repeated `The user changed '/Applications/Figma.app'` guards and timed out opening the plugin menu. The agent did not observe a successful run at that stage; no MCP runtime substitute was used. The user subsequently supplied ordinary-plugin inspection evidence below.
- Rotated containers, manual Undo, clipping and error recovery should also be checked in the ordinary development plugin after the basic suite passes.

Automated checks passed: `node --import tsx --test tests/annotation.test.ts` (9 tests), `npx tsc --noEmit -p experiments/annotation/tsconfig.json`, and `node experiments/annotation/build.mjs`. These checks cover code behavior; actual plugin evidence is recorded below.


## User-supplied ordinary-plugin evidence, 2026-11-16

The user replied to the run/reopen request with the exact inspection JSON saved in `user-inspection-result.json`: success=true, frame `80:3940`, five 120×120 remote instances with the expected component key. This establishes actual component import, instance creation and retained remote identity in the reported inspection. The supplied JSON contains no `checks` array, so individual suite assertions and a separate before/after ID comparison are not claimed as independently observed.

The basic Library import approach is verified; the existing Gesture placement pattern and automated geometry/rollback checks support integration. Main Flowchart now has the annotation option first, uses separate typed IPC and marks programmatically selected results as annotation to avoid automatic connections. Main-plugin end-to-end selection/placement, rotation, clipping and manual Undo remain in the acceptance checklist. The agent did not delete the user's test frame or edit Library.

Final integration checks: `npm test` 67 + 8 passed, `npm run test:ui` 31 passed, `npm run build` passed; independent probe rebuilt and typechecked. The local screenshot `test-results/annotation-panel.png` was visually inspected. Main-plugin ordinary Figma acceptance remains separate.

Placement update: user changed the anchor to the target top-left corner. Geometry tests and the ordinary-plugin probe now check top-left placement; earlier user-supplied inspection establishes remote identity and persistence only. Actual updated placement remains a main-plugin manual acceptance item.

Anchor clarification: selected targets now use their transformed local origin (0,0), aligned to the annotation bottom-right (120,120), instead of aligning the annotation center. No-selection placement remains centered in the viewport. Tests include rotated targets and transformed parent containers; the probe has been updated, with actual Figma placement still pending manual acceptance.
