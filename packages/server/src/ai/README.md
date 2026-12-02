# ai/ — everything that talks to the AI

This folder is where the project speaks to a language model. The engine (next
door) handles the browser; this folder handles the "thinking" parts: asking the
AI for the next action, writing bug reports, and working out coverage.

The AI is used in a deliberately small way — it proposes **one action at a
time**, and a plain-code checker (in `engine/validator.ts`) decides whether that
action is allowed. The AI is never trusted to do anything on its own.

| File | What it does |
|---|---|
| `generator.ts` | **Asks the AI for one action** (M2). Builds the prompt from the page the AI is looking at and the history so far. |
| `prompts.ts` | All the prompt text in one place, so it is easy to find and read. |
| `provider.ts` | Talks to a specific AI vendor (Gemini, Groq, or OpenAI). They all speak the same HTTP format, so one file covers all three. |
| `router.ts` | Picks which provider/model to use and falls back to another if one is down or rate-limited. |
| `bugs.ts` | **Writes a bug report** when a test fails because the app misbehaved (M6). |
| `coverage.ts` | The AI-assisted view of how much is tested (M4). |
| `traceability.ts` | The *computed* coverage: links each test to the requirements it checks and adds up real results — no AI opinion, so the number is stable. |
| `requirements.ts` | A small helper for numbering requirements (R1, R2, …). |
