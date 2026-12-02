# Code tour — how to read and explain this project

This file walks through the whole codebase **in the order you would explain it to
someone**. Read it top to bottom once and you will know where every important
piece lives and why.

> For the same thing **with diagrams**, see
> [`ARCHITECTURE.md`](ARCHITECTURE.md).

The project is a monorepo: three small packages that work together.

```
packages/
  shared/     the words the AI is allowed to use, shared by server and web
  server/     the brain: talks to the AI, drives the browser, stores results
  web/        the dashboard you look at in the browser
  demo-shop/  a tiny fake shop (ShopMax) to test against, with bugs on purpose
```

The whole idea in one sentence:

> You write a test in plain English. The server shows the web page to an AI, the
> AI picks one action at a time, a checker makes sure the action is allowed, a
> real Chromium browser performs it, and at the end the AI decides whether the
> website behaved correctly — and files a bug report if it did not.

That loop is the heart of everything. It maps to the six modules from the
project slides (M1–M6). Each module below tells you the file to open.

---

## The six modules, and the file for each

### M1 — Reading the page and the action vocabulary
*"Turn a web page into something an AI can reason about, and decide what the AI
is allowed to do."*

- `packages/shared/src/actions.ts` — the **fixed list of actions** the AI may use
  (click, type, navigate, assert…). Written with Zod so an invalid action can
  never even be parsed. This is the AI's entire vocabulary.
- `packages/server/src/engine/perception.ts` — takes a live page and produces a
  numbered list of the things you can interact with, e.g. `[7] button "Sign in"`.
  The AI never sees raw HTML; it sees this tidy list.

### M2 — Asking the AI, then checking its answer
*"The AI proposes one action; a checker refuses anything it should not do."*

- `packages/server/src/ai/generator.ts` — builds the prompt and asks the AI for
  **one** action.
- `packages/server/src/engine/validator.ts` — the safety gate. Rejects anything
  unsupported, pointing at an element that is not there, off the website's own
  domain, or just repeating itself. If rejected, the AI is asked to try again
  (up to three times).

### M3 — Doing the action in a real browser
*"Actually click, type, and navigate in Chromium, and save proof."*

- `packages/server/src/engine/executor.ts` — performs one validated action.
- `packages/server/src/engine/runner.ts` — the **main loop**: observe → ask →
  validate → do → repeat, until the AI says `finish`. This is the single most
  important file. Start here when explaining "how a run works".
- `packages/server/src/engine/evidence.ts` — saves a screenshot per step and a
  Playwright trace per run.

### M4 — Coverage: what has been tested
*"Measure how much of your requirements list your tests actually cover."*

- `packages/server/src/ai/traceability.ts` — links each test to the requirements
  it checks and computes coverage from real results (no AI guessing involved).
- `packages/server/src/ai/coverage.ts` — the AI-assisted coverage view.

### M5 — (removed in this first iteration)
The original project later added automatic discovery of *missing* tests. This
first-iteration build does not include it — see `README.md` section "Limits and
scope".

### M6 — Reporting: the dashboard and bug reports
*"Show the results, and write a bug report when a test fails."*

- `packages/server/src/ai/bugs.ts` — writes a bug report (steps to reproduce,
  expected vs actual, the rule it relied on).
- `packages/web/` — the whole dashboard (see "The dashboard" below).

---

## Following one test run from start to finish

This is the story to tell in a demo. Open the files as you go.

1. **You press "Run"** on a test in the dashboard.
   → `packages/web/src/pages/tabs/TestCasesTab.tsx` calls the API.

2. **The request arrives** at the server.
   → `packages/server/src/routes/testcases.ts` receives it and calls `startRun`.

3. **The run is queued** (one at a time).
   → `packages/server/src/services/runService.ts` holds the queue and, when a
   slot is free, starts the run.

4. **The run loop begins.**
   → `packages/server/src/engine/runner.ts`:
      - open the page in Chromium
      - **observe** it → `engine/perception.ts`
      - **ask the AI** for one action → `ai/generator.ts`
      - **validate** it → `engine/validator.ts`
      - **do** it → `engine/executor.ts`
      - save a screenshot → `engine/evidence.ts`
      - repeat until the AI says `finish(pass)` or `finish(fail)`

5. **The verdict is judged** against the website's own rules, inside the loop.

6. **After the run** the policy runs.
   → back in `runService.ts`: if it failed because the *app* misbehaved, file a
   bug report (`ai/bugs.ts`); a *tool* failure (e.g. the browser could not load
   the page) never becomes a bug.

7. **You watch it live** in the dashboard, step by step, over Server-Sent Events.
   → `packages/web/src/pages/RunPage.tsx`.

---

## The server, folder by folder

`packages/server/src/`

- `index.ts` — starts the server.
- `app.ts` — wires up the API routes.
- `config.ts` — reads settings from `.env`.
- `db.ts` — the database connection (SQLite via Prisma).
- `events.ts` — the live "a step just happened" event stream.

- `engine/` — **the browser automation.** The run loop, reading the page,
  performing actions, saving evidence, finding elements. The most code lives
  here because driving a real browser reliably is the hard part.
- `ai/` — **everything that talks to the AI.** Choosing a provider, building
  prompts, generating one action, writing bug reports, computing coverage.
- `routes/` — **the API.** One file per group of endpoints (projects, test
  cases, runs, analysis/coverage+bugs, system/health).
- `services/` — **orchestration and policy.** The run queue, the after-a-run
  decisions, project statistics, housekeeping.

Each of those folders has its own `README.md` with a one-line description of
every file inside it.

---

## The dashboard, folder by folder

`packages/web/src/`

- `App.tsx` — the shell: sidebar, routing, dark mode.
- `api.ts` — one small helper for calling the server, plus the TypeScript shapes
  of what the server returns.
- `main.tsx` — the entry point React mounts into.
- `nav.tsx` — the list of tabs a project page shows.

- `pages/` — one file per screen (Projects, a Project, a Run, a Bug, Settings).
- `pages/tabs/` — the tabs inside a project page (Overview, Test cases, Runs,
  Coverage, Bug reports, Requirements, Settings).
- `components/` — shared pieces (buttons, cards, the hand-drawn charts, icons).

---

## The shared package

`packages/shared/src/` holds the things the server and the dashboard must agree
on, so a change to either side cannot drift out of sync:

- `actions.ts` — the AI's action vocabulary (M1).
- `types.ts` — the shapes of runs, steps, results, etc.
- `script.ts` — how an element is located on a page (the locator types).
- `lint.ts` — the "does this instruction state an outcome?" checks that run as
  you type.
- `pricing.ts` — the rough cost estimate for AI calls.

---

## Where to start reading, by goal

- **"Explain the whole thing in 10 minutes"** → this file, then
  `engine/runner.ts`.
- **"Show the AI picking an action"** → `ai/generator.ts` then
  `engine/validator.ts`.
- **"Show how a page becomes AI-readable"** → `engine/perception.ts`.
- **"Show the dashboard"** → `web/src/App.tsx` then
  `web/src/pages/tabs/OverviewTab.tsx`.
- **"Show the database"** → `server/prisma/schema.prisma`.
