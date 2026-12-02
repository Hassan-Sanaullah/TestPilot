# engine/ — the browser automation

This folder drives a real Chromium browser and runs one test from start to
finish. If you only read one file, read `runner.ts` — it is the main loop that
ties everything else here together.

The loop, in plain words: open the page → **look** at it → **ask** the AI what
to do → **check** the answer is allowed → **do** it → save a screenshot → repeat
until the AI says it is finished.

| File | What it does |
|---|---|
| `runner.ts` | **The main loop.** Observe → ask AI → validate → execute → repeat, until `finish`. Start here. |
| `perception.ts` | **Reads the page** (M1). Turns a live page into a numbered list like `[7] button "Sign in"`. |
| `validator.ts` | **The safety gate** (M2). Rejects an action that is unsupported, points at a missing element, leaves the website, or just repeats. |
| `executor.ts` | **Does one action** (M3). Translates a validated action into a real Playwright click/type/etc. |
| `evidence.ts` | Saves a screenshot per step and a Playwright trace per run. |
| `locator.ts` | Records how to find an element again, with spare ways in case the first changes. |
| `browserPool.ts` | Keeps one Chromium open for the whole server (faster than launching one per run). |
| `session.ts` | Decides which saved login a run should start from. |
| `settle.ts` | Waits for the page to stop changing instead of sleeping a fixed time. |
| `blockers.ts` | Notices a page that cannot be driven (e.g. a CAPTCHA) and says so plainly. |
| `inventory.ts` | Remembers the elements seen on each page (DOM knowledge, no source code). |
| `placeholders.ts` | Fills in `{{unique_email}}` and friends with fresh values each run. |
| `sampleFiles.ts` | Makes a small valid file in memory for an "upload a picture" step. |
| `tabs.ts` | Tracks open browser tabs and which one is active. |
| `urls.ts` | Small helpers for comparing URLs (same page? same site?). |
| `timing.ts` | A tiny stopwatch hook used when measuring performance. |
