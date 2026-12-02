# How to use TestPilot — a hands-on guide

This guide walks you through using every feature, with **copy-paste examples** for
two websites:

- **ShopMax** — the demo shop bundled with the project (runs on your own machine).
- **Sauce Labs Demo** — a public practice site at <https://www.saucedemo.com>.

If you have not started TestPilot yet, see the [README](../README.md) first. Once
it is running, open **<http://localhost:5173>** in your browser.

> **The idea in one line:** you write a test in plain English, press Run, and
> TestPilot drives a real browser and tells you — with screenshots — whether the
> website behaved correctly.

---

## Part 1 — Using the demo shop (ShopMax)

ShopMax is the safest thing to test: it runs locally, it can reset its own data,
and it has a few bugs built in on purpose so you can see TestPilot catch them.

### Step 1 · Create the project

1. On the **Projects** page, click **+ New project**.
2. Fill in:
   - **Name:** `ShopMax`
   - **Base URL:** `http://localhost:4100`
   - **Test account email:** `test@example.com`
   - **Test account password:** `Password123!`
   - **Reset URL** (optional): `http://localhost:4100/__reset` — clears test data
     before each run so tests do not trip over each other.
3. Click **Create**.

### Step 2 · Write your first test

Open the project → **Test cases** tab → **Write a test**. A test is a **short
name** plus a sentence that says **what to do** *and* **what must be true
afterwards**.

> You do not have to type the special `{{…}}` values yourself — use the **insert
> buttons** under the box (e.g. "+ a fresh email") and TestPilot fills them in.

**Example — a test that should pass:**

| Field | Value |
|---|---|
| Name | `Products are listed` |
| What should happen | `Open the products page and verify that at least one product is shown.` |

Press **Create test**, then **Run**. Open the **Runs** tab to watch it step by
step.

### Step 3 · A login test (uses the test account)

| Field | Value |
|---|---|
| Name | `Login works` |
| What should happen | `Open the login page, sign in with the email {{test_user}} and the password {{test_password}}, and verify the page afterwards shows a "Log out" option.` |

`{{test_user}}` and `{{test_password}}` are filled in from your project's test
account. The password is typed into the browser but **never shown to the AI**.

### Step 4 · A test that FINDS A BUG

ShopMax wrongly accepts a too-short password at registration. This test will
**fail** — and that failure is the whole point: TestPilot files a bug report.

| Field | Value |
|---|---|
| Name | `Short password is refused` |
| What should happen | `Open the registration page and register with the name "Ada", a fresh email {{unique_email}} and the password "123". Verify that an error about the password being too short is shown and that no account is created.` |

Run it. It fails with an **"application failure"**, and a bug appears under the
**Bug reports** tab.

### More ShopMax examples to try

Each of these targets a real behaviour of the shop:

- **Add to cart:**
  `Open the products page, add the first product to the cart, open the cart, and verify the cart shows one item.`

- **A bug in the discount (SAVE10 gives 20% instead of 10%):**
  `Add a $100 product to the cart, apply the coupon "SAVE10", and verify the discount shown is 10% (a $10 reduction).`

- **A bug in search (search is case-sensitive):**
  `Search the products for "laptop" in lower case and verify that matching products are listed.`

> The coupon and search tests are examples of finding **subtle** bugs — the page
> does not crash, it just does the wrong thing. That is exactly what TestPilot is
> good at.

---

## Part 2 — Using a public site (Sauce Labs Demo)

This shows the same steps work on a real website on the internet. **saucedemo.com**
is a well-known practice site — no CAPTCHA, safe to test.

> Only ever point TestPilot at test/practice sites like this one — never a real
> site with real users, because tests submit forms.

### Step 1 · Create the project

**+ New project**:

| Field | Value |
|---|---|
| Name | `Sauce Labs Demo` |
| Base URL | `https://www.saucedemo.com` |
| Test account email | `standard_user` |
| Test account password | `secret_sauce` |

(saucedemo uses a username, not an email, but the same "test account" fields hold
it. Leave the Reset URL blank — it is a public site.)

### Step 2 · A login test

