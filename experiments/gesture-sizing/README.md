# Gesture size control and expansion anchor

## Question and scope

Validate the referenced 70×28 size control and scroll behavior on expansion before integration. The user explicitly waived a separate Scale experiment; this directory is UI-only and has no Figma runtime or manifest.

Design: Kit `CCyBxZhUwZ8zSEUoG7TBMt` / `36:11336`. Dimension icon from `83:3983` was downloaded from the design-context asset URL and moved to `src/ui/assets/gesture-size.svg`. Gesture and chevron previews reuse existing source assets. Current shared card padding and five-column spacing are preserved.

## Run and pass criteria

Run `npm run dev` and open `/experiments/gesture-sizing/`, or run `npx playwright test tests/ui/gesture-sizing-experiment.spec.ts`.

Pass: Gesture initially collapsed; user expansion waits for its layout transition, then scrolls Flowchart bottom to 16px from panel top; keyboard focus stays on the header; the size control is visible, default 160; all 39 options are accessible through page scrolling, without horizontal overflow. Both reduced-motion and normal motion must pass. Collapse/reopen preserves the input.

## Results and environment

2026-11-16: 2/2 independent browser checks passed in local macOS Chrome before integration. The verified Card behavior and CSS were then moved to `src/ui/`; the independent page reuses the integrated implementation. Shared controls, previews and source SVGs remain local.

Native resizing uses `InstanceNode.rescale()` in `src/plugin/gesture.ts`, applied only to newly inserted gestures before final placement. Existing replacements keep their current size. The new tests in `tests/gesture.test.ts` cover scaled internal geometry/line weights through a mock, viewport/target alignment, mixed batch rules, invalid dimensions, and rollback; Controller tests cover optional size IPC and returned metadata. These checks do not run Figma APIs.

## Acceptance limits

Actual Scale appearance, remote instance persistence, native undo and placement in Figma remain manual checks in `docs/manual-verification.md`. No source Library content was modified, and no ordinary-plugin or MCP runtime verification was performed for this change.

## User acceptance

2026-11-16: the user confirmed both size modification and expansion anchoring behave correctly in actual use and accepted both features. This user-supplied acceptance supersedes the pending status for these two features; it does not imply every historical Figma checklist item has been tested.

Final automated evidence: `npm test` passed 73 main tests plus 8 native probes; `npm run build` passed. The full browser run passed 34 checks with one combined IME/busy test affected by smooth-scroll timing; that test now uses reduced motion to isolate input/IPC behavior, while the independent anchor tests cover both motion modes. The two main sizing/anchor checks then passed together. The local screenshot was visually inspected.
