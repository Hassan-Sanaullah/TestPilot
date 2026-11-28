# TestPilot developer guide

For a developer who has just cloned this repository. It answers three questions: what is this
project, what is in each folder and file, and where do I go to change something.

It is a map, not a tutorial. For installing and using the product read the [README](../README.md).
For the reasoning behind the design, and a stage-by-stage walkthrough of the pipeline, read
[HOW-IT-WORKS.md](HOW-IT-WORKS.md).

---

## Contents

1. [What this project is](#1-what-this-project-is)
2. [The three ideas everything is built on](#2-the-three-ideas-everything-is-built-on)
3. [Vocabulary](#3-vocabulary)
4. [Get it running](#4-get-it-running)
5. [The repository at a glance](#5-the-repository-at-a-glance)
6. [packages/shared](#6-packagesshared)
7. [packages/server](#7-packagesserver)
8. [packages/web](#8-packagesweb)
9. [packages/demo-shop](#9-packagesdemo-shop)
10. [docs/](#10-docs)
11. [Following one request through the code](#11-following-one-request-through-the-code)
12. [The database](#12-the-database)
13. [The HTTP API](#13-the-http-api)
14. [Where do I change…?](#14-where-do-i-change)
15. [Rules that will bite you](#15-rules-that-will-bite-you)
16. [Testing](#16-testing)
17. [Configuration](#17-configuration)
18. [Commands](#18-commands)
19. [Known gaps](#19-known-gaps)

---

## 1. What this project is

TestPilot is an AI-assisted web testing platform. You give it a website; it explores the site,
works out tests, runs them in a real Chromium browser, decides whether the site behaved correctly,
and files bug reports.

It is a final-year project, converted from an earlier prototype called *Agentic Web Navigator*
(an Electron app with a Python agent). The idea of reading a page as a numbered list of elements,
and the observe-then-act loop, came from that prototype. Everything specific to testing is new.

It is one npm-workspaces monorepo, all TypeScript, with four packages:

| Package | What it is | Language |
|---|---|---|
| `packages/shared` | The action vocabulary and the types both sides share | TypeScript |
| `packages/server` | The API, the browser engine, the AI layer, the database | TypeScript (ESM) |
| `packages/web` | The React dashboard | TypeScript + React |
| `packages/demo-shop` | **ShopMax**, a practice website with five deliberate bugs | Plain JavaScript |

---

## 2. The three ideas everything is built on

If you understand these, the rest of the code is organised in a way that will make sense.

**1. The AI writes a test once; a compiled script runs it forever after.**
AI browser agents succeed on roughly 60–70% of real-world tasks, so a suite driven by an agent on
every run would inherit that failure rate. So the first run of a test is AI-driven, that run is
*compiled* into a script of verified locators, and every later run replays the script with no AI
at all. Under two seconds, zero API calls, identical every time. The code for this is
`engine/runner.ts` (authoring), `engine/script.ts` (compiling) and `engine/replay.ts` (replaying).

**2. A site is judged against its own stated rules.**
If a form says "At least 8 characters" and accepts `123`, the site has contradicted itself, and
nobody had to write a specification for that to be checkable. Every verdict records where its
expectation came from (an *oracle*): the test said so, the page said so, or it is wrong on any
site (a server error). See `runner.ts` (`oracleForAssertion`) and `validator.ts`.

**3. Most tests are computed, not generated.**
The explorer reads each form's real constraints out of the HTML (`required`, `minlength`,
`type="email"`…). `ai/design.ts` turns those into boundary, required-field and format tests with
ordinary code: no model, no API key, same output every time. The AI is kept for what cannot be
computed, such as what a successful checkout means.

A fourth rule runs through all of it and is worth memorising now:

> **A failure is either the application's fault (`app`) or the tool's (`tool`).**
> Only an `app` failure becomes a bug report. A page that would not load, a missing element, a
> CAPTCHA, an expired session — those are `tool` failures and say nothing about the site.

---

## 3. Vocabulary

| Term | Meaning |
|---|---|
| **Project** | One website under test, with its URL, test account and settings |
| **Test case** | A plain-English instruction, plus metadata (technique, rule it checks, target page) |
| **Run** | One execution of a test case. `mode` is `ai` (authoring) or `replay` |
| **Step** | One action within a run, with its screenshot, the page the AI saw, and its locator |
| **Observation** | The page rendered as a numbered list of elements, given to the AI before each decision |
| **Action** | One thing from the fixed vocabulary of 18 (`click`, `type`, `assertText`, …) |
| **Validator** | The check between the AI's output and the browser. Nothing unvalidated is executed |
| **Compiled script** | A recorded run: actions plus a verified locator per element |
| **Known failure** | A script compiled from a run that *failed an assertion*. Replays to check if the bug is fixed |
| **Locator** | How to find an element again: test id, role + name, label, text, CSS, in that order |
| **Alternates** | Up to three extra locators verified against the same element, used to repair a drifted one |
| **App map** | What the explorer learned: pages, forms field by field, stated rules, sample items |
| **Design** | A test computed by `ai/design.ts`. Has a stable `designKey` so it is never duplicated |
| **Oracle** | Whatever decides a behaviour is wrong: `specified`, `stated-rule`, `implicit` or `unstated` |
| **Settle** | Waiting for the page to stop changing after an action |
| **Suite run** | One press of "run all", with one verdict. What a build reports on |
| **Quarantined** | A test that keeps changing its mind. Still runs, no longer decides the suite result |
| **ShopMax** | The practice website in `packages/demo-shop` |
| **M1–M6** | Milestone labels in code comments: M1 observe, M2 generate + validate, M3 execute, M4 coverage, M5 gaps, M6 report. Origin in [PLAN.md](PLAN.md) |

---

## 4. Get it running

Needs Node 20 or newer. Full instructions with screenshots are in the [README](../README.md);
the short version:

```bash
npm run setup           # install, create the database, download Chromium (2-5 minutes)
cp .env.example .env    # then put a free Gemini key in GEMINI_API_KEY
npm run dev             # starts all three servers
```

| Port | What | Open it? |
|---|---|---|
| **5173** | The dashboard | **Yes** |
| 4000 | The API | No — the dashboard proxies `/api` and `/evidence` to it |
| 4100 | ShopMax, the practice site | Only to look at it |

The tests need **no API key and no network**: they use a scripted fake model and a real browser
against ShopMax. `npm test` works on a fresh clone after `npm run setup`.

---

## 5. The repository at a glance

```
.
├── README.md                 install + use, written for a beginner
├── package.json              workspace root; the scripts you actually type
├── tsconfig.base.json        TypeScript settings shared by every package
├── .env.example              every setting, documented. Copy to .env (never committed)
│
├── packages/
│   ├── shared/               the fixed action schema + shared types      (~800 lines)
│   ├── server/               API, engine, AI layer, database             (~9,800 lines)
│   │   ├── prisma/           schema.prisma + migrations
│   │   ├── scripts/          bench, suite (CI), evaluate, explore, prisma wrapper
│   │   └── src/
│   │       ├── engine/       talks to the browser, never to a model
│   │       ├── ai/           talks to a model (or computes), never to a browser
│   │       ├── services/     orchestration: queue, suites, verification, reports
│   │       ├── routes/       the HTTP surface
│   │       └── test/         test helpers (scripted fake model)
│   ├── web/                  React dashboard                             (~4,600 lines)
│   └── demo-shop/            ShopMax, the practice target
│
└── docs/                     design docs, specs, benchmarks, evaluation results
```

**The one boundary to remember:** everything in `engine/` drives a browser and never calls a
model; everything in `ai/` calls a model (or, in `design.ts`, deliberately does not) and never
touches a browser. That is what lets the engine be tested with a fake model and the AI layer be
tested with fixture data and no browser.

---

## 6. `packages/shared`

No build step: `package.json` points `main` and `types` straight at `src/index.ts`, so the server
(via `tsx`) and the dashboard (via Vite) consume it as TypeScript source. Change a type here and
both sides see it immediately — and both fail to compile if they disagree.

| File | What it is |
|---|---|
| `src/actions.ts` | **The action vocabulary.** A Zod discriminated union of all 18 actions, the `ProposalSchema` (one action or a plan of up to five), `ENDS_BATCH` (actions that cut a plan short), the prompt documentation of each action, and `describeAction` for logs and UI. Anything not in this file cannot reach the browser |
| `src/script.ts` | The `TestScript` shape: steps, the verified `ElementRef` per target, its `alternates`, and `expectation` (`pass` or `known-failing`) |
| `src/types.ts` | Types shared by server and dashboard: `RunEvent` (the SSE payloads), `StepDTO`, the placeholder list and what each means |
| `src/lint.ts` | The deterministic half of instruction review: does this text state an expected outcome? |
| `src/pricing.ts` | Per-model price table and `estimateCost`. Free tiers return zero. Prices are indicative |
| `src/index.ts` | Re-exports the above |

---

## 7. `packages/server`

ESM, run with `tsx`. **Imports have no file extension.** Express 4, Prisma 6, Zod 3, Playwright —
the major versions are pinned; do not upgrade them casually.

### 7.1 `src/` root

| File | What it is |
|---|---|
| `index.ts` | Entry point. Connects the database, marks runs left "running" by a crash as errors, starts the evidence sweep, listens, and closes the shared browser on `SIGINT`/`SIGTERM` |
| `app.ts` | Builds the Express app: mounts every router under `/api`, serves `/evidence` (screenshots, traces) |
| `config.ts` | **Every setting**, read from the repo-root `.env`. Computes the absolute SQLite path if `DATABASE_URL` is unset |
| `db.ts` | The Prisma client, plus `json()` — parse a text column or return a default instead of throwing |
| `events.ts` | The in-process event bus. The runner publishes; the SSE routes subscribe |
| `http.ts` | `h()` (async-handler wrapper), `parseBody` (Zod), `HttpError`, error middleware |

### 7.2 `src/engine/` — drives the browser, never calls a model

**The loop:**

| File | What it is |
|---|---|
| `runner.ts` | **The heart.** One call = one AI-authored run: observe → ask the model → validate → execute → record evidence, repeated until a verdict. Plans of several actions, the page-changes feed, implicit-oracle listeners, compiling the result. Also `saveStep` and the oracle classification |
| `replay.ts` | Runs a compiled script with no model. Waits for elements, falls back to alternates, asks the model only as a last resort, handles tabs and known failures |
| `perception.ts` | **M1.** A function injected into the page turns it into the numbered element list; also `collectText` (what a person can read), `diffText` (what changed), `pageFingerprint` |
| `validator.ts` | **M2.** Checks every action against the live page and the run's state. `validateBatch` for plans. Rejections are fed back to the model |
| `executor.ts` | **M3.** Maps a validated action onto Playwright calls. All assertions live here, including `assertValidation`, `assertCount`, `assertOrder`. Never forces a click |

**Making it robust:**

| File | What it is |
|---|---|
| `locator.ts` | Records how to find an element again. Proposes candidates in Playwright's preferred order and *verifies each against the live page*. `resolveRefWaiting` retries for up to 5 s |
| `script.ts` | Compiles a run into a `TestScript`; renders a script as a Playwright `.spec.ts` (one test or a whole project) |
| `settle.ts` | `MutationObserver`-based waiting. Armed *before* an action so a change that starts later is still seen |
| `tabs.ts` | `TabSet`: the open tabs and which is current. Shared by the runner and replay |
| `blockers.ts` | Detects CAPTCHA, bot walls and empty pages, with a plain-words message for each |
| `browserPool.ts` | One Chromium for the whole server; each run gets its own isolated context |
| `session.ts` | Which saved login a run starts from, where it starts, and expiry detection |
| `evidence.ts` | Screenshots (JPEG) and Playwright traces, and where they are stored |
| `placeholders.ts` | `{{unique_email}}`, `{{today}}`, `{{data.coupon}}`… and the password rule below |
| `sampleFiles.ts` | PNG/PDF/text/CSV generated in memory for the `upload` action |
| `urls.ts` | `sameTarget`, `registrableDomain`, `isFirstParty` |
| `timing.ts` | A measurement hook that does nothing unless a benchmark asks for it |

**Understanding the application:**

| File | What it is |
|---|---|
| `explorer.ts` | Walks the site and builds the app map: pages, forms field by field with their constraints, stated rules, sample items. Three tabs at once; two passes (signed out, then signed in) |
| `inventory.ts` | Accumulates every interactive element ever observed, used for feasibility checks |

`engine/*.test.ts` sit beside the code they test (see [§16](#16-testing)).

### 7.3 `src/ai/` — talks to a model, never to a browser

| File | What it is |
|---|---|
| `provider.ts` | One HTTP client for every provider (they all speak the OpenAI-compatible API). Backoff on 429, `MockProvider` for tests |
| `router.ts` | Routes calls by role (`step` cheap and fast, `reason` stronger), falls back across providers, then to a cache |
| `prompts.ts` | **Every prompt in one place.** The generator's system prompt is the one that matters most |
| `generator.ts` | Keeps the per-run conversation and asks for the next action. Trims old observations |
| `design.ts` | **Computes tests with no model.** Boundary, required, format, equivalence, uniqueness, selection, listing flows. Pure functions over the app map |
| `suite.ts` | "What do you want to test?" Combines computed designs with model-written flows |
| `traceability.ts` | Requirement coverage computed from stored test-to-requirement links. Also proposes links |
| `structural.ts` | Coverage that needs no requirements: pages, forms, fields, rules touched |
| `coverage.ts` | The older model-judged coverage. Kept for the evaluation's comparison arm (`?mode=llm`) |
| `gaps.ts` | Finds what is untested from three sources: unrun designs, structural gaps, requirement gaps |
| `gapFilter.ts` | Word-overlap and feasibility helpers |
| `requirements.ts` | Proposes a requirements list from the app map |
| `bugs.ts` | Files bug reports, fingerprints them so a repeat raises a count, and files the implicit server-error bug |
| `lint.ts` | The model-assisted half of instruction review |

### 7.4 `src/services/` — orchestration

| File | What it is |
|---|---|
| `runService.ts` | The run queue (total and AI-authoring concurrency limits; serial for projects with a reset hook), cancellation, and the **post-run policy**: retry once alone, file a bug, queue a verification replay |
| `suiteService.ts` | Starts a suite and tallies it. Only *final* results count; the later attempt wins |
| `verify.ts` | Checks a freshly compiled script reproduces; discards it if not |
| `flakiness.ts` | Quarantine rules; detects when tests interfere with each other |
| `reports.ts` | JUnit XML and the self-contained HTML report |
| `stats.ts` | Everything the Overview page shows |
| `authCapture.ts` | "Record a login session": opens a visible browser for the user to sign in by hand |
| `housekeeping.ts` | Deletes old evidence at start-up, except where it backs an open bug |

### 7.5 `src/routes/`

One file per area, all mounted under `/api` — see [§13](#13-the-http-api). `projects.ts`,
`testcases.ts`, `runs.ts` (including the two SSE streams), `suites.ts`, `analysis.ts` (coverage,
gaps, bugs), `system.ts` (health, LLM status).

### 7.6 Everything else in `packages/server`

| Path | What it is |
|---|---|
| `prisma/schema.prisma` | The data model. 14 models. SQLite, but one line changes it to PostgreSQL |
| `prisma/migrations/` | Seven migrations, applied in order by `npm run db:setup` |
| `scripts/prisma.mjs` | Wrapper that loads the root `.env` and supplies an absolute SQLite path. **Always use this**, not bare `prisma` |
| `scripts/suite.mts` | `npm run suite`: run a project's suite for a build. Exit 0 / 1 / 2 / 3 |
| `scripts/bench.mts` | `npm run bench`: where does a run spend its time? Writes to `docs/benchmarks/` |
| `scripts/evaluate.mts` | `npm run evaluate`: the research measurement, against a buggy and a clean shop |
| `scripts/evaluate.bugs.ts` | Ground truth: the five seeded bugs and how a bug report is matched to one |
| `scripts/explore.mts` | `npm run explore -- <url>`: map any site from the command line |
| `src/test/globalSetup.ts` | Migrates the dedicated test database before the suite |
| `src/test/scripted.ts` | `ScriptedProvider` (a fake model that picks real element indices) and `forbiddenProvider` (throws if touched) |
| `src/types/demo-shop.d.ts` | Types for the plain-JavaScript demo shop |
| `vitest.config.ts` | Test config: separate database, headless, **files run one at a time** |

---

## 8. `packages/web`

React 18, Vite 6, Tailwind 3, React Router. In dev, Vite proxies `/api` and `/evidence` to port 4000
(`vite.config.ts`). There is **no chart library**; the charts are hand-written SVG.

| Path | What it is |
|---|---|
| `src/main.tsx` | Mounts the app |
| `src/App.tsx` | The shell: sidebar, top bar, routes. Holds the current-project state the sidebar reads |
| `src/nav.tsx` | `PROJECT_TABS` and the context that lets the sidebar and the project page share "which tab". The tab lives in the URL as `?tab=` |
| `src/api.ts` | Fetch wrapper and **the dashboard's own copy of every API type**. See the warning in [§15](#15-rules-that-will-bite-you) |
| `src/index.css` | Design tokens as CSS variables (light and `html.dark`), and the component classes (`.card`, `.btn-primary`, `.glass`…) |
| `tailwind.config.js` | Tailwind bound to those variables, plus the brand and data colours |

**Pages** (`src/pages/`)

| File | Shows |
|---|---|
| `ProjectsPage.tsx` | The list of projects, and the one-click ShopMax demo |
| `ProjectPage.tsx` | A project: renders whichever tab `?tab=` names |
| `RunPage.tsx` | One run. The step list drives the screenshot, error, "what the AI saw" and locator panels. Live over SSE |
| `BugPage.tsx` | One bug report |
| `SettingsPage.tsx` | AI provider status |

**Tabs** (`src/pages/tabs/`) — one file per sidebar item:
`OverviewTab`, `TestCasesTab`, `RunsTab`, `CoverageTab`, `GapsTab`, `BugsTab`,
`RequirementsTab`, `AppMapTab`, `SettingsTab`.

**Components** (`src/components/`)

| File | What it is |
|---|---|
| `ui.tsx` | The shared kit: `Card`, `StatusBadge`, `CircleBadge`, `Toggle`, `Tabs`, `Modal`, toasts, `useAsync`, `useRunEvents`, `useDarkMode`… |
| `charts.tsx` | `LineChart`, `Donut`, `Ring`, `MeasureRow`, `TrendBars` — all SVG |
| `icons.tsx` | Inline stroke icons and the logo. No emoji, no icon font |
| `QuickTest.tsx` | The "Explore my app and write tests" panel. Keeps drafts in `sessionStorage` per project so leaving the page does not lose them |

---

## 9. `packages/demo-shop`

**ShopMax**: a small e-commerce site, plain Express with server-rendered HTML, built to be an awkward
test target. It has a blocking cookie banner, a hover mega-menu, modals, a shadow-DOM rating widget,
an iframe, a native `confirm()`, a three-step checkout, debounced async validation and a login-gated
admin area.

It carries **five deliberate bugs**, each individually switchable, so the evaluation can measure
false alarms as well as detection:

| # | Bug |
|---|---|
| 1 | The coupon `SAVE10` is advertised as 10% off but takes 20% |
| 2 | Search is case-sensitive |
| 3 | Pagination drops the selected category |
| 4 | The admin order total sorts as text, not as a number |
| 5 | A short password is accepted when it contains a digit |

| File | What it is |
|---|---|
| `src/app.js` | `createShopApp({ bugs })`. The bugs are marked `SEEDED BUG #n`. Also the test hooks below |
| `src/data.js` | The 120 generated products and seed users |
| `src/views.js` | HTML templates, including the cookie banner and footer |
| `src/server.js` | Starts it on `SHOP_PORT` (4100). `SHOP_BUGS=1,3,5` or `none` picks which bugs are live |
| `README.md` | The bugs, a 20-item requirements checklist, and the test accounts |

Test hooks: `POST /__reset` restores seed data; `GET /__health` reports which bugs are live;
`GET /slow` and `GET /help` exist only as fixtures for TestPilot's own tests (a late-appearing
element, a link that opens a new tab). They are not part of what the evaluation measures.

---

## 10. `docs/`

| File | What it is |
|---|---|
| `HOW-IT-WORKS.md` | The full technical explanation: each pipeline stage, the trade-offs, measured figures |
| `DEVELOPER-GUIDE.md` | This file |
| `USAGE.md` | A longer user walkthrough |
| `PLAN.md` | The original design, and where M1–M6 come from |
| `V2-HARDENING.md` | What broke on real websites and how it was fixed; ends with a V7 section |
| `V7-FINAL-PRODUCT-PLAN.md` | The plan for the current version |
| `V7-IMPLEMENTATION-SPEC.md` | Task-level spec: speed, capabilities, interface |
| `V7-TESTING-LOGIC-SPEC.md` | Task-level spec: test design, oracles, coverage |
| `LLM-PROVIDERS.md` | Provider comparison and free-tier limits |
| `design/mockups/` | The approved UI mock-ups, dark and light |
| `benchmarks/` | Output of `npm run bench` |
| `evaluation/` | Output of `npm run evaluate`. **The one result there is incomplete and labelled as such** |

---

## 11. Following one request through the code

### Pressing "Explore my app and write tests"

```
QuickTest.tsx            POST /api/projects/:id/testcases/generate  { explore: true }
routes/testcases.ts      -> ai/suite.ts  generateTests()
ai/suite.ts              -> engine/explorer.ts  exploreApp()      walks the site, writes AppPage rows
                         -> ai/design.ts  designTests()           computes the designed tests (no model)
                         -> ai/router.ts  llm.reason()            one call for the flow tests
                         <- returns drafts, designed first
QuickTest.tsx            shows them; you tick some; "Add and run"
                         POST /api/projects/:id/testcases/bulk  { tests, run: true }
routes/testcases.ts      saves TestCase rows (design metadata included), calls startRun() for each
```

### A run, start to finish

```
services/runService.ts   startRun() creates the Run row, queues it; canStart() applies the limits
engine/runner.ts         executeRun():
                           browserPool.sharedBrowser() -> new context
                           loop:
                             perception.observe()          the element list
                             perception.collectText()      what appeared since last time
                             ai/generator.ts -> router.ts  the model proposes action(s)
                             validator.validateBatch()     reject, or accept a prefix
                             executor.execute()            Playwright; settle.ts waits
                             saveStep() + runEvents.publish()   -> SSE -> RunPage.tsx
                           compileScript()                 -> TestCase.script
runService.afterRun()    retry once alone? file a bug (ai/bugs.ts)? queue a verification replay?
                         recordSuiteResult() if this belonged to a suite
```

### A replay

```
runService.startRun()    sees isReplayable(script) -> mode 'replay'
engine/replay.ts         per step: resolveRefWaiting() -> alternates -> model (last resort)
                         executor.execute(); a known-failing script is judged differently
```

---

## 12. The database

`prisma/schema.prisma`. SQLite has no JSON or enum columns, so enums are strings and JSON is stored
as text — always read through `json()` from `db.ts`, which returns a default instead of throwing.

| Model | What it holds |
|---|---|
| `Project` | The site under test: URL, test account, viewport, allowed domains, budgets, reset hook, `parallel`, `testData`, saved sessions |
| `AppPage` | One discovered page: kind, forms (field by field with constraints), stated rules, sample items, whether it needs a login |
| `Requirement` | A plain-English behaviour the site must satisfy. May carry the page and rule it came from |
| `TestCase` | Instruction plus design metadata, the compiled `script`, `expectation`, `quarantined`, `scriptVerifiedAt` |
| `TestRequirement` | Link table: which requirements a test is evidence for, and whether a person confirmed it |
| `Run` | One execution: `mode`, `status`, `failureKind`, `oracle`, `anomalies`, tokens, model, trace |
| `SuiteRun` | One "run all" with its tally |
| `Step` | One action: the action, the model's reasoning, the observation it saw, its locator, the text that changed |
| `CoverageProfile` / `CoverageItem` | A saved snapshot of coverage, written only when it changes |
| `GapScenario` | A suggested missing test |
| `BugReport` | Fingerprint, `occurrences`, `passingSince`, oracle and the rule quoted |
| `ElementInventory` | Every interactive element ever observed |
| `LlmCache` | Prompt hash → response, served when every provider is down |

**Changing the schema:** edit `schema.prisma`, run
`npm run db:migrate -w @testpilot/server -- --name your_change`, then `npm run db:setup`.

---

## 13. The HTTP API

All under `/api`. The dashboard calls these; so can you.

| Area | Endpoints |
|---|---|
| Health | `GET /health` · `GET /llm/status` |
| Projects | `GET/POST /projects` · `GET/PUT/DELETE /projects/:id` · `GET /projects/:id/stats` |
| Login session | `GET /projects/:id/auth` · `POST …/auth/start` · `POST …/auth/save` · `POST …/auth/cancel` · `DELETE …/auth` |
| App map | `POST /projects/:id/explore` · `GET /projects/:id/map` · `GET /projects/:id/inventory` |
| Requirements | `GET/POST /projects/:id/requirements` · `POST …/requirements/propose` · `PUT/DELETE /requirements/:id` |
| Test cases | `GET/POST /projects/:id/testcases` · `POST …/testcases/generate` · `POST …/testcases/bulk` · `POST …/testcases/review` · `PUT/DELETE /testcases/:id` |
| Running | `POST /testcases/:id/run` · `POST /projects/:id/run-all` · `GET /projects/:id/runs` · `GET /runs/:id` · `POST /runs/:id/cancel` · `GET /runs/:id/trace` |
| Live stream (SSE) | `GET /runs/:id/events` · `GET /events` |
| Scripts | `GET /testcases/:id/script` · `DELETE /testcases/:id/script` · `GET /testcases/:id/spec` · `GET /projects/:id/spec` |
| Suites | `POST/GET /projects/:id/suite-runs` · `GET /suite-runs/:id` · `POST …/cancel` · `GET …/junit` · `GET …/report` |
| Coverage | `GET /projects/:id/coverage/computed` · `POST /projects/:id/coverage` (`?mode=llm` for the model-judged one) · `POST …/coverage/suggest-links` · `POST /testcases/:id/requirements/:reqId` |
| Gaps | `POST /projects/:id/gaps/generate` · `GET /projects/:id/gaps` · `POST /gaps/:id/accept` · `POST /gaps/:id/reject` · `DELETE /gaps/:id` |
| Bugs | `GET /projects/:id/bugs` · `GET/PUT /bugs/:id` · `GET /bugs/:id/markdown` |

---

## 14. Where do I change…?

| I want to… | Go to |
|---|---|
| Add a new action the AI can use | `shared/src/actions.ts` (schema, docs, summary, `describeAction`), then `engine/validator.ts` (rules), `engine/executor.ts` (behaviour), `engine/script.ts` (Playwright export). Add a test to `assertions.test.ts` or `batch.test.ts` |
| Change what the AI is told | `ai/prompts.ts` (`GENERATOR_SYSTEM`) and `shared/src/actions.ts` (`ACTION_DOCS`) |
| Change how the page is shown to the AI | `engine/perception.ts` (`COLLECT_JS`, `renderObservation`) |
| Add a kind of computed test | `ai/design.ts`, then `ai/design.test.ts` |
| Teach the explorer to read something new | `engine/explorer.ts` (`EXTRACT_JS`), then `FormField` / `DiscoveredPage` types |
| Add a placeholder like `{{iban}}` | `engine/placeholders.ts`, `shared/src/types.ts` (`PLACEHOLDERS`, `PLACEHOLDER_HELP`) |
| Change when a failure is "the app's fault" | `engine/runner.ts` (`finishOutcome`, `oracleForAssertion`), `engine/replay.ts`, `services/runService.ts` (`afterRun`) |
| Change the retry or bug-filing policy | `services/runService.ts` (`afterRun`), `ai/bugs.ts` |
| Change concurrency | `.env` (`RUN_CONCURRENCY`, `AI_CONCURRENCY`); logic in `services/runService.ts` (`canStart`) |
| Add or change a database field | `prisma/schema.prisma` → migrate → update `web/src/api.ts` → add a case to `routes/runs.api.test.ts` |
| Add an API endpoint | the matching file in `src/routes/`, mounted already in `app.ts` |
| Add a dashboard screen | a file in `web/src/pages/tabs/`, a key in `web/src/nav.tsx`, a line in `ProjectPage.tsx` |
| Change colours or the theme | `web/src/index.css` (variables), `web/tailwind.config.js` |
| Add an LLM provider | `ai/provider.ts` (if it is OpenAI-compatible, only `config.ts` and `ai/router.ts` need an entry) |
| Change a seeded bug | `demo-shop/src/app.js` — and `engine/shopbugs.test.ts`, `scripts/evaluate.bugs.ts` |
| Add a model's price | `shared/src/pricing.ts` |

---

## 15. Rules that will bite you

Each of these was learned the hard way. They are not style preferences.

1. **Never use Playwright's `force: true`.** It clicks coordinates, so if an overlay covers the
   button the click lands on the overlay and the action *appears* to succeed. Report the blocker
   to the model instead (`interceptingElement` in `executor.ts`).
2. **Never call `observe()` between resolving an element and acting on it.** `observe()` strips
   every `data-tp-id` attribute first. Replay tags the element *last*, immediately before the
   action.
3. **`{{test_password}}` is never expanded into a prompt.** Only `applySecretPlaceholders` in the
   executor substitutes it, inside the browser. Log lines go through `redact()`.
4. **A tool failure must never become a bug report.** Anything that is not a failed assertion or a
   grounded `finish(fail)` gets `failureKind: 'tool'`.
5. **Page scripts are strings, and strings eat backslashes.** JavaScript kept in a TypeScript
   template literal (`COLLECT_JS`, `TEXT_JS`, …) loses one level of escaping, so `\s` reaches the
   browser as plain `s` and a whitespace regex silently becomes "delete every letter s". Write
   `\\s`. Turn the string into a real function with `new Function('return (' + SRC + ')')()`
   before passing it to `evaluate`.
6. **The dashboard's types are not connected to the server's.** `web/src/api.ts` declares its own
   copy of every response shape, so the compiler cannot tell you when they drift — a raw JSON
   string once crashed the run page to blank with a green typecheck and a green test suite.
   `routes/runs.api.test.ts` asserts the wire format; add to it when you add a field.
7. **Arm the settle watcher before the action, not after.** An observer installed afterwards sees
   a quiet page and returns, missing a change that starts a moment later.
8. **`switchTab`'s `index` names a tab, not an element.** Compilation strips every other action's
   `index`; stripping this one made every recorded tab switch replay as "tab 0".
9. **Design keys are project-wide.** `designKey` uses the URL *shape* (`/products/3` and
   `/products/9` are one page), so de-duplicate across the whole project, not per form.
10. **Do not put a relative `DATABASE_URL` in `.env`.** It resolves against the process's working
    directory and silently creates a second, empty database. Leave it unset.
11. **No ShopMax-specific logic in the engine.** No class names, no English-only labels as the only
    path, no assumptions about URL structure. The engine is meant to work on any site.
12. **`overflow-hidden` breaks `position: sticky`.** `Card` with an `orb` prop applies it. Do not
    put a sticky element inside one.
13. **Tests target test environments only.** Never point a run at a production site.

---

## 16. Testing

```bash
npm test                      # everything: 252 tests, 31 files
npm run typecheck             # server and web
cd packages/server
npx vitest run src/engine/validator.test.ts      # one file
npx vitest run -t "known failure"                # by name
```

The suite needs **no API key and no network**. It runs real Chromium against the bundled ShopMax
with a scripted fake model. Tests sit beside the code they test (`foo.ts` / `foo.test.ts`).

| Technique | Why |
|---|---|
| **`ScriptedProvider`** (`src/test/scripted.ts`) | A fake model that can say "click the element labelled *Help centre*" and reads the real index out of the observation. Hard-coding `index: 0` asserts the *order of the page's elements*, which breaks for reasons unrelated to what you are testing |
| **`forbiddenProvider`** | Throws if called. This is how "a replay uses no model" is *proved* rather than asserted |
| **A separate test database** | `vitest.config.ts` points `DATABASE_URL` at `data/test.db`; `globalSetup.ts` migrates it. Your dev data is never touched |
| **`fileParallelism: false`** | Files run one at a time, because the browser tests and the shared database would otherwise interfere |

A full run takes roughly two to three minutes. The integration tests (`runner.integration`,
`replay.*`, `knownFailure`, `design.integration`, `explorer`) are the slow ones.

When you add a behaviour, add a test that would have failed without it. When you fix a bug, add
the test that would have caught it — [V2-HARDENING.md](V2-HARDENING.md) lists the bugs that were
found by building this, each with its regression test.

---

## 17. Configuration

Read from the repo-root `.env` by `packages/server/src/config.ts`. Every setting is documented in
`.env.example`.

| Setting | Default | What it does |
|---|---|---|
| `GEMINI_API_KEY` | — | The default AI provider. Free tier, no card |
| `GROQ_API_KEY`, `OPENAI_API_KEY` | — | Optional alternatives and fallbacks |
| `LLM_PROFILE` | `free` | `free` or `openai` |
| `LLM_STEP_PROVIDER`, `LLM_REASON_PROVIDER` | by profile | Which provider serves each role |
| `GEMINI_MODEL`, `GEMINI_REASON_MODEL` | flash-lite / flash | Cheap per-step model, stronger reasoning model |
| `LLM_STEP_EFFORT` | `minimal` | Thinking budget for per-step calls |
| `LLM_CACHE_FIRST` | `0` | Serve identical prompts from the cache first |
| `PORT` | `4000` | The API |
| `HEADLESS` | `0` | `1` hides the browser window. Suite runs are always headless |
| `MAX_STEPS` | `30` | Hard cap on actions per run |
| `RUN_CONCURRENCY` | `4` | Runs at once |
| `AI_CONCURRENCY` | `2` | Of those, how many may be AI-authoring runs |
| `TRACE` | `on-failure` | `always`, `on-failure` or `off` |
| `EVIDENCE_DIR` | `packages/server/evidence` | Where screenshots and traces go |
| `EVIDENCE_KEEP_DAYS` | `30` | Evidence older than this is deleted at start-up, except behind an open bug |
| `DATABASE_URL` | computed | **Leave unset** (see rule 10) |
| `SHOP_PORT` | `4100` | ShopMax |
| `SHOP_BUGS` | all five | `1,3,5`, `none` or `all` |

---

## 18. Commands

Run from the repo root.

| Command | What it does |
|---|---|
| `npm run setup` | First time only: install, migrate, download Chromium |
| `npm run dev` | Start the dashboard, API and ShopMax together |
| `npm run dev:server` / `dev:web` / `dev:shop` | One at a time |
| `npm test` | The whole test suite |
| `npm run typecheck` | TypeScript across server and web |
| `npm run build` | Production build of the dashboard |
| `npm run db:setup` | Apply migrations and regenerate the Prisma client |
| `npm run db:studio` | Browse the database in a browser |
| `npm run explore -- <url>` | Map any website from the command line |
| `npm run suite -- "<project>" --junit r.xml --report r.html` | Run a project's suite for a build. Exit 0 all passed, 1 a test failed, 2 a test could not run, 3 could not start |
| `npm run bench -- <label>` | Measure where a run spends its time |
| `npm run evaluate -- --arms C,D --reps 3` | The research measurement |

---

## 19. Known gaps

Be aware of these before you start; they are real and not hidden.

- **The evaluation is unfinished.** The harness works end to end against a buggy shop and a clean
  one, but the single complete run was cut short by free-tier rate limiting. Its 0-of-5 detection
  figure is an artefact, and `docs/evaluation/` says so. A usable result needs three repetitions
  in a quiet quota window.
- **No production deployment.** `app.ts` serves `/api` and `/evidence` only; it does not serve the
  built dashboard. `npm run build` produces `packages/web/dist`, but nothing hosts it.
- **No authentication on the dashboard or API.** It is designed to run on your own machine.
- **Chromium only.** Nothing has been verified on Firefox or WebKit.
- **SQLite means one writer.** Fine for one user; use PostgreSQL for anything larger.
- **Prose rules are parsed in English only.** Constraints declared in HTML work in any language.
- **The settle blind spot.** A change that begins after the grace window is not waited for; the
  next assertion's five-second poll is what catches it.
- **The dashboard's types are hand-copied** from the server's (rule 6). Generating them from the
  schema would remove a whole class of bug.

If you pick one of these up, tell whoever is reading the repository next by updating this list.
