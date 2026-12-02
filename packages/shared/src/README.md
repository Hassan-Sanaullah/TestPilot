# shared/ — the things the server and the dashboard must agree on

This small package is imported by both the server and the web dashboard. Putting
these shared definitions in one place means the two sides can never drift apart:
if you change a shape here, TypeScript flags every place on both sides that
needs updating.

| File | What it holds |
|---|---|
| `actions.ts` | **The AI's vocabulary** (M1): the fixed list of actions it may use (click, type, assert…), written with Zod so an invalid action cannot be parsed. |
| `types.ts` | The shapes of the main things: an observed element, a run, a step, a result. |
| `script.ts` | How an element is located on a page (the locator types), used to find it again and to show it on the run page. |
| `lint.ts` | The "does this instruction say what must be true afterwards?" checks that run in the browser as you type a test. |
| `pricing.ts` | A rough cost estimate for AI calls, per provider and model. |
| `index.ts` | Re-exports everything above so other packages can import from `@testpilot/shared`. |
