# How TestPilot works (with diagrams)

This document explains the system with simple diagrams and points at the file
for each part. Read it alongside [`CODE-TOUR.md`](CODE-TOUR.md), which lists every
file, and [`USAGE.md`](USAGE.md), which shows how to use it.

> **The one-line idea:** you write a test in plain English; an AI reads the web
> page and picks one action at a time; a checker makes sure each action is
> allowed; a real Chromium browser performs it; and at the end the AI decides
> whether the website behaved correctly — and a bug report is filed if it did
> not.

> **Tip:** the file links below are clickable. In VS Code's Markdown preview
> (open it with **Ctrl+Shift+V**), **Ctrl+Click** a link to jump to that file —
> and to the exact line when the link ends in `#L<number>`.

---

## 1. The big picture

Three programs run at once and talk over HTTP.

```mermaid
flowchart LR
    User([You, in a web browser])
    Web["Dashboard (React)<br/>packages/web<br/>port 5173"]
    Server["Server (Node + Express)<br/>packages/server<br/>port 4000"]
    DB[("Database<br/>SQLite via Prisma")]
    LLM["AI provider<br/>(Gemini / Groq / OpenAI)"]
    Chromium["Chromium browser<br/>(Playwright)"]
    Target["The website under test<br/>e.g. the demo shop, port 4100"]

    User --> Web
    Web -->|"REST + live updates (SSE)"| Server
    Server --> DB
    Server -->|"asks for one action"| LLM
    Server -->|"drives"| Chromium
    Chromium -->|"clicks and types on"| Target
```

- **Dashboard** ([`packages/web`](../packages/web)) — what you look at. It only
  calls the API and shows results; it does no testing itself.
- **Server** ([`packages/server`](../packages/server)) — the brain. It talks to
  the AI, drives the browser, and stores everything.
- **Database** — one SQLite file. The tables are defined in
  [`packages/server/prisma/schema.prisma`](../packages/server/prisma/schema.prisma).
- **Demo shop** ([`packages/demo-shop`](../packages/demo-shop)) — a small fake
  shop, "ShopMax", used as a safe target with bugs seeded on purpose.

---

## 2. The core loop (this is the heart of the project)

When a test runs, the server repeats the same five steps until the AI says it is
finished.

```mermaid
flowchart TD
    Start([A run begins]) --> Observe

    subgraph Loop["Repeat until the AI says finish()"]
        direction TB
        Observe["1 · OBSERVE the page<br/>engine/perception.ts<br/>turn the page into a numbered list,<br/>e.g. [7] button 'Sign in'"]
        Generate["2 · ASK the AI for one action<br/>ai/generator.ts"]
        Validate{"3 · CHECK the action<br/>engine/validator.ts<br/>allowed? element exists?<br/>same website? not a repeat?"}
        Execute["4 · DO the action<br/>engine/executor.ts<br/>real click / type / navigate"]
        Evidence["5 · SAVE a screenshot<br/>engine/evidence.ts"]

        Observe --> Generate --> Validate
        Validate -- "not allowed (try again, up to 3x)" --> Generate
        Validate -- "ok" --> Execute --> Evidence --> Observe
    end

    Observe -. "AI chose finish()" .-> Judge
    Judge["JUDGE the result<br/>pass or fail, against<br/>the website's own rules"]
    Judge --> Report{"Did the APP misbehave?"}
    Report -- "yes" --> Bug["File a bug report<br/>ai/bugs.ts"]
    Report -- "no (or tool error)" --> Done([Run finished])
    Bug --> Done
```

