# Mastered Archive Filter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make All, A/B/C, and Mastered behave as mutually exclusive vocabulary pages while reusing the existing `mastered` tag as the archive marker.

**Architecture:** Keep the database and both APIs unchanged. Add one testable frontend page-to-query mapper, serialize explicit `mastered=false`, and let the existing search and cursor controller retain the selected page rule.

**Tech Stack:** Browser JavaScript, Node test runner, existing Express/Sites API, Sites private deployment.

---

### Task 1: Map vocabulary pages to the existing query contract

**Files:**
- Modify: `public/vocabulary-state.js`
- Modify: `public/index.html`
- Modify: `tests/frontend/api-base.test.js`
- Modify: `tests/browser/vocabulary-browser-check.mjs`

- [ ] **Step 1: Write failing executable page-query tests**

Add focused tests for:

```js
All       => { level: "all", mastered: null }
A / B / C => { level: selectedLevel, mastered: false }
Mastered  => { level: "all", mastered: true }
```

Also assert that:

- the API serializer emits `mastered=false`;
- search changes only `q`;
- Load More reuses the selected page query;
- switching page resets items and cursor;
- a Mastered word mutation writes only tags and preserves its `level`.

Update the existing browser flow so a second click on Mastered no longer
means “toggle off”; leave Mastered through All or A/B/C instead. Make that
single smoke test assert the complete page matrix:

- All includes both mastered and unmastered words;
- A/B/C exclude mastered words, including during search;
- Mastered shows mastered words from all levels;
- the ABC level badge remains on mastered cards;
- Load More retains the active page rule.

- [ ] **Step 2: Run the focused tests and verify RED**

Run:

```bash
node --test --test-name-pattern="archive page|word query|pagination|mastered mutation" tests/frontend/api-base.test.js
```

Expected: FAIL because All currently uses `mastered=false`, A/B/C do not send
`mastered=false`, and Mastered can remain combined with a level.

- [ ] **Step 3: Add the minimal page mapper and false serialization**

In `public/vocabulary-state.js`, export:

```js
function setVocabularyPage(state, page) {
  if (page === "all") {
    state.level = "all";
    state.mastered = null;
  } else if (page === "mastered") {
    state.level = "all";
    state.mastered = true;
  } else if (["A", "B", "C"].includes(page)) {
    state.level = page;
    state.mastered = false;
  } else {
    throw new Error("Unknown vocabulary page");
  }
}
```

Initialize controller state with `mastered: null`. In `createWordsApi`, emit
the parameter whenever `typeof query.mastered === "boolean"`.

Change `filterWords` to call `setVocabularyPage(wordQuery, filter)`, update the
mutually exclusive active button state, then call
`refreshWords({reset:true})`.

- [ ] **Step 4: Run focused and frontend tests and verify GREEN**

Run:

```bash
node --test --test-name-pattern="archive page|word query|pagination|mastered mutation" tests/frontend/api-base.test.js
node --test tests/frontend/api-base.test.js
```

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/vocabulary-state.js public/index.html tests/frontend/api-base.test.js tests/browser/vocabulary-browser-check.mjs
git commit -m "feat: archive mastered words from level pages"
```

### Task 2: Verify, synchronize, and publish

**Files:**
- No additional source changes unless a focused verification exposes a defect.

- [ ] **Step 1: Run proportionate verification**

Run:

```bash
node --test tests/api/words-query.test.js
PATH=/Users/hsuiyzuu/.nvm/versions/node/v24.14.0/bin:/usr/bin:/bin npm --prefix sites test
VOCAB_FRONT_BASELINE_JSON=/Users/hsuiyzuu/Documents/Codex/2026-07-28/sites-plugin-sites-openai-bundled-create/work/vocabulary-baseline/vocabulary-front-baseline.json \
VOCAB_FRONT_FIXTURE_DB=/Users/hsuiyzuu/Documents/Codex/2026-07-28/sites-plugin-sites-openai-bundled-create/work/vocabulary-baseline/vocabulary-front-fixture.db \
npm run test:browser
git diff --check
```

Expected: all pass. Do not rerun corpus generation, local import, or migration
integration tests because this feature changes no data or backend behavior.

- [ ] **Step 2: Push and deploy privately**

Push the clean `main` commit to GitHub and the existing Sites private source
repository, build/package that exact SHA, save a new Sites version, and deploy
with owner-only access. Run the same focused production smoke once and restore
any Mastered tag changed for verification.
