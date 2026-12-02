# Code tour — how to read and explain this project

This file walks through the whole codebase **in the order you would explain it to
someone**. Read it top to bottom once and you will know where every important
piece lives and why.

> For the same thing **with diagrams**, see [`ARCHITECTURE.md`](ARCHITECTURE.md).
> To learn how to *use* it, see [`USAGE.md`](USAGE.md).

> **Tip:** the file links below are clickable. In VS Code's Markdown preview
> (**Ctrl+Shift+V**), **Ctrl+Click** a link to open that file — and to the exact
> line when the link ends in `#L<number>`.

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

That loop is the heart of everything. Each part below tells you the file to open.

---

## The building blocks, and the file for each

### Reading the page, and the action vocabulary
*"Turn a web page into something an AI can reason about, and decide what the AI
is allowed to do."*

- [`packages/shared/src/actions.ts`](../packages/shared/src/actions.ts) — the
  **fixed list of actions** the AI may use (click, type, navigate, assert…).
  Written with Zod so an invalid action can never even be parsed. This is the
  AI's entire vocabulary.
- [`packages/server/src/engine/perception.ts`](../packages/server/src/engine/perception.ts) —
  takes a live page and produces a numbered list of the things you can interact
  with, e.g. `[7] button "Sign in"`. The AI never sees raw HTML; it sees this
  tidy list.

### Asking the AI, then checking its answer
*"The AI proposes one action; a checker refuses anything it should not do."*

- [`packages/server/src/ai/generator.ts`](../packages/server/src/ai/generator.ts) —
  builds the prompt and asks the AI for **one** action.
- [`packages/server/src/engine/validator.ts`](../packages/server/src/engine/validator.ts) —
  the safety gate. Refuses anything unsupported, pointing at an element that is
  not there, off the website's own domain, or just repeating itself. If refused,
  the AI is asked to try again (up to three times).

### Doing the action in a real browser
*"Actually click, type, and navigate in Chromium, and save proof."*

- [`packages/server/src/engine/executor.ts`](../packages/server/src/engine/executor.ts) —
  performs one checked action.
- [`packages/server/src/engine/runner.ts`](../packages/server/src/engine/runner.ts) —
  the **main loop**: observe → ask → check → do → repeat, until the AI says
  `finish`. This is the single most important file. Start here when explaining
  "how a run works".
- [`packages/server/src/engine/evidence.ts`](../packages/server/src/engine/evidence.ts) —
  saves a screenshot per step and a Playwright trace per run.

### Reporting: the dashboard and bug reports
*"Show the results, and write a bug report when a test fails."*

- [`packages/server/src/ai/bugs.ts`](../packages/server/src/ai/bugs.ts) — writes a
  bug report (steps to reproduce, expected vs actual, the rule it relied on).
- [`packages/web/`](../packages/web) — the whole dashboard (see "The dashboard"
  below).

---

## Following one test run from start to finish

This is the story to tell in a demo. Open the files as you go.

1. **You press "Run"** on a test in the dashboard.
   → [`packages/web/src/pages/tabs/TestCasesTab.tsx`](../packages/web/src/pages/tabs/TestCasesTab.tsx)
   calls the API.

