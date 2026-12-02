# web/ — the dashboard

This is the website you look at in your browser (it runs on port 5173). It is a
React app. It never does any testing itself — it just calls the server's API and
shows the results.

| File / folder | What it is |
|---|---|
| `main.tsx` | The entry point: where React starts and mounts the app. |
| `App.tsx` | The shell around every page — the sidebar, the routing, the dark-mode toggle. |
| `api.ts` | One small helper for calling the server (`api.get`, `api.post`…), plus the TypeScript shapes of what the server sends back. |
| `nav.tsx` | The list of tabs shown on a project page. |
| `index.css` | The styling (Tailwind plus a few custom bits). |
| `pages/` | One file per screen. |
| `pages/tabs/` | The tabs inside a single project (Overview, Test cases, Runs, …). |
| `components/` | Reusable pieces: buttons and cards (`ui.tsx`), the hand-drawn charts (`charts.tsx`), the icons (`icons.tsx`). |

## pages/

| File | Screen |
|---|---|
| `ProjectsPage.tsx` | The list of all projects (the first thing you see). |
| `ProjectPage.tsx` | One project, with its row of tabs. |
| `RunPage.tsx` | One run, step by step, with the screenshot and the AI's reasoning at each step. |
| `BugPage.tsx` | One bug report. |
| `SettingsPage.tsx` | The "AI settings" page: which providers are configured, and how a run works. |

## pages/tabs/

| File | Tab |
|---|---|
| `OverviewTab.tsx` | Pass rate, cost, the runs chart, recent runs. |
| `TestCasesTab.tsx` | The test cases; write, edit, run them. |
| `RunsTab.tsx` | The full run history. |
| `CoverageTab.tsx` | Requirement coverage. |
| `BugsTab.tsx` | The bug reports. |
| `RequirementsTab.tsx` | The requirements checklist. |
| `SettingsTab.tsx` | This project's settings (test account, viewport, etc.). |
