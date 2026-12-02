# How TestPilot works (with diagrams)

This document explains the system with simple diagrams and points at the file
for each part. It is meant to be read alongside
[`CODE-TOUR.md`](CODE-TOUR.md), which lists every file.

> **The one-line idea:** you write a test in plain English; an AI reads the web
> page and picks one action at a time; a checker makes sure each action is
> allowed; a real Chromium browser performs it; and at the end the AI decides
> whether the website behaved correctly — and a bug report is filed if it did
> not.

The system is split into the six modules (M1–M6) from the project proposal.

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

- **Dashboard** (`packages/web`) — what you look at. It only calls the API and
  shows results; it does no testing itself.
- **Server** (`packages/server`) — the brain. It talks to the AI, drives the
  browser, and stores everything.
- **Database** — one SQLite file. The tables are defined in
  `packages/server/prisma/schema.prisma`.
- **Demo shop** (`packages/demo-shop`) — a small fake shop, "ShopMax", used as a
  safe target with bugs seeded on purpose.

---

## 2. The core loop (this is the heart of the project)

When a test runs, the server repeats the same five steps until the AI says it is
finished. This is modules **M1, M2 and M3** working together.

```mermaid
flowchart TD
    Start([A run begins]) --> Observe

    subgraph Loop["Repeat until the AI says finish()"]
        direction TB
        Observe["1 · OBSERVE the page<br/><i>engine/perception.ts</i><br/>turn the page into a numbered list,<br/>e.g. [7] button 'Sign in'"]
        Generate["2 · ASK the AI for one action<br/><i>ai/generator.ts</i>"]
        Validate{"3 · CHECK the action<br/><i>engine/validator.ts</i><br/>allowed? element exists?<br/>same website? not a repeat?"}
        Execute["4 · DO the action<br/><i>engine/executor.ts</i><br/>real click / type / navigate"]
        Evidence["5 · SAVE a screenshot<br/><i>engine/evidence.ts</i>"]

        Observe --> Generate --> Validate
        Validate -- "rejected (try again, up to 3x)" --> Generate
        Validate -- "ok" --> Execute --> Evidence --> Observe
    end

    Observe -. "AI chose finish()" .-> Judge
    Judge["JUDGE the result<br/>pass or fail, against<br/>the website's own rules"]
    Judge --> Report{"Did the APP misbehave?"}
    Report -- "yes" --> Bug["File a bug report<br/><i>ai/bugs.ts</i>"]
    Report -- "no (or tool error)" --> Done([Run finished])
    Bug --> Done
```

**The whole loop lives in [`engine/runner.ts`](../packages/server/src/engine/runner.ts).**
That is the single most important file; open it first when explaining a run.

Why the checker (step 3) matters: an AI is not always right. By forcing it to
choose from a **fixed list of actions** (`shared/actions.ts`) and checking every
one before it runs, the browser can never do anything unexpected — the AI only
*suggests*, the checker *decides*.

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
        E->>E: validate the action
        E->>B: perform it
        B-->>E: new page state
    end
    E-->>Q: result (passed / failed)
    Note over Q: if the APP failed,<br/>file a bug report
    Q-->>U: run appears in the dashboard (live)
```

Files in order: `routes/testcases.ts` → `services/runService.ts` →
`engine/runner.ts` → (`engine/perception.ts`, `ai/generator.ts`,
`engine/validator.ts`, `engine/executor.ts`) → back in `runService.ts` the
after-run policy may call `ai/bugs.ts`.

---

## 4. The six modules and their files

```mermaid
flowchart LR
    M1["M1 · Read the page<br/>+ action vocabulary"]
    M2["M2 · Ask the AI<br/>+ check the answer"]
    M3["M3 · Do it in<br/>a real browser"]
    M4["M4 · Coverage"]
    M6["M6 · Report<br/>+ dashboard"]

    M1 --> M2 --> M3 --> M4 --> M6

    M1 -.-> f1["shared/actions.ts<br/>engine/perception.ts"]
    M2 -.-> f2["ai/generator.ts<br/>engine/validator.ts"]
    M3 -.-> f3["engine/runner.ts<br/>engine/executor.ts"]
    M4 -.-> f4["ai/traceability.ts<br/>ai/coverage.ts"]
    M6 -.-> f6["ai/bugs.ts<br/>packages/web (dashboard)"]
```

> **M5** (automatically discovering *missing* tests) is not part of this
> first-iteration build — see the README's "Limits and scope".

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

Each of these folders has its own `README.md` listing every file inside it.

---

## 6. The data model (the database tables)

Simplified — the real definition is in
[`prisma/schema.prisma`](../packages/server/prisma/schema.prisma).

```mermaid
erDiagram
    PROJECT ||--o{ REQUIREMENT : "has"
    PROJECT ||--o{ TESTCASE : "has"
    PROJECT ||--o{ BUGREPORT : "has"
    TESTCASE ||--o{ RUN : "is run as"
    TESTCASE }o--o{ REQUIREMENT : "is linked to"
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
- A **Requirement** is one sentence describing a behaviour users rely on.
- A **TestCase** is a title + a plain-English instruction.
- A **Run** is one execution of a test case; it is made of **Steps**.
- A **BugReport** is filed automatically when a run fails because the app
  misbehaved.

---

## 7. Where to look, by question

| Question | File to open |
|---|---|
| "How does a whole run work?" | `engine/runner.ts` |
| "How does the AI see the page?" | `engine/perception.ts` |
| "What is the AI allowed to do?" | `shared/actions.ts` |
| "How is a bad action blocked?" | `engine/validator.ts` |
| "How is an action performed?" | `engine/executor.ts` |
| "How is a bug report written?" | `ai/bugs.ts` |
| "What are the database tables?" | `prisma/schema.prisma` |
| "How does the dashboard work?" | `packages/web/src/App.tsx` then the tabs |
