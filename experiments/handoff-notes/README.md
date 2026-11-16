# Handoff Notes feasibility

Status: ordinary-plugin feasibility and reopen inspection passed, confirmed by the user on 2026-11-16. Integrated into the main panel after the PRD gate; this independent probe now reexports the same source implementation. Main-panel native acceptance remains separate.

## Question and scope

Can the three published Note_Design variants be imported as linked instances, resized around Frames, recolored with a 16% background, populated with version/content, given an optional clickable URL, locked and retained after saving/reopening?

Read-only design evidence (2026-11-16): Kit `CCyBxZhUwZ8zSEUoG7TBMt`, card `30:2131`, Type `30:2438`, sample `86:4098`. Component identity and source-layer inspection is MCP design evidence only; it does not establish ordinary-plugin execution.

| Size | Source-library component key | Source node |
| --- | --- | --- |
| Small | `af41e7da4c3bc435abc57e846f791362313a7b85` | `44411:2274` |
| Medium | `a556a16aef744c063a232e2b654efd62471cf044` | `44411:2285` |
| Large | `40d7c01fa2f9222490c85fe07803497fad5d0f9e` | `44414:2308` |

The current source-library set is `a5e4KMPtzlA3k18SxpTWUN` / `44411:2273` (Handoff Note). Its Large key was checked directly on the source after the user reported that the sample-derived key `16937477b097f843de253b63f7eb56bcf98dbf88` could not be imported. The earlier Kit cache called the current Large component `Size4`; the current source names it `Size=Large`, with 3543×610 defaults, 120px padding, 6px stroke and 96px title/content. This is source identity evidence, not an ordinary-plugin import pass.

The source component exposes only a Size variant property, so the experiment overrides the exact named text layers `title`, `content`, `Ver.`, `fill-link` on a new instance. It never changes the source component or detaches an instance. Native icons remain in that component; the panel reuses the existing Card arrow and a locally downloaded original Type chevron.

## Environment and safety

Target: macOS Figma Desktop, ordinary local development plugin, only the designated Kit Test page `47:11997`. Test nodes must be created in a separately named disposable area and identified in the returned JSON. Do not run in the Library. Do not delete original designs or prior experiments. Use no MCP runtime substitute.

The confirmed scope is recorded in `../../docs/design_prd.md`: one Note per selected Frame union; total width/height increased by 200/400/800px, evenly on all sides; Href on requires a valid http(s) URL. There is no 20-Frame cap. The Note is a frontmost sibling in the common Frame/Section/Page, uses absolute placement in Auto layout, and cancels if the selection or geometry changes during import/font loading.

## Build and run

```sh
node --import tsx --test experiments/handoff-notes/*.test.ts
npx tsc --noEmit -p experiments/handoff-notes/tsconfig.json
node experiments/handoff-notes/build.mjs
npm run test:ui -- tests/ui/handoff-notes-experiment.spec.ts
```

1. In the designated Kit, use **Plugins → Development → Import plugin from manifest…** and choose `experiments/handoff-notes/manifest.json` (absolute path below). Run **UE Interaction Kit — Handoff Notes Probe**.
2. If a previous failed run left a test area, click **Clean probe nodes** first; it checks the stored identity, exact name and designated Test page before removing only that area. Click **Run native suite**. It switches to the designated Test page and preflights all three component keys before creating any scene fixtures. It then creates exactly one named area to the right of existing content. Seven Notes cover width boundaries, five colors, no-description/no-link cases, Auto layout and rotated parents. It checks original Frames and their selection are preserved, and that a stale selection is rejected. It does not change source designs or Library.
3. Copy the entire **实验结果 JSON**. A complete pass includes `success: true`, seven entries in `notes`, and a `checks` list. On failure, keep the error and test area for diagnosis. A partial area is not a pass.
4. Close and reopen this development plugin, then click **Inspect after reopen**. Copy that result separately. It must contain the same seven IDs, remote keys, native text and URL values, locked state, dimensions and placement.
5. Before removing the test area, manually inspect legibility, theme colors, native link activation and Undo in the ordinary plugin. The suite's geometry and hyperlink-property assertions do not prove those visual/click behaviors. A tiny selected Frame or a very long version/content may outgrow the fixed padding and source component layout; assess in Figma rather than silently enlarging the requested dimensions.
6. **Clean probe nodes** deletes only the stored exact-name Frame on the exact Test page. It is reversible through Figma Undo. Keep the test area until the evidence has been reviewed. Re-running requires cleaning the previous area first.

Manifest: `/Users/jzhou102/Documents/GitHub/figma plugin/UE Interaction Kit/experiments/handoff-notes/manifest.json`.

For a browser-only preview, run `npm run dev` and open `/experiments/handoff-notes/`. The experiment controls do not operate Figma from a browser.

## Pass criteria and remaining gaps

- All three variants import using their exact key and retain remote instance identity.
- Actual native instances accept text/font updates, theme paints, resize and lock.
- Href on/off controls the source Link area, and the URL survives reopen; native click activation is checked separately.
- Width boundaries, validated input, selection identity during async operations, failure cleanup, browser layout and IME behavior pass their respective checks.
- Save/reopen inspection returns the same created IDs and correct properties.
- Only after ordinary-plugin feasibility passes may integration proceed, subject to the PRD.

