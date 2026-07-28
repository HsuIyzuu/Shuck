# Shuck Listening Correction Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a more teacher-like listening correction flow with manual-correction and detailed-diff views, error classification, and proper-noun underline grouping.

**Architecture:** Keep `public/listening-diff.js` as the single source of truth for token alignment, then extend its normalized correction model with classification metadata and named-fragment spans. `public/index.html` stays responsible only for mode state, lightweight controls, and styles that render the two views.

**Tech Stack:** Plain browser JavaScript, static HTML/CSS in `public/index.html`, Node test runner (`node:test`)

---

### Task 1: Add failing regression tests for correction metadata and rendering

**Files:**
- Modify: `tests/frontend/listening-diff.test.js`
- Test: `tests/frontend/listening-diff.test.js`

- [ ] **Step 1: Write the failing tests**

```js
test('manual correction classifies extra, missing, spelling, and misheard changes', () => {
  const model = buildCorrectionModel('source the earning', 'soars earnings');
  assert.equal(model.segments.some((segment) => segment.kind === 'extra'), true);
  assert.equal(model.segments.some((segment) => segment.kind === 'spelling'), true);
  assert.equal(model.segments.some((segment) => segment.kind === 'misheard'), true);
});

test('named fragment segments are grouped under one underlined wrapper', () => {
  const html = renderCorrectionHtml(mine, original, { mode: 'manual' });
  assert.match(html, /diff-named-fragment/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/frontend/listening-diff.test.js`
Expected: FAIL because `buildCorrectionModel` metadata, render modes, and named-fragment wrapper do not exist yet.

- [ ] **Step 3: Write minimal implementation**

Implement the smallest extension in `public/listening-diff.js` that can produce a normalized correction model and render mode-specific HTML.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/frontend/listening-diff.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/frontend/listening-diff.test.js public/listening-diff.js
git commit -m "feat: classify listening correction segments"
```

### Task 2: Add failing UI structure tests for manual view defaults

**Files:**
- Modify: `tests/frontend/api-base.test.js`
- Modify: `public/index.html`
- Test: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Write the failing tests**

```js
test('listening comparison exposes manual and detailed mode controls', () => {
  const html = fs.readFileSync(indexPath, 'utf8');
  assert.match(html, /data-listen-view="manual"/);
  assert.match(html, /data-listen-view="detailed"/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- tests/frontend/api-base.test.js`
Expected: FAIL because the mode switch does not exist yet.

- [ ] **Step 3: Write minimal implementation**

Add the smallest mode switch and listening result container wiring in `public/index.html`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- tests/frontend/api-base.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add tests/frontend/api-base.test.js public/index.html
git commit -m "feat: add listening correction view switch"
```

### Task 3: Verify integrated frontend behavior

**Files:**
- Modify: `public/listening-diff.js`
- Modify: `public/index.html`
- Test: `tests/frontend/listening-diff.test.js`
- Test: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Run the targeted frontend verification suite**

Run: `npm test -- tests/frontend/listening-diff.test.js tests/frontend/api-base.test.js`
Expected: PASS

- [ ] **Step 2: Refine only if the output still shows raw-diff artifacts**

If needed, tighten named-fragment heuristics or rendering wrappers without changing server code or page layout.

- [ ] **Step 3: Re-run the targeted frontend verification suite**

Run: `npm test -- tests/frontend/listening-diff.test.js tests/frontend/api-base.test.js`
Expected: PASS

- [ ] **Step 4: Run the full suite for evidence**

Run: `npm test`
Expected: Frontend tests pass; API tests may still be blocked by the existing `better-sqlite3` binary / Node mismatch in this environment.

- [ ] **Step 5: Commit**

```bash
git add public/listening-diff.js public/index.html tests/frontend/listening-diff.test.js tests/frontend/api-base.test.js
git commit -m "feat: polish listening correction views"
```
