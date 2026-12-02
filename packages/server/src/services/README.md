# services/ — orchestration and the rules around a run

A route (in `routes/`) is just a doorway. The real decisions live here: *when*
to start a run, what to do *after* it finishes, and the numbers the dashboard
shows.

| File | What it does |
|---|---|
| `runService.ts` | **The run queue.** Starts runs one at a time, lets you cancel one, and runs the after-the-run policy: re-run a failure once, then file a bug if the *app* (not the tool) misbehaved. |
| `stats.ts` | Adds up the numbers for the Overview page (pass rate, run counts, cost, 14-day trend). |
| `housekeeping.ts` | Disk hygiene — deletes old screenshots and traces so the evidence folder does not grow forever. |
