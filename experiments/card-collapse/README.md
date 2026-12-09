# Card collapse feasibility

Question: can the three cards independently animate disclosure while preserving draft inputs and keyboard access, without an animation dependency or Figma API?

Run: `npm run dev`, open `/experiments/card-collapse/`; automated: `npx playwright test tests/ui/card-collapse.spec.ts`.

Pass criteria: Connector/Flowchart open, Gesture closed; independent toggles; draft retained; hidden content inert; Enter works; no horizontal overflow; reduced motion disables transitions.

Environment: local macOS Chrome, React 19, CSS grid transitions. No native Figma API is involved. Browser results establish UI feasibility only; actual plugin appearance is checked separately.

Result: isolated Playwright check passed on 2026-11-16 before integration. Card and styles moved to src/ui; the experiment now reuses that implementation. No native API or manifest is required for this UI-only experiment.

Integration checks: full UI suite 28 passed; main regression 56 + 8 passed; production build passed. The post-integration targeted run (3 tests) verifies final five-column Gesture geometry and captures `test-results/gesture-card.png`; the full screenshot was visually inspected. Actual Figma iframe appearance remains pending.

## Exclusive-card update, 2026-11-16

The user superseded independent expansion: only Connector opens initially. Opening another card closes and disables the others; closing the active card permits all closed. The isolated four-card prototype passed keyboard, disabled-fieldset, draft-preservation and reduced-motion browser checks before App wiring. App controls the active card; runtime session guards prevent async writes after switching, including switching away and back. No new storage is added.

## Independent Flow cards, 2026-11-19

Connector, Flowchart and Gesture now expand independently, initially with Connector and Flowchart open. Handoff Notes opens alone. Closing a card makes its controls inert without clearing its inputs. The updated isolated browser check covers independent expansion, Notes isolation, keyboard access and drafts. App uses the same disclosure rules with per-card request epochs. Auto connect remains enabled when Connector and the other Flow cards are expanded, as confirmed by the user.
