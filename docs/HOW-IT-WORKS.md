# How TestPilot works

A complete explanation of the system: what each part does, why it is built that way, and what
happens in order when you press a button. Written for someone who has not seen the code — a
supervisor, an examiner, or yourself in six months.

The [README](../README.md) tells you how to run it. This document tells you how it works.

---

## Contents

1. [The problem, stated precisely](#1-the-problem-stated-precisely)
2. [The shape of the system](#2-the-shape-of-the-system)
3. [The core loop: observe, generate, validate, execute](#3-the-core-loop-observe-generate-validate-execute)
4. [Perception: turning a web page into something a model can reason about](#4-perception-turning-a-web-page-into-something-a-model-can-reason-about)
5. [The action schema and the validator](#5-the-action-schema-and-the-validator)
6. [The executor](#6-the-executor)
7. [Deciding whether the application was correct](#7-deciding-whether-the-application-was-correct)
8. [Compilation: from an AI run to a deterministic script](#8-compilation-from-an-ai-run-to-a-deterministic-script)
9. [Replay, healing, and verification](#9-replay-healing-and-verification)
10. [The explorer: building a map of the application](#10-the-explorer-building-a-map-of-the-application)
11. [Test design: computing tests instead of improvising them](#11-test-design-computing-tests-instead-of-improvising-them)
12. [Coverage, computed two ways](#12-coverage-computed-two-ways)
13. [Finding the missing tests](#13-finding-the-missing-tests)
14. [Bug reports](#14-bug-reports)
15. [Scheduling, suites and flakiness](#15-scheduling-suites-and-flakiness)
16. [The data model](#16-the-data-model)
17. [The dashboard](#17-the-dashboard)
18. [Safety and cost control](#18-safety-and-cost-control)
19. [How it is tested](#19-how-it-is-tested)
20. [Measured performance](#20-measured-performance)
21. [Design decisions, and what they cost](#21-design-decisions-and-what-they-cost)
22. [Known limits](#22-known-limits)

---

## 1. The problem, stated precisely

Automated UI testing has a well-known cost structure: writing the tests is slow and skilled work,
and maintaining them is worse, because every change to the interface breaks selectors that have
nothing to do with the behaviour being tested. The obvious move is to point a language model at the
browser and let it work things out.

That move has three failure modes, and the whole design of this system is a response to them.

**An AI agent is not reliable enough to be a test runner.** Published evaluation of browser agents
puts task success on real websites at roughly 60–70%
([An Illusion of Progress](https://www.alphaxiv.org/overview/2504.01382) reports ~61% on
Online-Mind2Web). A regression suite driven by such an agent inherits that failure rate on every
run, and a suite whose failures are mostly agent error carries no signal: you cannot tell a
regression from a bad day.

**An AI does not know what your application is supposed to do.** Without something to judge
against, "the page did not crash" becomes the de facto pass condition — which misses exactly the
defects that matter, the ones where the application behaves smoothly and wrongly.

**An AI asked to invent tests produces plausible tests, not systematic ones.** Whether the
seven-character password gets tested depends on what the model happened to generate that day. Work
on using language models for boundary values reports precisely this: common boundaries are
handled, less common ones are missed
([Guo et al., 2025](https://arxiv.org/abs/2501.14465v1)).

TestPilot's three answers, in the same order:

1. **The AI authors a test once; a compiled script runs it thereafter.** The model is used for the
   hard, one-off problem of finding its way through an unfamiliar interface. The repeatable part is
   handled by recorded locators with no model in the loop.
2. **The application is judged against its own stated rules.** A form that says *"At least 8
   characters"* and accepts `123` has contradicted itself, and that is checkable without anybody
   writing a specification.
3. **Most tests are computed, not generated.** Classic black-box technique applied by ordinary code
   to the constraints the application declares in its own HTML.

---

## 2. The shape of the system

One npm workspaces monorepo, four packages, all TypeScript.

```
packages/shared        804 lines    the action schema and the types both sides share
packages/server       9,832 lines   the engine, the AI layer, the services, the API
  src/engine/         4,897         browser-facing: perception, validation, execution, replay
  src/ai/             3,063         model-facing: design, generation, coverage, gaps, reports
  src/services/       1,196         orchestration: queue, suites, verification, flakiness
  src/routes/           676         REST + Server-Sent Events
packages/web          4,638 lines   the React dashboard
packages/demo-shop                  ShopMax: the practice target, with five switchable defects
```

The division that matters is **`engine/` versus `ai/`**:

- Everything in `engine/` talks to a browser and never to a model.
- Everything in `ai/` talks to a model (or, in the case of `design.ts`, deliberately does not) and
  never to a browser.

That boundary is what makes the system testable. The engine can be driven by a scripted fake model;
the AI layer can be driven by fixture data with no browser at all. 252 tests exploit this.

### The request path

```
browser ──HTTP──▶ Express route ──▶ service ──▶ engine ──▶ Playwright ──▶ the website under test
                                      │                        │
                                      │                        └──▶ LLM router ──▶ Gemini / Groq / OpenAI
                                      │
                                      └──▶ Prisma ──▶ SQLite
                                      │
browser ◀──SSE──── event bus ◀────────┘
```

A run is started by an HTTP request, but it is not served by one: the request returns immediately
with a run id, the run executes in the background, and the browser follows it over Server-Sent
Events. A run takes seconds to minutes; holding an HTTP connection open for that would be the wrong
shape.

---

## 3. The core loop: observe, generate, validate, execute

This is `engine/runner.ts`, and it is the heart of the system.

```
  reset test data (optional)
  acquire the shared browser, open a fresh context
  open the page the test is about
  │
  ├─▶ OBSERVE    read the page into an indexed list of elements, plus what changed since last time
  ├─▶ GENERATE   ask the model for the next action (or a short plan of actions)
  ├─▶ VALIDATE   check every action against the live page and the run's state  ─┐
  ├─▶ EXECUTE    perform them, stopping the moment the page changes             │ up to 3 attempts
  ├─▶ EVIDENCE   screenshot, save the step, publish it to the browser          ─┘
  │
  └─▶ repeat until a verdict, or the step limit, or the call budget
  │
  compile the run into a script
  stop tracing, close the context (not the browser)
  write the verdict
```

Four things about this loop are deliberate and worth stating.

**Validation sits between generation and execution.** The model's output is never trusted. It is
parsed against a fixed schema and then checked against the page that exists right now. A rejected
action comes back to the model with the reason, up to three times; after that the step is flagged
and the run fails honestly rather than guessing.

**The model may plan several actions at once.** Up to five. A seven-field registration form used to
cost seven round trips, six of which were never in doubt. The plan is abandoned the instant the
page stops looking like the page the model saw — see [§6](#6-the-executor).

**The step counter counts actions, not model turns.** The step limit bounds how much the test does;
the call budget bounds how much it costs. Conflating them would make a batched plan look like one
step.

**The browser is shared; the context is not.** One Chromium process serves every run. Each run gets
its own `BrowserContext`, which is fully isolated for cookies, storage and cache — the only
isolation a test needs. Launching a browser costs about 1.5 seconds, and a ShopMax replay only takes
one, so paying that per run was most of the cost of a run.

---

## 4. Perception: turning a web page into something a model can reason about

`engine/perception.ts`. A page is a tree of thousands of nodes; a model needs a short list of things
it can act on.

### Collecting the elements

A single JavaScript function runs inside the page and returns one frame's worth of elements. It:

- walks the light DOM **and every open shadow root**, in document order
- repeats for every iframe
- keeps anything interactive: links, buttons, inputs, selects, textareas, `summary`, and anything
  carrying an interactive ARIA role or `contenteditable`
- computes an **accessible name** the way a browser would — `aria-label`, then `aria-labelledby`,
  then an associated `<label>`, then the element's own text, then `title`
- de-duplicates wrapper/child pairs that occupy the same box with the same label, which otherwise
  produce two entries for one visible button
- records `<select>` options, checkbox state, disabled state, and whether the element is in the
  viewport
- stamps each kept element with `data-tp-id="<n>"`, which is the index the model refers to

Each element is rendered as one line:

```
  [12] button "Add to cart"
  [13] textbox "Email address"  (value="ada@example.com")
  [14] combobox "Category"      (options: All | Computers | Audio)
  [15] link "Next page"         (↓ below view)
```

Off-screen elements are listed too, and marked, because Playwright scrolls to an element before
acting on it — so an off-screen element is perfectly actionable, and hiding it would make the model
scroll pointlessly. In-viewport elements are listed first so that a truncated list still contains
what a person would see, and the header says how many were omitted.

### Showing the model what it did

An element list says nothing about *outcomes*. Error messages, totals, confirmations and headings
are plain text, so the model had no way to see them without spending a whole step on `extract` —
and when it did not, it guessed the wording of the message it was supposed to verify. A wrong guess
became a failed assertion, which was then filed as a defect in the application.

So `collectText()` reads every readable string on the page: leaf text (elements with no element
children, which is where words actually live), anything with `role="alert"`, `role="status"`,
`aria-live` or `aria-invalid`, and — importantly — the `validationMessage` of any invalid field,
which is not in the DOM at all.

Two readings are diffed, and the difference is appended to the observation:

```
SINCE YOUR LAST ACTION
  appeared: "Password must be at least 8 characters." · "1 error"
  disappeared: "Create your account"
ALERTS ON THE PAGE: "Password must be at least 8 characters."
```

This changes what the model can honestly do. Instead of guessing a message, it quotes one that
demonstrably was not on the page before its action and is now. The prompt instructs it to do
exactly that.

### The page fingerprint

A third, very cheap function returns a signature of the page: the URL, how many interactive
elements there are, how many still carry a `data-tp-id`, and how many dialogs are open. It is used
to decide whether a planned sequence of actions is still about the page the model saw.

It deliberately does **not** read or write `data-tp-id` attributes — counting them is a useful
signal, since a re-render drops them all, but an observation between resolving an element and acting
on it would strip the attribute the action depends on.

---

## 5. The action schema and the validator

### The schema

`shared/actions.ts` defines, as a Zod discriminated union, the complete vocabulary the model may
use. Eighteen actions:

| Group | Actions |
|---|---|
| Navigate | `navigate`, `goBack`, `switchTab` |
| Interact | `click`, `type`, `select`, `hover`, `pressKey`, `scroll`, `upload` |
| Observe | `wait`, `find`, `extract` |
| Assert | `assertVisible`, `assertText`, `assertUrl`, `assertValue`, `assertValidation`, `assertCount`, `assertOrder` |
| End | `finish(pass \| fail \| blocked)` |

Anything outside this list cannot be represented, so it cannot reach the browser. The schema is
shared between server and dashboard, so the UI renders the same actions the engine executes with no
second definition to drift.

Four of these exist because without them whole classes of test could not be expressed:

- **`assertValidation`** reads whether the page considers a field invalid, and what it says. Most
  real forms refuse an empty required field or a malformed email in the browser, with a message
  that is not part of the page. Before this, a negative test had nothing to check.
- **`assertCount`** and **`assertOrder`** count matching elements and verify an ordering. Search,
  filtering, sorting and pagination are where a great many real defects live, and none of them can
  be expressed by "is this text present".
- **`finish(blocked)`** means *"I could not carry out this test"*. It produces a tool failure, never
  a bug report. Previously that situation had to be squeezed into `fail`, which filed defects that
  did not exist.

### The validator

`engine/validator.ts` runs after parsing and before execution. It checks:

- **the element exists in the current observation** — not in an older one, since indices are
  renumbered every step — and is not disabled
- **the action suits the element**: no typing into a button, no `select` on something that is not a
  `<select>`, no value that is not among that select's options, no `click` on a file input
- **navigation stays inside the application under test**, by registrable domain, plus any extra
  hostnames the project allows for SSO or a payment sandbox
- **the key name is real**, for `pressKey`
- **no loops**: the same state-changing action three times, or the same scroll four times, is
  rejected with a reason
- **`finish(pass)` has earned it**: at least one assertion must have passed, *and* at least one must
  have been substantive. A pass whose only evidence is "a nav link is visible" proves nothing, and a
  model will reach for exactly that to get past the gate. Text that was already on the page before
  the test changed anything does not count either.
- **`finish(fail)` is grounded**: `expected`, `actual` and `rule` are required, and any `evidence`
  quoted must actually appear in the page text. Claiming something is *missing* is checked the other
  way round — the expected text must genuinely be absent.

### Validating a plan

`validateBatch` parses a reply that may contain one action or several, then checks each in order:

- an action whose result the model must read — `navigate`, `goBack`, `switchTab`, `find`, `extract`,
  `wait` — **truncates** the plan rather than rejecting it. What follows would be acting on a page
  the model has not seen.
- an invalid action late in the plan truncates to the valid prefix; only a bad *first* action is
  worth a retry.
- a `finish` tacked onto the end is **dropped**, not rejected. Whether `finish(pass)` is allowed
  depends on whether the assertions in the same plan passed, which is unknowable at validation
  time. Models do this constantly; rejecting the reply would cost a call and teach nothing, so the
  prefix runs and the model finishes on the next turn, by which point its assertions have really
  passed.
- the schema tolerates `null` where a field is unused. Providers routinely send
  `{"action": null, "actions": [...]}`, and a schema error there is a wasted call.

Those last two are small accommodations of how models actually behave, and each one was added after
watching a real run waste calls on it.

---

## 6. The executor

`engine/executor.ts` maps a validated action onto Playwright calls. Elements are addressed by the
`data-tp-id` stamped during perception, searched across every frame; Playwright's CSS engine pierces
open shadow roots, so shadow elements resolve with the same selector.

Three parts of it are more interesting than they look.

### Never force a click

Playwright's `force: true` clicks coordinates. If a cookie banner covers the button, a forced click
lands on the banner — the action appears to succeed and does nothing. So when Playwright reports an
intercepted click, the executor extracts the offending element from the error and hands the model a
specific instruction:

> click on [12] was blocked: `<div id="cookie">` is covering it. Dismiss that overlay first (a
> cookie banner, modal or consent dialog — look for Accept, Close, ✕, or press Escape), then try
> again.

A real user has to dismiss the overlay, so the test does too.

### Settling: waiting for the page to stop changing

The original implementation slept 400 ms after every click and 200 ms after everything else. On a
static page that is 400 ms of nothing; on a slow single-page app it is not enough, and the next
observation reads a half-rendered screen.

A `MutationObserver` answers the real question. But there is a subtlety that cost a rewrite:
**an observer installed after the action cannot see a change that has not started yet.** It sees a
quiet page and returns immediately. So the executor *arms* the watcher before acting, and the wait
afterwards has three exits:

| Exit | Meaning |
|---|---|
| `quiet` | the page changed and has now been still for the quiet window (80–120 ms) |
| `no-change` | nothing changed within the grace window, so the action had no visible effect |
| `max` | the page never stops — an animation, a ticking clock — and the cap ends the wait |

The honest limit: a change beginning *after* the grace window is missed. Nothing can distinguish
"finished" from "not started yet" without waiting. The next step's assertion polls for five seconds,
which is what catches it. This is documented and has its own test.

### Action batching

`execute()` is called per action, but the runner wraps the batch:

```
seen = fingerprint of the page the model observed
for each action in the plan:
    if not the first action:
        now = fingerprint of the page as it is
        if now != seen:  stop, tell the model the page changed
    run the action
    if it failed:  stop
```

The comparison is always against `seen` — the page the model actually looked at. Typing into a field
does not change the fingerprint, so the next field is filled with no model call. A click that
submits, navigates or opens a dialog does change it, so everything planned after that click is
dropped and the model is shown the new page. An assertion inside a plan therefore only ever runs
against the page the model saw.

---

## 7. Deciding whether the application was correct

This is the part most easily got wrong, and the part that decides whether anyone trusts the output.

### Three kinds of oracle

An *oracle* is whatever decides that observed behaviour is wrong. The standard taxonomy
([Barr et al., *The Oracle Problem in Software Testing*, IEEE TSE 2015](https://discovery-pp.ucl.ac.uk/id/eprint/1471263))
distinguishes specified, derived and implicit oracles. TestPilot uses all three, strongest first,
and every verdict records which one it used:

| Oracle | Meaning | Example |
|---|---|---|
| `specified` | the test instruction stated the expectation | "verify the total is $90.00" |
| `stated-rule` | the application states it itself | the page says "At least 8 characters" |
| `implicit` | wrong on any site | a first-party HTTP 500, an uncaught page exception |
| `unstated` | the model inferred it; nobody wrote it down | reported, but severity capped at `low` |

Classifying a failed assertion takes some care, because **the expected text is by definition not on
the page when the assertion fails** — looking for it there would mark every genuine find as
inferred. So the question asked is where the *expectation* came from: are its significant tokens in
the test instruction (`specified`), or on the page (`stated-rule`), or — for a value *derived* from
a rule, like `$90.00` from "10% off $100" — does the model's own reasoning quote a phrase that
appears verbatim on the page (`stated-rule`)? Otherwise `unstated`.

### Application failure versus tool failure

Every failure is classified `app` or `tool`:

- **`app`** — a failed assertion, or a grounded `finish(fail)`. The application misbehaved. This
  earns a bug report.
- **`tool`** — anything else: an element that could not be found, a page that would not load, a
  session that expired, a CAPTCHA, the model failing to produce a valid action. This says nothing
  about the application and **never** becomes a bug report.

This distinction runs through the entire product — the run page, the suite tally, the JUnit output
(`<failure>` versus `<error>`), the CLI exit code (1 versus 2) and the coverage calculation. A tool
that blames your code for its own problems is worse than no tool, because people stop believing it.

### Implicit oracles

Both runners attach listeners to every page:

- a **first-party** HTTP response of 500 or more, on a document, XHR or fetch request, is recorded
- an uncaught page exception is recorded

Third-party failures are ignored: an analytics script throwing is not something the user can fix,
and reporting it is noise. A first-party 5xx during a test that *otherwise passed* files one bug
report, fingerprinted on the path so three tests hitting the same broken endpoint produce one
report. A script exception is listed as a warning only — often real, too often not actionable.

### Blocked pages

`engine/blockers.ts` recognises three situations where no amount of retrying helps:

| Kind | Detected by |
|---|---|
| `captcha` | an iframe from a known CAPTCHA provider, or `.g-recaptcha` / `[data-sitekey]` in the page |
| `bot-wall` | wall-like wording in the title or body **and** fewer than five interactive elements |
| `empty` | zero interactive elements, after one more settle and a two-second wait |

Both signals are required for a bot wall, because plenty of real pages are sparse and plenty contain
the word "denied". Each result carries a sentence telling the user what to do about it. The explorer
records such a page as `kind: 'blocked'` and carries on; a run reports a tool failure.

---

## 8. Compilation: from an AI run to a deterministic script

### Recording a locator

`engine/locator.ts` is the part that makes replay possible.

When the executor resolves an element, it reads a set of facts from it inside the page — test id,
role, accessible name, label, placeholder, text, tag, type, id, name attribute — and proposes
locators in Playwright's own order of preference:

```
data-testid  →  role + accessible name  →  label  →  placeholder  →  role  →  text  →  #id  →  [name]
```

Each candidate is then **verified against the live page**: it is accepted only if it resolves to the
very element that was acted on, checked via the `data-tp-id` stamp. A bad guess simply fails and the
next is tried. Rather than reimplement the accessible-name algorithm and get it subtly wrong, the
system proposes and verifies.

Verification does not stop at the first success. Up to three more verified candidates are kept as
**alternates**, which is what lets a renamed `data-testid` be repaired later with no model call.

### Compiling

`engine/script.ts` turns the steps of a run into a `TestScript`:

- every step must have succeeded, with one exception below
- `find` and `extract` are dropped — they were the model orienting itself, not part of the test
- a step that targeted an element without yielding a verified locator makes the run
  **non-compilable**. Better to keep driving with the AI than to ship a script that silently acts on
  the wrong thing.
- literal values are mapped back to their placeholders, so a compiled registration test gets a fresh
  email on every run instead of reusing one "unique" address forever
- a script with no assertion is rejected: it proves nothing
- `switchTab`'s index is **preserved**. Every other action's index is dropped, because it refers to
  an observation that no longer exists — but `switchTab`'s index names a *tab*, and stripping it
  made every recorded tab switch replay as "switch to tab 0". That was a real bug, found by writing
  the test for it.

### Known failures

A run that **fails an assertion** compiles too, with `expectation: 'known-failing'` and the index of
the failing step. Everything before it must still have worked.

This closes the system's worst gap. Previously only passing runs compiled, so the most valuable test
in a suite — the one that found something — stayed AI-driven forever: slow, costly, and able to
change its mind between runs. Nobody could replay "the coupon test" after a fix and watch it turn
green.

Now replaying a known failure answers one question in a few seconds with no model call:

| Replay outcome | Meaning | What happens |
|---|---|---|
| Fails at the same step | the defect is still there | de-duplicated into the existing bug |
| Everything passes | the defect is fixed | `expectation` flips to `pass`, the bug is offered for closing |
| Fails earlier, not on an assertion | the test can no longer reach what it checks | tool failure, "re-author it", no bug |

---

## 9. Replay, healing, and verification

`engine/replay.ts`. No model is consulted while the test executes, so the same test does the same
thing every time and a failure means the application changed rather than the agent having an off
day.

Per step:

1. **Resolve the element, with patience.** `resolveRefWaiting` retries every 150 ms for up to five
   seconds. The original resolved once, immediately — so anything rendered a moment later was
   declared missing, and a model was asked to find a replacement for an element that simply was not
   there yet.
2. **Fall back to the recorded alternates.** If the primary locator is gone for good, each verified
   spare is tried. A match counts as a repair and is reported, but costs nothing.
3. **Only then consult the model.** One call, shown the recorded element and the current page,
   answering with an index or `null`. It is instructed to answer `null` rather than guess, because a
   wrong choice makes the test silently assert something else.
4. **Tag the element last.** Anything that observes the page strips every `data-tp-id`, so the tag
   is applied immediately before the action and nothing may observe in between. This is a real trap
   and the reason the rule is written down.
5. **Execute, screenshot, save, publish.**

Replay also skips a first `navigate` to the page it is already on, handles tabs with the same
`TabSet` the runner uses, and logs dialogs.

A failing *assertion* is never healed away. That is the bug the test exists to find.

### Verification: not trusting a script until it has run

A script used to be compiled, stored and trusted. On the first real site it was tried against,
eight tests compiled and none of them replayed — and nobody found out until a person pressed run and
read the failures.

So the moment a script is compiled, a **verification replay** is queued: headless, outside any
suite, `kind: 'verify'`, and excluded from every statistic.

- it reproduces the authored outcome → `scriptVerifiedAt` is set, and the test shows "deterministic"
- it does not → **the script is discarded**, the reason is recorded on the authoring run, and the
  test stays AI-driven. Nothing is reported as a bug.
- it needed healing → also a failure to verify. A locator that drifts within seconds of being
  recorded is not stable enough to build a suite on.

Cost: one replay, no model calls.

---

## 10. The explorer: building a map of the application

`engine/explorer.ts`. This is what makes "press one button and get tests" possible, and what
everything else is built on.

A flat list of element labels is not enough to write a judgeable test. What matters is which forms
exist and what fields they have, the rules the page states in its own words, and which pages need a
login.

### What it extracts

For every page, a function running inside the page returns:

- **forms**, field by field: label, type, required — and the **machine-readable constraints**:
  `minLength`, `maxLength`, `min`, `max`, `step`, `pattern`, `inputMode`, `autocomplete`, `name`,
  and a select's options. Kept as data, not flattened into prose, because that is what lets boundary
  values be *computed*.
- **the rule attached to each field**, in preference order: `aria-describedby` (the standard way to
  attach help text), then the constraints declared in HTML, then the help text immediately
  **after** the field. That last one was missing and mattered: on a flat form the note is a sibling
  of the input, not a child of a wrapper, so an ancestor search lands on something enclosing the
  whole form and returns two unrelated labels. ShopMax's "At least 8 characters." sits exactly
  there, and without this the design engine could never compute its seven-character test.
- **rules the page states**, from declared constraints and from visible sentences that read like a
  rule
- **sample items** — titles from any repeated structure, keyed on *repetition* rather than on class
  names or the word "product", so it generalises. This is what lets a generated search test look for
  something that actually exists.
- links, headings, primary actions, and anchors that route in JavaScript

### How it walks

- **Three tabs at once**, in the same browser context so cookies — and therefore the signed-in
  session — are shared. A worker does not stop merely because the queue is momentarily empty; an
  `inFlight` counter distinguishes "finished" from "another worker is loading a page that will add
  links".
- **Breadth over depth**, with a per-URL-shape cap: `/products/3` and `/products/9` have the same
  shape, and three product pages tell you as much as fifty while leaving budget to find the
  checkout.
- **JavaScript probing** on one worker only: single-page apps have anchors with no real `href`, so
  a few are clicked to see where they lead. Probing navigates the page away and back, so two workers
  doing it would undo each other.
- **Two passes.** The first as a signed-out visitor. Then it signs in and walks again, because links
  to orders, account and admin pages often do not exist in the markup at all until you are logged
  in. Pages found only in the second pass are then confirmed as gated by a cookie-less request.
- **Sessions are kept.** A successful sign-in is saved as a `storageState`, so later tests that need
  to be signed in start signed in rather than spending their first five steps and five model calls
  logging in.

Exploring costs **one** model call — classification is deterministic.

---

## 11. Test design: computing tests instead of improvising them

`ai/design.ts`. The file is in `ai/` by proximity but uses no model at all: pure functions over the
app map, no database, no browser, no network.

### Why compute rather than ask

Asking a model for tests gives you plausible tests. Computing them from the application's own
declared constraints gives you the same tests every time, each able to quote the rule it checks, and
needs no API key. The model is kept for what genuinely cannot be computed: what a successful
checkout means, how to word a title.

### How a design is built

**Resolve each field's constraints.** HTML first. Where the application declares nothing — common,
because many apps state the rule in words and enforce it in JavaScript — the number is recovered
from the sentence with English patterns (`at least 8 characters`, `minimum of 6`, `8+ characters`,
`between 3 and 20 characters`). Anything found that way is marked `confidence: 'parsed-text'` and
never used as the sole basis of a bug report without the visible sentence being quoted.

**Build one valid baseline value per field**, by type and by what the label suggests: a unique email,
a composed password, the midpoint of a numeric range, the first real option of a select (skipping
"-- Choose --"), `{{future_date}}` or `{{adult_birth_date}}` for a date depending on the label, and
so on. A field with a `pattern` gets **no** designs and a note explaining why, because no value can
be generated from an arbitrary regular expression — the user can supply one as test data.

**Vary exactly one field from the baseline.** The single-fault assumption, which is what makes a
failure attributable to the thing being tested.

| Technique | Condition | Value | Expected |
|---|---|---|---|
| required | the field is required | empty | rejected |
| boundary | `minLength = n` | length `n − 1`, then `n` | rejected, then accepted |
| boundary | a length limit not declared in HTML | length `m + 1` | rejected |
| boundary | numeric `min` / `max` | `min − step`, `min`, `max + step` | rejected, accepted, rejected |
| format | `type="email"` / `url` / `number` | a malformed value | rejected |
| equivalence | a confirmation field | a different value | rejected |
| uniqueness | the page mentions a value can be taken | the existing test account | rejected |
| selection | a select with 2–6 options | each option | accepted |
| happy path | — | the baseline | accepted |

A `maxlength` **declared in HTML** is deliberately not tested: the browser will not let a longer
value be typed, so the test could never exercise it.

**One detail carries real weight.** The seven-character password built to test an eight-character
minimum still contains an upper-case letter, a lower-case letter, a digit and a symbol — only the
*length* differs from a valid password. ShopMax's seeded bug 5 accepts a short password as long as
it contains a digit; a model that picks `"123"` for the too-short case has it rejected for a
different reason and never finds the bug. Keeping the character classes constant is what makes a
boundary test a test of the boundary.

### Identity, and not duplicating

```
designKey = sha1(urlShape | form | field | technique | variant).slice(0, 16)
```

The URL *shape*, not the URL, so `/products/3` and `/products/9` are one design rather than two.
Two designs are duplicates exactly when their keys match — no word-overlap heuristic, which used to
treat "register with a valid email" and "register with an **invalid** email" as the same test and
silently drop the negative case. The database enforces it with
`@@unique([projectId, designKey])`.

De-duplication is project-wide. It was per-form until running the evaluation produced two pages of
one shape with the same form, and the database rejected the second.

### Rendering an instruction

A template, not a model call, so a designed suite exists with no API key:

> Open http://localhost:4100/register. In the "Register" form enter: Full name = "Ada Lovelace";
> Email address = "{{unique_email}}"; Password = "Tp1!abc"; Confirm password = "Tp1!abc". Submit the
> form with "Register". Verify that the submission is REJECTED: the field "Password" is reported as
> invalid, or an error message about it is shown, and the form is still displayed. The page states:
> "At least 8 characters."

### Listing pages

Search, filtering, sorting and pagination are not forms with data in them, but are where a great
many defects live. For a listing page with sample items, five flows are designed: search finds a
known item, search ignores letter case, search for nonsense returns nothing, a filter survives
changing page, and a sort really orders the list.

### Caps

Twelve designs per form, sixty per project, ordered by priority and then by how important the area
is (`auth` and `checkout` first). Forms whose submit label looks destructive — delete, deactivate,
close account — are skipped entirely with a note.

---

## 12. Coverage, computed two ways

### Requirement coverage

`ai/traceability.ts`. Coverage used to be one model call over all the evidence, every time: the same
suite could score differently on two consecutive profiles, and nothing stored *which* requirement a
test was evidence for. The number could not be explained, defended, or compared with last week's.

Now the link is stored once, when the test is saved, and status is arithmetic over run results:

| Status | Rule |
|---|---|
| `violated` | a linked test's latest deciding run failed with cause `app` |
| `covered` | a linked test passed **and** that run contained a substantive assertion |
| `partial` | linked tests exist but none has produced a verdict, or the passes verified nothing |
| `uncovered` | no confirmed link |

`violated` is new and is shown first. A requirement whose test fails because of a real defect is the
most important row on the page, and it used to be indistinguishable from "partly tested".

Quarantined tests are excluded. Unconfirmed links are excluded — they are suggestions.

The model's remaining job is to *propose* links for tests that have none: one batched call, results
stored unconfirmed, accepted or rejected by a person. A link is auto-confirmed when a deterministic
check agrees — a designed test quoting the exact rule a requirement was derived from.

### Structural coverage

`ai/structural.ts`. Requirement coverage can only answer "of the things you wrote down, how many are
tested?" — and most people have written nothing down. But the application is itself a kind of
specification.

| Measure | Numerator | Denominator |
|---|---|---|
| Pages | URL shapes a test's steps visited | pages in the map |
| Forms | forms where a step entered something **and** a later step submitted | forms with a data field |
| Fields | fields typed into or selected | fields in those forms |
| Rules | stated rules a test quotes as its oracle | rules in the map |

Deliberately conservative: a step that cannot be matched to a field counts for nothing, and a form
filled in but never submitted does not count. A coverage figure that flatters the suite is worse
than none. Each measure also lists what is missing, so the number is actionable rather than just
discouraging.

---

## 13. Finding the missing tests

`ai/gaps.ts`, three sources, cheapest and most certain first:

1. **Designs with no test yet.** Free, deterministic, and each already knows the rule it would
   check.
2. **Structural gaps** — forms never submitted, pages never visited, from §12.
3. **Requirement gaps** — uncovered, partly tested, or `violated` with only one test behind it. One
   batched model call, because a requirement is prose.

Filtering changed in a way that matters. Designed candidates are duplicates **iff** the key exists —
exact, no fuzzy matching. Model candidates must agree on page shape, form, kind *and* requirement
before word overlap is even consulted, which is what stopped valid-email and invalid-email
candidates from colliding. Feasibility is answered by checking the named page and form against the
map, rather than by counting shared tokens.

---

## 14. Bug reports

`ai/bugs.ts`. Filed when a run fails with cause `app`, and only after the automatic re-run has
failed too, so a flaky failure is never reported as a defect.

Steps to reproduce are built **deterministically** from the executed steps — a model writing those
could get them wrong, and they are the part a developer follows literally. The model writes only
the title, severity, expected and actual, and is told which oracle the verdict rested on so it can
quote the page's own words.

**De-duplication.** A fingerprint of the test, the failing action and the normalised failure message
— digits that look like ids or timestamps replaced, whitespace collapsed. If an open report has the
same fingerprint, its `occurrences` is incremented and `lastSeenAt` updated, with **no model call**.
Without this, a nightly suite files the same bug every night and the list is useless within a week.

**An inferred expectation is reported differently.** If the oracle came out `unstated`, severity is
capped at `low` and a note says the expectation was inferred by the model rather than stated by the
page or the test.

**The life cycle closes.** When a test that filed a bug starts passing, `passingSince` is set and the
UI offers to close it. Nothing is closed automatically — that is the user's judgement.

---

## 15. Scheduling, suites and flakiness

### The queue

`services/runService.ts`. Runs execute several at a time under two limits: a total cap
(`RUN_CONCURRENCY`, default 4) and a lower cap on AI-authoring runs (`AI_CONCURRENCY`, default 2),
because those share one free-tier quota and are the only ones that can be rate-limited. Most of a
run is a browser waiting for the network, so concurrency is close to free.

One ordering rule matters: a project with a **reset hook** wipes shared data at the start of every
run, so two of its tests running together would pull the ground out from under each other. Such a
project runs one test at a time while other projects carry on alongside. The scan is FIFO with
skipping, so a blocked serial project does not stall the queue behind it.

### Retries and flakiness

A failed run is re-run once before the failure is believed — and the retry always runs **alone**,
even in a parallel project, so interference between tests cannot produce a confirmed failure. If
attempt one failed in a parallel suite and the solo retry passed, that is recorded as
`flakyCause: 'parallel'`; three of those in a project raise a visible suggestion that the tests
interfere and parallel runs should be turned off.

A test that is flaky on two of its last five deciding runs is **quarantined**: it still runs and its
result is still shown, but it no longer decides whether the suite passed, and it is excluded from
coverage. Five consecutive stable runs release it. A suite that silently re-runs until it goes green
tells you nothing at all, so the state is visible rather than hidden.

### Suites

`services/suiteService.ts`. A suite run is one press of "run all" and one verdict — the unit a build
reports on.

Only the **last attempt** of each test counts, by attempt number rather than timestamp, since a
retry can be created in the same millisecond as the attempt it replaces. And a run that is *about to
be retried* is not tallied at all: tallying it closed the suite on a failure the retry then
overturned, and the retry's pass arrived to a suite already finished. That was a real bug, caught by
its test.

### Reports

`services/reports.ts` produces JUnit XML (a `<failure>` for an application failure, an `<error>` for
a tool failure, `<skipped>` for a quarantined test, with the oracle travelling along) and one
self-contained HTML file with per-test results, failing screenshots and both coverage views,
printable to PDF.

`scripts/suite.mts` is the CLI, with exit codes 0 / 1 / 2 / 3 — all passed, an application failure,
a tool failure, could not start.

---

## 16. The data model

Fourteen Prisma models on SQLite. The ones that carry the design:

**`Project`** — the application under test: base URL, test account, viewport, allowed domains, LLM
budget, reset hook, whether to run in parallel, test data fixtures, and captured sessions.

**`AppPage`** — one row per discovered page: its kind, forms (JSON, field by field with
constraints), stated rules, headings, sample items, whether it needs a login. The map everything
else reads.

**`TestCase`** — title and instruction, plus what makes a test explainable: `kind`, `technique`,
`area`, `targetUrl` / `targetForm` / `targetField`, `designKey`, `oracle` and `oracleText` (the rule
quoted), `auth`, `priority`, `expectation` (`pass` or `known-failing`), `quarantined`, the compiled
`script`, and `scriptVerifiedAt`.

**`TestRequirement`** — the link table that makes coverage computable: which requirements a test is
evidence for, how the link was made, and whether a person confirmed it.

**`Run`** and **`Step`** — a run records mode, verdict, `failureKind`, `oracle`, `anomalies`, healed
steps, model, tokens and trace. A step records the action, the model's reasoning, the rendered
observation the model saw, the verified locator, the text that changed, timing and a screenshot.
Keeping the observation is what lets the run page answer "why did it do that?".

**`BugReport`** — fingerprint, occurrences, `lastSeenAt`, `passingSince`, oracle and quoted rule.

SQLite has no native JSON or enum columns, so enums are strings and JSON is text — read through a
small `json()` helper that returns a default rather than throwing. Switching to PostgreSQL is one
line in `schema.prisma`.

---

## 17. The dashboard

React 18, Vite, Tailwind, React Router. ~4,600 lines.

**Theming** is CSS variables redefined under `html.dark`, with Tailwind colours bound to them. One
class switches the whole application and nothing re-renders. The card treatment is a 145° gradient
plus an inset highlight — top-left bright, bottom-right dark — which no single colour can express,
which is why the surfaces are variables rather than utility classes. The theme is applied by an
inline script before first paint, or the page flashes light before React decides it should be dark.

**Charts are hand-written SVG.** Three shapes were needed; a library would have added hundreds of
kilobytes, its own theming system and its own accessibility gaps. The line chart is a Catmull-Rom
spline converted to cubic Béziers, which passes exactly through every data point — a curve that
misses its own data is a lie — with wide invisible hit bands, because a 2.4 px line is impossible to
point at.

**Colour is never the only signal.** Every status carries a word and most carry an icon. Roughly one
man in twelve cannot reliably distinguish red from green, and those are exactly the two colours a
test result swings between. No emoji as icons either: they render differently on every platform,
cannot inherit the text colour, and are announced by screen readers as whatever their name happens
to be.

**The run page is driven by step selection.** Click a step and the screenshot, the error, what the AI
saw and the locator all follow it; arrow keys walk the timeline. Before this, those four things were
scattered down the page inside each step and you could not compare one step with the next — which
is exactly what you do when working out why a test failed.

**Live runs stream over Server-Sent Events** and follow the newest step until the user selects one.

---

## 18. Safety and cost control

**The password is never shown to the model.** The instruction the model receives contains the
literal `{{test_password}}`; substitution happens in `applySecretPlaceholders`, inside the executor,
in the browser. Every log line passes through `redact()`. The value is also absent from compiled
scripts by construction — it was never in the step.

**Navigation is bounded** to the registrable domain of the application under test, plus hostnames
the project explicitly allows.

**Budgets.** A per-project LLM call budget ends a run that exhausts it. A step limit bounds how much
a test can do. Both are per project and visible.

**Providers fail over.** `ai/router.ts` tries the preferred provider for the call's role, then every
other configured one, then a cached response for an identical prompt. Per-provider adaptive spacing
starts at zero and backs off only when a 429 actually arrives, because a fixed delay on every call
wastes far more time than the occasional rate limit costs.

**Two roles, two models.** High-volume per-step generation uses a cheap fast model with minimal
thinking — the action schema and the validator already constrain the answer, so deep reasoning buys
little and costs a second or two a call. The few reasoning calls (coverage links, gap finding, bug
reports) use the stronger model.

**Evidence is bounded.** Screenshots are JPEG at quality 70 — about 25 KB against 180 KB for PNG,
and evidence is looked at, not pixel-compared. Traces are kept on failure by default; an AI
authoring run always keeps one, because that is the trace people actually open. Evidence older than
`EVIDENCE_KEEP_DAYS` is swept on start-up, except where it backs an open bug report.

**Test environments only.** Stated in the README, the usage guide and the project settings.

---

## 19. How it is tested

**252 tests in 31 files, all passing.** The breakdown shows where the risk was judged to be:

| Area | Tests | What they cover |
|---|---|---|
| `design.test.ts` | 29 | the design engine on fixtures: boundaries, determinism, caps, keys |
| `validator.test.ts` | 19 | every rejection rule |
| `batch.test.ts` | 22 | plan validation, truncation, grounded failure reports |
| `assertions.test.ts` | 15 | the new assertions against a real browser |
| `coverage.computed.test.ts` | 14 | the coverage table, status by status |
| `suite.test.ts` | 13 | suite tally, JUnit output, verification, quarantine |
| `pagetext.test.ts` | 12 | page text, diffing, fingerprints |
| `design.integration.test.ts` | 10 | explore ShopMax → the right tests fall out, end to end |
| `script.test.ts` | 10 | compilation and Playwright export |
| `shopbugs.test.ts` | 9 | the seeded defects really switch off |
| `settle.test.ts` | 7 | all three settle exits, including the documented limit |
| `explorer.test.ts` | 6 | the map, constraints, samples, the session |
| `replay.tabs.test.ts` | 6 | tabs, late elements, repair from a spare locator |
| `knownFailure.test.ts` | 4 | the full known-failure life cycle |
| `runs.api.test.ts` | 7 | the JSON the dashboard actually receives, since the two sides' types are not connected |
| others | 69 | perception, overlays, locators, the router, linting, the queue |

Two techniques make this possible. A **scripted provider** replaces the model with pre-written
replies, including an index-aware mode that reads the real element index out of the observation —
because a test hard-coding `index: 0` is really asserting the order of the page's elements and
breaks for reasons unrelated to what it tests. And a **forbidden provider** throws if touched at
all, which is how "replay uses no model" is proved rather than asserted.

The integration tests run real Chromium against the bundled demo shop, so the whole suite needs no
API key and no network.

---

## 20. Measured performance

Measured by `npm run bench` on ShopMax with a scripted model, so the figures are the engine's rather
than the network's. Raw JSON in [benchmarks/](benchmarks).

| | Authoring (AI) | Replay |
|---|---|---|
| Read-only, 2 steps | 2.9 s | **0.55 s** |
| Form, 6 steps | 2.2 s | **1.00 s** |
| Flow, 6 steps | 2.4 s | **1.12 s** |
| Model calls | 2–6 | **0** |

**Twelve queued replays: 3.73 s total, 311 ms per run.** Four at a time, sharing one browser.

Where the gains came from:

| Change | Why it was slow before |
|---|---|
| One shared browser | a ~1.5 s Chromium launch per run, against a 1 s replay |
| Four runs at once | one at a time, so a suite cost the sum of its tests |
| Event-driven settling | a fixed 400 ms sleep after every click, 200 ms after everything else |
| JPEG evidence, traces on failure | a PNG per step and a full trace per run |
| Up to five actions per reply | one model call per click, so a seven-field form cost seven |

---

## 21. Design decisions, and what they cost

Each of these was a real trade, and the cost is worth stating as plainly as the benefit.

**Compile tests instead of re-driving with an AI.** Buys determinism, speed and zero running cost.
Costs: the script is tied to the interface it was recorded against, so a genuine redesign means
re-authoring. Mitigated by spare locators and bounded healing, not solved.

**Judge against the application's own stated rules.** Buys a usable oracle with no specification
written. Costs: an application that validates more loosely than its HTML declares will be reported
as inconsistent. That *is* a discrepancy worth seeing, but it is the user's call whether it matters,
so the rule is always quoted and they can close the report.

**Compute the designs.** Buys repeatability, explainability, and tests with no API key. Costs: it
only reaches what the markup declares or the page states in words. Business rules that exist
nowhere in the interface are invisible to it — which is why the model layer stays.

**Parse rules out of English prose.** Buys the many applications that state a rule in words and
enforce it in JavaScript — including ShopMax. Costs: English only, and the result could be wrong.
Marked `parsed-text`, severity capped, sentence always quoted.

**Batch up to five actions.** Buys a form filled in one call instead of seven. Costs: complexity in
the runner, and a page-change check on every action after the first. The fingerprint is cheap, but
it is a real mechanism that can be wrong — hence its own tests.

**Arm the settle watcher before acting.** Buys seeing changes that start after the action. Costs: a
grace window on every interaction, and a documented blind spot for changes starting later than it.

**Share one browser.** Buys the launch cost once. Costs: a crashed browser affects every run, and
shutdown must be deliberate or Chromium is orphaned. Handled by reconnect-on-demand and signal
handlers.

**SQLite.** Buys zero setup. Costs: one writer, so a much larger deployment wants PostgreSQL — one
line away.

**No charting library.** Buys a few hundred kilobytes and full control of theming and
accessibility. Costs: roughly 200 lines of SVG to maintain.

---

## 22. Known limits

**Not in scope at all:** mobile and native applications, visual regression (no pixel comparison),
accessibility auditing, performance budgets, API-level testing without a browser, multi-user
scenarios, and anything behind a CAPTCHA.

**Chromium only.** The engine is Playwright-based and would extend to Firefox and WebKit, but
nothing has been verified there.

**The settle blind spot.** A change beginning after the grace window is not waited for. The next
assertion's five-second poll is what catches it.

**Text-parsed rules are English-only.** Constraints declared in HTML work in any language.

**The model can still be wrong.** The validator bounds what it can *do*, and the grounding rules
bound what it can *claim*, but an authoring run can still fail to find its way through an unusual
interface. It then reports a tool failure, which is the honest outcome, and the test stays
AI-driven.

**The evaluation is not finished.** The harness works end to end: each arm runs against a shop with
all five seeded defects and against a shop with none, so false alarms are measured alongside
detection. But the one complete run so far was cut short by free-tier rate limiting, with 8 of 24
runs unfinished — its 0-of-5 detection figure is an artefact of that, not a result, and the file in
[evaluation/](evaluation) says so at the top. A usable measurement needs three repetitions in a
quieter quota window. This is the main outstanding piece of work.

---

## Further reading

| Document | What it is |
|---|---|
| [README.md](../README.md) | installation and day-to-day use |
| [USAGE.md](USAGE.md) | a longer walkthrough |
| [V2-HARDENING.md](V2-HARDENING.md) | what broke on real websites, and the six defects building this exposed |
| [V7-FINAL-PRODUCT-PLAN.md](V7-FINAL-PRODUCT-PLAN.md) | the plan for the current version |
| [V7-IMPLEMENTATION-SPEC.md](V7-IMPLEMENTATION-SPEC.md) | task-level specification: speed, capabilities, interface |
| [V7-TESTING-LOGIC-SPEC.md](V7-TESTING-LOGIC-SPEC.md) | task-level specification: test design, oracles, coverage |
| [LLM-PROVIDERS.md](LLM-PROVIDERS.md) | provider comparison and free-tier limits |
| [packages/demo-shop/README.md](../packages/demo-shop/README.md) | ShopMax, its five seeded defects, and a 20-item requirements checklist |

### Sources

- Barr, Harman, McMinn, Shahbaz, Yoo — [The Oracle Problem in Software Testing: A Survey](https://discovery-pp.ucl.ac.uk/id/eprint/1471263), IEEE TSE 41(5), 2015. The specified / derived / implicit taxonomy used in §7. The category summaries were read from a secondary source, not the paper itself.
- Alian, Nashid, Shahbandeh, Mesbah — [Semantic Constraint Inference for Web Form Test Generation](https://arxiv.org/abs/2402.00950v2) (FormNexus), 2024. Infers form constraints and generates tests that invalidate them one at a time — the approach §11 follows, except that constraints declared in HTML are computed exactly rather than inferred. Abstract-level reading only.
- Guo, Li, Tsuchiya — [Boundary Value Test Input Generation Using Prompt Engineering with LLMs](https://arxiv.org/abs/2501.14465v1), 2025. Reports that models handle common boundaries and miss less common ones, which is the reason §11 computes them. Abstract-level reading only.
- [An Illusion of Progress? Assessing the Current State of Web Agents](https://www.alphaxiv.org/overview/2504.01382), 2025. The ~61% figure on Online-Mind2Web quoted in §1.