**The whole loop lives in the `executeRun` function:
[`engine/runner.ts` (line 77)](../packages/server/src/engine/runner.ts#L77).**
That is the single most important file; open it first when explaining a run. The
step-by-step loop itself starts at
[runner.ts line 220](../packages/server/src/engine/runner.ts#L220).

The five steps map to:

| Step | File (click to open) |
|---|---|
| 1 · Observe the page | [`engine/perception.ts` → `observe()` (L220)](../packages/server/src/engine/perception.ts#L220) |
| 2 · Ask the AI | [`ai/generator.ts` → `StepGenerator.next()` (L101)](../packages/server/src/ai/generator.ts#L101) |
| 3 · Check the action | [`engine/validator.ts` → `validateBatch()` (L79)](../packages/server/src/engine/validator.ts#L79) |
| 4 · Do the action | [`engine/executor.ts` → `Executor.execute()` (L97)](../packages/server/src/engine/executor.ts#L97) |
| 5 · Save a screenshot | [`engine/evidence.ts`](../packages/server/src/engine/evidence.ts) |

Why the checker (step 3) matters: an AI is not always right. By forcing it to
choose from a **fixed list of actions**
([`shared/actions.ts` → `SUPPORTED_ACTIONS` (L16)](../packages/shared/src/actions.ts#L16))
and checking every one before it runs, the browser can never do anything
unexpected — the AI only *suggests*, the checker *decides*.

---

## 3. What happens when you press "Run" (request flow)

This follows one click from the dashboard all the way to a bug report.

```mermaid
sequenceDiagram
    participant U as You (dashboard)
    participant R as routes/testcases.ts
    participant Q as services/runService.ts
    participant E as engine/runner.ts
    participant AI as ai/generator.ts
    participant B as Chromium

    U->>R: POST /api/testcases/:id/run
    R->>Q: startRun(testId)
    Note over Q: added to a queue,<br/>runs one at a time
    Q->>E: executeRun()
    loop until finish()
        E->>E: observe the page
        E->>AI: ask for one action
        AI-->>E: an action (e.g. click [5])
        E->>E: check the action
        E->>B: perform it
        B-->>E: new page state
    end
    E-->>Q: result (passed / failed)
    Note over Q: if the APP failed,<br/>file a bug report
    Q-->>U: run appears in the dashboard (live)
```

Files in order (click to open at the relevant line):

1. [`routes/testcases.ts` → the `/testcases/:id/run` endpoint (L97)](../packages/server/src/routes/testcases.ts#L97)
2. [`services/runService.ts` → `startRun()` (L29)](../packages/server/src/services/runService.ts#L29)
3. [`engine/runner.ts` → `executeRun()` (L77)](../packages/server/src/engine/runner.ts#L77), which uses
   [`engine/perception.ts`](../packages/server/src/engine/perception.ts),
   [`ai/generator.ts`](../packages/server/src/ai/generator.ts),
   [`engine/validator.ts`](../packages/server/src/engine/validator.ts) and
   [`engine/executor.ts`](../packages/server/src/engine/executor.ts)
4. back in [`services/runService.ts`](../packages/server/src/services/runService.ts),
   the after-run policy may call
   [`ai/bugs.ts` → `fileBugReport()` (L50)](../packages/server/src/ai/bugs.ts#L50).

---

## 4. The main building blocks and their files

```mermaid
flowchart LR
    B1["Read the page<br/>+ action list"]
    B2["Ask the AI<br/>+ check the answer"]
    B3["Do it in<br/>a real browser"]
    B4["Report<br/>+ dashboard"]

    B1 --> B2 --> B3 --> B4
```

The files behind each block (click to open):

- **Read the page** — [`shared/actions.ts`](../packages/shared/src/actions.ts) ·
  [`engine/perception.ts`](../packages/server/src/engine/perception.ts)
- **Ask + check** — [`ai/generator.ts`](../packages/server/src/ai/generator.ts) ·
  [`engine/validator.ts`](../packages/server/src/engine/validator.ts)
- **Do it** — [`engine/runner.ts`](../packages/server/src/engine/runner.ts) ·
  [`engine/executor.ts`](../packages/server/src/engine/executor.ts)
- **Report** — [`ai/bugs.ts`](../packages/server/src/ai/bugs.ts) ·
  [the dashboard](../packages/web)

---

## 5. How the parts of the server are organised

```mermaid
flowchart TD
    subgraph server["packages/server/src"]
        routes["routes/<br/>the API doorways"]
        services["services/<br/>run queue + policy + stats"]
        engine["engine/<br/>the browser automation"]
        ai["ai/<br/>everything that talks to the AI"]
        db["db.ts<br/>database connection"]
    end

    routes --> services
    routes --> ai
    services --> engine
    engine --> ai
    services --> db
    engine --> db
    ai --> db
```

Each of these folders has its own README listing every file inside it:
[engine](../packages/server/src/engine/README.md) ·
[ai](../packages/server/src/ai/README.md) ·
[routes](../packages/server/src/routes/README.md) ·
[services](../packages/server/src/services/README.md).

---

## 6. The data model (the database tables)

Simplified — the real definition is in
[`prisma/schema.prisma`](../packages/server/prisma/schema.prisma).

```mermaid
erDiagram
    PROJECT ||--o{ TESTCASE : "has"
    PROJECT ||--o{ BUGREPORT : "has"
    TESTCASE ||--o{ RUN : "is run as"
    RUN ||--o{ STEP : "is made of"
    RUN ||--o{ BUGREPORT : "can raise"

    PROJECT {
        string name
        string baseUrl
        string testUser
    }
    TESTCASE {
        string title
        string instruction
    }
    RUN {
        string status
        string verdict
        string failureKind
    }
    STEP {
        int index
        string action
        string status
    }
    BUGREPORT {
        string title
        string severity
        string status
    }
```

- A **Project** is one website under test.
- A **TestCase** is a title + a plain-English instruction.
- A **Run** is one execution of a test case; it is made of **Steps**.
- A **BugReport** is filed automatically when a run fails because the app
  misbehaved.

---

## 7. Where to look, by question

| Question | File to open (click) |
|---|---|
| "How does a whole run work?" | [`engine/runner.ts` (L77)](../packages/server/src/engine/runner.ts#L77) |
| "How does the AI see the page?" | [`engine/perception.ts` (L220)](../packages/server/src/engine/perception.ts#L220) |
| "What is the AI allowed to do?" | [`shared/actions.ts` (L16)](../packages/shared/src/actions.ts#L16) |
| "How is a bad action blocked?" | [`engine/validator.ts` (L79)](../packages/server/src/engine/validator.ts#L79) |
| "How is an action performed?" | [`engine/executor.ts` (L97)](../packages/server/src/engine/executor.ts#L97) |
| "How is a bug report written?" | [`ai/bugs.ts` (L50)](../packages/server/src/ai/bugs.ts#L50) |
| "What are the database tables?" | [`prisma/schema.prisma`](../packages/server/prisma/schema.prisma) |
| "How does the dashboard work?" | [`web/src/App.tsx`](../packages/web/src/App.tsx) then the tabs |
