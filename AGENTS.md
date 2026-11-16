# UE Interaction Kit — Agent Instructions

## Project

- Figma Design plugin for design handoff; current scope is the panel framework and Connectors.
- Use npm with `package-lock.json`; install dependencies with `npm ci`.

## References

| Need | File |
|------|------|
| Setup, architecture, and known limitations | `README.md` |
| Feature logic, scope, and acceptance criteria | `docs/design_prd.md` |
| Component responsibilities | `docs/components/connector-ui.md` |
| Actual Figma plugin acceptance | `docs/manual-verification.md` |
| Existing native Connector experiment and evidence | `experiments/native-connector/README.md` |

## Product and Design

- Before changing product functionality in code, update `docs/design_prd.md` with the confirmed requirements, scope, behavior, and acceptance criteria; resolve material requirement conflicts first.
- Record future or deferred features in `docs/design_prd.md` with their intended purpose, known scope, open questions, and an explicit deferred status outside the current implementation scope; recording them does not authorize development.
- Reuse the layout, controls, interaction states, and assets in `src/ui/App.tsx`, `src/ui/style.css`, and `src/ui/assets/` when extending the Kit design.
- Update the relevant reference document when authorized changes alter its product rules, behavior, or limitations.

## Experiments Before Integration

- Use `experiments/<feature-name>/` for new-feature feasibility checks; keep the existing `experiments/` directory name.
- Keep each experiment independently runnable, with a separate `manifest.json` when Figma execution is needed.
- Record the question, run instructions, pass criteria, results, evidence, environment, and remaining gaps in the experiment's `README.md`.
- Do not add new-feature code, controls, or entry points to the main panel or runtime until the experiment passes and applicable PRD constraints are checked.
- Verify Figma APIs, native nodes, selections, and persistence in a regular development plugin; mocks, browser stubs, screenshots, and MCP execution do not replace this evidence.
- Keep failed or incomplete experiments isolated and record blockers.
- Integrate verified code into `src/` only within the task's scope; an experiment-only request does not authorize main-plugin integration.
- Apply routine fixes and defined styling changes directly to existing source; experiment first if they require an unverified technical approach.

## Implementation Boundaries

- Keep panel interactions in `src/ui/`, Figma operations in `src/plugin/`, and shared IPC contracts in `src/shared.ts`.
- Preserve request and target identity checks when changing asynchronous operations.
- Preserve Chinese IME composition when changing text input behavior.
- Preserve existing storage scopes and manifest permissions unless explicitly required by the task.
- Edit source files rather than generated `dist/` output.
- Limit actual Figma testing to the user-designated Kit document and protect original designs and source nodes.
- Clean up only nodes created by the current test and confirmed safe to delete.
- Do not use `use_figma` for runtime verification unless the user changes the current PRD agreement.

## Verification

| Task | Command |
|------|---------|
| Test one logic/controller file | `node --import tsx --test tests/logic.test.ts` or `node --import tsx --test tests/controller.test.ts` |
| Test the native Connector experiment | `node --test experiments/native-connector/probe.test.cjs` |
| Test the panel | `npm run test:ui -- tests/ui/panel.spec.ts` |
| Check project types | `npm run typecheck` |
| Run all regression tests | `npm test` |
| Build plugin artifacts when needed | `npm run build` |

- For bug fixes, add a failing reproduction test before implementing the fix.
- Report checks actually performed and distinguish automated/browser results from actual Figma plugin acceptance.
- For documentation-only changes, verify content, paths, and commands without generating build artifacts.