## Checks and execution blocker, 2026-11-16

- `node --import tsx --test experiments/handoff-notes/*.test.ts`: 13 passed. Covers the current source Large key, preflight failure before fixture creation, dynamic-page entrypoint startup, current-page listener rebinding, bounds, thresholds, 25 Frames, inverse transform, mixed/locked/resource selection rejection, theme/white/transparent paints, native hyperlink assignment, stale async targets, invalid inputs, missing fonts and cleanup after placement failure. These use mocks.
- `npx tsc --noEmit -p experiments/handoff-notes/tsconfig.json`: passed.
- `node experiments/handoff-notes/build.mjs`: passed. Independent `dist/code.js` and `dist/ui.html` generated; no main source entry added.
- `npm run test:ui -- tests/ui/handoff-notes-experiment.spec.ts`: 6 passed in local Chrome with IPC stubs, including stale-result identity protection. Screenshots `test-results/handoff-notes-off.png` and `test-results/handoff-notes-on.png`; the on screenshot was visually inspected at 360px. Native persistence and link activation are not established.
- Existing project regression: `npm test` passed (73 + 8); `npm run build` passed; `git diff --check` passed. Full browser regression initially passed 39/40, with the existing annotation concurrent-action test reading its IPC message too early. That test and the 35%-disabled style check both passed on targeted rerun. Its unrelated test timing was not changed.
- Desktop automation reached **Import plugin from manifest…** but could not complete the system file picker. Its Open button remained disabled, coordinate input returned `noWindowsAvailable`, reacquiring Figma returned ScreenCaptureKit error `-3811`, and later path/keyboard actions failed to apply. No ordinary-plugin run result was observed. No MCP runtime substitution or test-canvas mutation was performed.

No runtime pass, persistence pass or integration is claimed at this stage. The runnable experiment and JSON output are ready for the user to complete that gate.

### User startup report and fix

The user imported the experiment and reported `Cannot register documentchange handler in incremental mode without calling figma.loadAllPagesAsync first.` The startup entry registered a global event despite the dynamic-page manifest. A bundled-entrypoint regression test reproduced that exact error before the fix. The experiment now observes only `figma.currentPage.on('nodechange', refresh)`, removes that listener on page changes, and attaches it to the newly current page. It does not load all pages or change manifest access. The entrypoint test then passed, and the experiment was rebuilt. This fixes the reported startup error; a subsequent ordinary-plugin suite/reopen pass is still pending.

### User Large-import report and fix

The next user-supplied run returned `success: false` with `Could not find a published component with the key "16937477b097f843de253b63f7eb56bcf98dbf88"`; the exact JSON is retained in `user-run-failure.json`. The sample's remote key was incorrectly treated as available for import. Direct read-only inspection of the source library identified the current Large key in the table above and confirmed its expected fields/styles. A regression reproduced the unavailable-key failure before changing the mapping. The suite now also preflights every variant before creating a test area; a second regression proves that a Large import failure after Small/Medium resolution creates no fixtures. Both passed after the fix and the plugin was rebuilt. The earlier partial area is retained until the user invokes **Clean probe nodes**; no source or test node was deleted through MCP. The new Large key and full suite/reopen still require ordinary-plugin results.

After this rebuild, desktop control observed the ordinary plugin panel with its Run/Inspect/Clean controls in the Kit. Before cleanup could execute, the user switched the active Figma file to the source Library, and the action was blocked by the changed-app guard. No cleanup or runtime suite was executed in the Library. Successful panel startup is now observed; successful component preflight/full run/reopen is not yet observed.

### User-supplied successful inspection

The user subsequently supplied `success: true`, frame `96:5219`, and seven Notes; the exact values are preserved in `user-inspection-result.json`. The inspection path verifies their remote keys, text, 16% theme fills, dimensions, positions, locked state and native hyperlink values against the recorded fixtures. The three sizes, all five types, empty-description/no-link cases, Auto layout and a rotated parent are represented. The JSON has no `checks` list, so it is inspection output rather than the full run envelope; no independent native stale-selection/Undo/click-through pass is inferred. The user explicitly confirmed this output came from Inspect after closing and reopening the ordinary development plugin. This establishes the persistence gate for integration. No supplied test nodes were deleted during this inspection record.

### Integration

Canonical logic now lives in `src/notes.ts`, `src/plugin/notes.ts`, `src/plugin/note-component.ts` and `src/ui/HandoffNotesCard.tsx`. Local experiment modules reexport those implementations; the manifest, fixtures, startup checks and developer controls remain independently runnable. Earlier pending/blocker paragraphs above record the historical sequence and are superseded by the successful inspection and user confirmation.

Post-integration checks: `npm test` 88 + 8 passed, `npm run test:ui` 43 passed, main typecheck/build passed, independent experiment typecheck/build passed and its 13 mock/startup tests passed. Main Notes screenshot at 360px visually checked; native main-panel acceptance remains the checklist in `docs/manual-verification.md`.