2. **The request arrives** at the server.
   → [`packages/server/src/routes/testcases.ts`](../packages/server/src/routes/testcases.ts#L97)
   receives it and calls `startRun`.

3. **The run is queued** (one at a time).
   → [`packages/server/src/services/runService.ts`](../packages/server/src/services/runService.ts#L29)
   holds the queue and, when a slot is free, starts the run.

4. **The run loop begins.**
   → [`packages/server/src/engine/runner.ts`](../packages/server/src/engine/runner.ts#L77):
      - open the page in Chromium
      - **observe** it → [`engine/perception.ts`](../packages/server/src/engine/perception.ts)
      - **ask the AI** for one action → [`ai/generator.ts`](../packages/server/src/ai/generator.ts)
      - **check** it → [`engine/validator.ts`](../packages/server/src/engine/validator.ts)
      - **do** it → [`engine/executor.ts`](../packages/server/src/engine/executor.ts)
      - save a screenshot → [`engine/evidence.ts`](../packages/server/src/engine/evidence.ts)
      - repeat until the AI says `finish(pass)` or `finish(fail)`

5. **The verdict is judged** against the website's own rules, inside the loop.

6. **After the run** the policy runs.
   → back in [`runService.ts`](../packages/server/src/services/runService.ts): if it
   failed because the *app* misbehaved, file a bug report
   ([`ai/bugs.ts`](../packages/server/src/ai/bugs.ts)); a *tool* failure (e.g. the
   browser could not load the page) never becomes a bug.

7. **You watch it live** in the dashboard, step by step, over Server-Sent Events.
   → [`packages/web/src/pages/RunPage.tsx`](../packages/web/src/pages/RunPage.tsx).

---

## The server, folder by folder

`packages/server/src/`

- [`index.ts`](../packages/server/src/index.ts) — starts the server.
- [`app.ts`](../packages/server/src/app.ts) — wires up the API routes.
- [`config.ts`](../packages/server/src/config.ts) — reads settings from `.env`.
- [`db.ts`](../packages/server/src/db.ts) — the database connection (SQLite via Prisma).
- [`events.ts`](../packages/server/src/events.ts) — the live "a step just happened" event stream.

- [`engine/`](../packages/server/src/engine) — **the browser automation.** The run
  loop, reading the page, performing actions, saving evidence, finding elements.
  The most code lives here because driving a real browser reliably is the hard
  part.
- [`ai/`](../packages/server/src/ai) — **everything that talks to the AI.** Choosing
  a provider, building prompts, generating one action, writing bug reports.
- [`routes/`](../packages/server/src/routes) — **the API.** One file per group of
  endpoints (projects, test cases, runs, bug reports, system/health).
- [`services/`](../packages/server/src/services) — **orchestration and policy.** The
  run queue, the after-a-run decisions, project statistics, housekeeping.

Each of those folders has its own `README.md` with a one-line description of
every file inside it.

---

## The dashboard, folder by folder

`packages/web/src/`

- [`App.tsx`](../packages/web/src/App.tsx) — the shell: sidebar, routing, dark mode.
- [`api.ts`](../packages/web/src/api.ts) — one small helper for calling the server,
  plus the TypeScript shapes of what the server returns.
- [`main.tsx`](../packages/web/src/main.tsx) — the entry point React mounts into.
- [`nav.tsx`](../packages/web/src/nav.tsx) — the list of tabs a project page shows.

- [`pages/`](../packages/web/src/pages) — one file per screen (Projects, a Project, a
  Run, a Bug, Settings).
- [`pages/tabs/`](../packages/web/src/pages/tabs) — the tabs inside a project page
  (Overview, Test cases, Runs, Bug reports, Settings).
- [`components/`](../packages/web/src/components) — shared pieces (buttons, cards, the
  hand-drawn charts, icons).

---

## The shared package

[`packages/shared/src/`](../packages/shared/src) holds the things the server and the
dashboard must agree on, so a change to either side cannot drift out of sync:

- [`actions.ts`](../packages/shared/src/actions.ts) — the AI's action vocabulary.
- [`types.ts`](../packages/shared/src/types.ts) — the shapes of runs, steps, results, etc.
- [`script.ts`](../packages/shared/src/script.ts) — how an element is located on a page (the locator types).
- [`lint.ts`](../packages/shared/src/lint.ts) — the "does this instruction state an outcome?" checks that run as you type.
- [`pricing.ts`](../packages/shared/src/pricing.ts) — the rough cost estimate for AI calls.

---

## Where to start reading, by goal

- **"Explain the whole thing in 10 minutes"** → this file, then
  [`engine/runner.ts`](../packages/server/src/engine/runner.ts#L77).
- **"Show the AI picking an action"** →
  [`ai/generator.ts`](../packages/server/src/ai/generator.ts) then
  [`engine/validator.ts`](../packages/server/src/engine/validator.ts).
- **"Show how a page becomes AI-readable"** →
  [`engine/perception.ts`](../packages/server/src/engine/perception.ts).
- **"Show the dashboard"** → [`web/src/App.tsx`](../packages/web/src/App.tsx) then
  [`web/src/pages/tabs/OverviewTab.tsx`](../packages/web/src/pages/tabs/OverviewTab.tsx).
- **"Show the database"** →
  [`server/prisma/schema.prisma`](../packages/server/prisma/schema.prisma).