| Field | Value |
|---|---|
| Name | `Valid login shows the products page` |
| What should happen | `Open the site, sign in with the username {{test_user}} and the password {{test_password}}, and verify the page afterwards shows the "Products" heading and a list of products.` |

### Step 3 · A negative test (a locked-out user)

saucedemo has a user that is deliberately blocked. This test checks the site
**refuses** it correctly.

| Field | Value |
|---|---|
| Name | `Locked-out user is refused` |
| What should happen | `Open the site and sign in with the username "locked_out_user" and the password {{test_password}}. Verify that an error message about the user being locked out is shown and that the products page is not reached.` |

### Step 4 · A shopping-flow test

| Field | Value |
|---|---|
| Name | `Add an item to the cart` |
| What should happen | `Sign in with the username {{test_user}} and the password {{test_password}}, add the "Sauce Labs Backpack" to the cart, and verify the cart shows 1 item.` |

All of these pass against saucedemo — it is a correctly-built site, so there is no
bug to find; the point is to show TestPilot working on a real public site.

---

## Part 3 — Writing good tests (the one rule)

A test must say **what to do** *and* **what must be true afterwards**. The
"afterwards" part is what passes or fails. As you type, TestPilot warns you if it
is missing.

| | Example |
|---|---|
| ❌ Too vague (no outcome) | `Test the login` |
| ❌ Too vague | `Check the cart works` |
| ✅ Good | `Open the login page, sign in as {{test_user}} / {{test_password}}, and verify the page shows "Welcome back".` |
| ✅ Good | `Register with the password "123" and verify the error "Password must be at least 8 characters." is shown.` |

**Tips**
- Quote the exact text you expect in `"double quotes"` when you can — it makes the
  check precise.
- One test = one thing. Prefer several small tests over one giant one.
- Use the **insert buttons** for values; you never need to memorise the `{{…}}`
  names.

### The special values (placeholders)

Click the buttons under the instruction box to insert these — you do not type them
by hand:

| Button | What it becomes at run time |
|---|---|
| a fresh email | a brand-new email address each run (so sign-up never clashes) |
| the test account email | your project's test-account email/username |
| the test account password | the test-account password (never shown to the AI) |
| today's date | today's date, as `YYYY-MM-DD` |
| a fresh name | a new name each run |

---

## Part 4 — Reading the results

### The Runs tab
Every run, newest first, with its status, how many steps it took, and how long it
took. Click one to open the detailed **Run page**.

### The Run page (the best thing to show in a demo)
For each step you see:
- the **screenshot** at that moment,
- **what the AI saw** (the list of elements it was choosing from),
- the **locator** it used to find the element,
- the **log**.

At the bottom of a failed run you get the verdict: **expected vs actual**, and the
rule it was judged against.

### The Bug reports tab
When a test fails because the *app misbehaved* (not because the browser choked), a
bug is filed automatically — with steps to reproduce, expected vs actual, a
screenshot, and the rule. Seeing the same bug twice bumps a counter instead of
filing a duplicate.

### The Overview tab
The project at a glance: pass rate, how many AI calls were used (and the rough
cost), a 14-day chart, and the most recent runs.

---

## Part 5 — Settings worth knowing

Open a project → **Settings**:

- **Test account** — the email/username and password used by `{{test_user}}` and
  `{{test_password}}`.
- **Reset URL** — if your site can wipe its own test data, put the endpoint here
  and TestPilot calls it before each run.
- **Test data** — fixed values your site accepts (a coupon, a product name). Add
  one named `coupon` and use it in a test as `{{data.coupon}}`.
- **Re-run a failed test once** — on by default, so a one-off flaky failure is not
  reported as a real bug.

---

## Quick reference

| I want to… | Do this |
|---|---|
| Add a website to test | Projects → **New project** |
| Write a test | Test cases → **Write a test** (start from an example) |
| Run one test | The **Run** button on that test |
| Run everything | **Run all** at the top of Test cases |
| Watch a run live | Runs tab → click the run |
| See the bugs found | **Bug reports** tab |
| Change the test account | **Settings** tab |

Credentials used above, for reference:

| Site | Username / email | Password |
|---|---|---|
| ShopMax (demo) | `test@example.com` | `Password123!` |
| Sauce Labs Demo | `standard_user` | `secret_sauce` |
