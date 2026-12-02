# TestPilot — Iteration 1

**Describe a test in plain English. TestPilot opens a real browser, uses an AI to
carry out the test, decides whether the website behaved correctly, and writes a
bug report when it did not.**

```
Read the page → ask the AI for one action → check it is allowed → do it in Chromium
                            ↓
              repeat until the AI decides the test passed or failed
                            ↓
          judge against the website's own rules → file a bug report on a failure
```

> **This is the first-iteration build**, covering the core modules M1–M6 from the
> project proposal. Later iterations add features such as automatically exploring
> a site and writing its tests for you — those are **not** in this build. See
> [Limits and scope](#limits-and-scope).

**Want to understand the code?** Read [`docs/CODE-TOUR.md`](docs/CODE-TOUR.md) and
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) (diagrams). Every source folder
also has its own `README.md`.

---

## Contents

1. [What it does](#what-it-does)
2. [Features](#features)
3. [Tech stack](#tech-stack)
4. [Before you start (Windows)](#before-you-start-windows)
5. [Getting it running on Windows](#getting-it-running-on-windows)
6. [Which port is what](#which-port-is-what)
7. [Your first test](#your-first-test)
8. [Everyday commands](#everyday-commands)
9. [Project layout](#project-layout)
10. [Limits and scope](#limits-and-scope)
11. [Troubleshooting](#troubleshooting)

---

## What it does

You give TestPilot a website and a sentence such as:

> Open the registration page and register with the password "123". Verify that an
> error about the password being too short is shown and that no account is created.

An AI reads the page, decides what to click, and a real Chromium browser does it.
Every action the AI proposes is checked against a fixed list of allowed actions
**before** it runs, so the browser can never do anything unexpected. A screenshot
is saved at every step. If the website misbehaves, you get a bug report with the
steps to reproduce.

It judges against the **website's own rules**: if a form says *"at least 8
characters"* and then accepts `123`, that is a failure — even though nothing
crashed. That is the kind of bug that ships.

---

## Features

**Writing tests**
- **Plain-English tests** — say what to do and what must be true afterwards. No
  code, no selectors.
- **Live instruction check** — as you type, it warns you if your instruction does
  not state an outcome (a test with no expected result cannot pass or fail
  honestly).
- **Test-data placeholders** — `{{unique_email}}`, `{{test_user}}`,
  `{{test_password}}`, `{{today}}` and more, filled in fresh each run so a
  registration test never collides with itself. The password is never sent to the
  AI.

**Running them**
- **Real browser** — Playwright drives real Chromium; handles dialogs, new tabs,
  and content below the fold.
- **A fixed, checked action set** — the AI may only use a known list of actions,
  and every one is validated against the live page before it runs. Off-site
  navigation and invalid actions are refused.
- **Re-run before reporting** — a failed test is re-run once before a bug is
  filed, so a one-off flaky failure is never reported as a defect.

**Judging the result**
- **Judged against the app's own rules**, with a grounded verdict: expected vs
  actual vs the rule it relied on.
- **App failure vs tool failure** — "the website is broken" is kept separate from
  "the browser could not load the page". Only a real app failure becomes a bug.

**Coverage & requirements**
- Write or paste a **requirements** checklist and link tests to it.
- **Computed coverage** — covered / partly-tested / not-tested / violated,
  calculated from real results (no AI opinion, so it is repeatable).

**Reporting (the dashboard)**
- **Bug reports** with steps to reproduce, expected vs actual, a screenshot, and
  the rule relied on. The same defect seen twice raises a counter instead of
  filing a duplicate.
- **Live run view** — watch a run happen step by step, with the screenshot, the
  AI's view, and the locator for each step.
- **Overview** — pass rate, AI usage/cost, a 14-day trend, and recent runs.
- **Dark mode.**
- A bundled **demo shop (ShopMax)** with bugs seeded on purpose, to test against.

---

## Tech stack

Everything is TypeScript, in one npm-workspaces monorepo. No paid services are
required (the AI uses a free tier).

| Part | Technology | Why |
|---|---|---|
| Language | **TypeScript 5** | One language across browser, server and shared code. |
| Dashboard | **React 18 + Vite 6 + Tailwind CSS 3** | Fast, modern UI; instant reloads during development. |
| Server / API | **Node.js 20 + Express 4** | Small and well understood. |
| Live updates | **Server-Sent Events** | A run streams one way (server → browser). |
| Browser automation | **Playwright (Chromium)** | Reliable clicking/typing and screenshots. |
| Database | **SQLite via Prisma 6** | Zero setup — just a file, no database server to install. |
| Validation | **Zod 3** | The AI's action list is a Zod schema, so an invalid action cannot be parsed. |
| AI | **Any OpenAI-compatible API** (Google Gemini free tier by default; Groq / OpenAI also supported) | One HTTP client covers all three. |
| Tests | **Vitest 3** | 152 tests, including end-to-end tests in real Chromium against the demo shop. |

---

## Before you start (Windows)

You need two free things installed.

### 1. Node.js 20 or newer
Download the **LTS** installer from [https://nodejs.org](https://nodejs.org) and
run it (accept all the defaults). Then open a **new** PowerShell window and check:

```powershell
node --version
```

You should see `v20.x` or higher. If `node` is "not recognized", close the window,
open a new one, and try again (the installer needs a fresh terminal).

### 2. A free AI API key (Google Gemini)
TestPilot uses Google's Gemini by default because it has a genuinely free tier —
no credit card.

1. Go to [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
2. Sign in with a Google account and click **Create API key**
3. Copy the key — you will paste it in a moment

> You can skip the key and still open the dashboard, but tests will not run,
> because running a test needs the AI.

---

## Getting it running on Windows

Open **PowerShell** and run these, one block at a time.

### Step 1 — go to the project folder
```powershell
cd "path\to\Agentic web navigator\Agentic web navigator"
```
(Use the real path on your machine — the folder that contains `package.json`.)

### Step 2 — install everything
```powershell
npm run setup
```
This installs the libraries, creates the database, and downloads a copy of
Chromium. **It takes 2–5 minutes** and prints a lot of text — that is normal.

### Step 3 — add your AI key
In the project root (the folder with `package.json`), copy the template to a file
named `.env` and open it:
```powershell
copy .env.example .env
notepad .env
```
In Notepad, find the line `GEMINI_API_KEY=` and paste your key after the `=`, so
it reads e.g. `GEMINI_API_KEY=AIza...`. Save and close.

### Step 4 — start it
```powershell
npm run dev
```
This starts all three parts at once. When it is ready it prints the addresses.
Open **[http://localhost:5173](http://localhost:5173)** in your browser.

To stop everything, press `Ctrl + C` in that PowerShell window.

---

## Which port is what

| Address | What it is |
|---|---|
| `http://localhost:5173` | **The dashboard** — open this one. |
| `http://localhost:4000` | The server / API (the dashboard talks to it). |
| `http://localhost:4100` | The bundled demo shop (ShopMax), used as a test target. |

---

## Your first test

1. Open **[http://localhost:5173](http://localhost:5173)**.
2. The demo projects may already be there. To make a new one, click **New
   project**, give it a name, and set the Base URL to the demo shop:
   `http://localhost:4100`. (Test account: `test@example.com` / `Password123!`.)
3. Open the project, go to **Test cases**, and click **Write a test**. Try:
   > Open the products page and verify that at least one product is listed.
4. Click **Run**. Watch it happen live under **Runs** — every step, with a
   screenshot.
5. For a test that finds a real (seeded) bug, try:
   > Open the registration page and register with the name "Ada", a fresh email
   > {{unique_email}} and the password "123". Verify that an error about the
   > password being too short is shown and that no account is created.

   The demo shop wrongly accepts the short password, so this test **fails** and a
   bug report is filed automatically — exactly what you want to see.

---

## Everyday commands

Run these from the project root in PowerShell.

```powershell
npm run setup       # first time only: install, create the database, get Chromium
npm run dev         # start everything (dashboard 5173, API 4000, demo shop 4100)

npm run dev:server  # start only the API
npm run dev:web     # start only the dashboard
npm test            # run the 152 automated tests
npm run typecheck   # check the TypeScript types
npm run build       # build the dashboard for production
npm run db:studio   # open a visual editor for the database
```

---

## Project layout

```
packages/
  shared/      the AI's action list + shared types   (M1)
  server/      the brain: AI, browser automation, API, database
    src/
      engine/  the browser automation (the run loop)  (M1, M3)
      ai/      everything that talks to the AI         (M2, M4, M6)
      routes/  the API endpoints
      services/the run queue, policy, and statistics
    prisma/    the database schema
  web/         the dashboard (React)                   (M6)
  demo-shop/   the ShopMax demo site to test against

docs/
  CODE-TOUR.md     a guided tour of every file, in teaching order
  ARCHITECTURE.md  how it works, with diagrams
```

Every folder under `packages/.../src` has its own `README.md`.

---

## Limits and scope

This first iteration **deliberately** stops at the core loop (M1–M6). It does
**not** include features added in later iterations:

- automatically exploring a site and building a map of its pages,
- automatically designing boundary/edge-case tests from a page's rules,
- discovering the tests you forgot to write (M5),
- compiling a run into a script and replaying it without the AI,
- running several tests in parallel, grouping them into suites, or exporting
  Playwright code.

Other scope notes:
- **Chromium only** (no other browsers).
- **Point it only at a test, staging, or local site** — never a real site with
  real users or data; tests fill in and submit forms.
- Pick sites that are automation-friendly: it has no way around a CAPTCHA.
- The free Gemini tier allows roughly 500 requests a day, so avoid re-running the
  same tests dozens of times in a row.

---

## Troubleshooting

| What you see | What it means / what to do |
|---|---|
| `npm` or `node` is not recognized | Node.js is not installed, or you need to open a **new** PowerShell window after installing it. |
| `npm run setup` fails downloading Chromium | A firewall or proxy. Try `npx playwright install chromium` on its own. |
| The dashboard loads but every run errors instantly | The target site is not reachable at the Base URL, or there is no AI key — check the `.env` file in the project root. |
| `no LLM provider configured` | The `GEMINI_API_KEY` line in your `.env` (project root) is empty. |
| `429` / rate limited | The free tier's daily quota. Wait a while and run fewer tests at once. |
| Port 5173 or 4000 already in use | Something else is using it. Close the other program, or change `PORT` in `.env` for the API. |

The PowerShell window running `npm run dev` prints what the engine is doing, step
by step — a good place to look when something goes wrong.
