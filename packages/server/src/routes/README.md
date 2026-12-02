# routes/ — the API (the server's doorways)

Every request from the dashboard comes in through one of these files. Each file
groups the endpoints for one topic. They are deliberately thin: they read the
request, call a function in `services/` or `ai/`, and send back the answer.

`app.ts` (one folder up) is what wires all of these onto the `/api` address.

| File | Endpoints for | Example |
|---|---|---|
| `projects.ts` | Projects, their settings, requirements, and element inventory | `POST /api/projects` |
| `testcases.ts` | Creating, editing, deleting and **running** test cases | `POST /api/testcases/:id/run` |
| `runs.ts` | Reading run history and streaming a run live as it happens | `GET /api/runs/:id` |
| `analysis.ts` | Coverage and bug reports | `GET /api/projects/:id/bugs` |
| `system.ts` | Health check and which AI providers are configured | `GET /api/system/llm` |
