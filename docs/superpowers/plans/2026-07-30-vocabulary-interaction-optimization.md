# Vocabulary Interaction Optimization Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make vocabulary filtering and editing feel immediate through session caching, optimistic card updates, a complete in-style editor, and a wider equal-width grid.

**Architecture:** Extend the existing framework-free vocabulary controller with query-cache and record-patching primitives, then keep DOM integration in `public/index.html`. Reuse the current word `PUT` endpoint and its D1 response as the authoritative mutation result; no schema or migration changes are required.

**Tech Stack:** Vanilla JavaScript, HTML/CSS, Node test runner, Express/better-sqlite3 locally, Sites/vinext with Cloudflare D1 in production.

---

## File map

- Modify `public/vocabulary-state.js`: query keys, in-memory pages, background revalidation, cache patching, and editor field normalization.
- Modify `public/index.html`: optimistic mutation wiring, edit dialog, card edit control, saving/error states, and responsive grid styling.
- Modify `tests/frontend/api-base.test.js`: executable cache/mutation/editor tests plus focused DOM/CSS contract checks.
- Modify `tests/api/words-query.test.js`: explicit-empty update and omitted-field retention coverage.
- No D1 migration and no changes to imported vocabulary artifacts.

### Task 1: Session query cache

**Files:**
- Modify: `public/vocabulary-state.js`
- Test: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Write failing cache tests**

Add executable tests proving:

```js
setVocabularyPage(controller.state, 'A');
await controller.refresh({ reset: true });   // one network call
setVocabularyPage(controller.state, 'B');
await controller.refresh({ reset: true });   // second network call
setVocabularyPage(controller.state, 'A');
const revalidate = controller.refresh({ reset: true });
assert.deepEqual(controller.state.items.map(item => item.word), ['alpha']);
assert.equal(controller.state.loading, false);
await revalidate;                            // background call may refresh data
```

Also cover query-key separation by Level, Mastered, search text, and cursor;
stale-response rejection; and preserving visible cached or previous items while
the next page loads. Add a focused DOM contract test for preserving the active
card/control identity across background revalidation.

- [ ] **Step 2: Run the frontend file and verify RED**

Run: `node --test tests/frontend/api-base.test.js`

Expected: new cache tests fail because the controller always clears items and
has no query-page cache.

- [ ] **Step 3: Implement the minimal cache**

Add normalized query-key helpers and a controller-owned `Map`. On reset:

- publish cached data synchronously when present;
- revalidate it without entering a blank first-load state;
- keep generation checks so older responses cannot replace newer queries;
- cache successful first pages and subsequent cursor pages separately;
- retain current items for uncached transitions until the response arrives.

Do not write cache data to `localStorage` or introduce expiration machinery.
In the renderer, capture the focused word/control identity before replacing
card markup and restore focus after a background result is applied. Do not
force focus when the active element was outside the grid.

- [ ] **Step 4: Run the focused frontend tests and verify GREEN**

Run: `node --test tests/frontend/api-base.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/vocabulary-state.js tests/frontend/api-base.test.js
git commit -m "feat: cache vocabulary query pages"
```

### Task 2: Optimistic Level and Mastered mutations

**Files:**
- Modify: `public/vocabulary-state.js`
- Modify: `public/index.html`
- Test: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Replace old refresh assertions with failing optimistic tests**

Add executable controller tests for a record-patching API:

```js
const rollback = controller.optimisticallyReplaceWord({
  ...word,
  level: 'B',
});
assert.deepEqual(controller.state.items, []); // removed from active A page
rollback();
assert.equal(controller.state.items[0].level, 'A');
```

Cover:

- All retains a newly Mastered card;
- A/B/C excludes Mastered cards and cards moved to another Level;
- Mastered excludes a card after Mastered is removed;
- every cached page is patched consistently;
- rollback restores the prior record and page membership;
- two rapid mutations of the same word are serialized, and an earlier
  success or failure cannot overwrite or roll back the newer optimistic state.

Add focused HTML contract assertions that Level and Mastered handlers no longer
call `refreshWords({reset:true})`.

- [ ] **Step 2: Run the frontend file and verify RED**

Run: `node --test tests/frontend/api-base.test.js`

Expected: optimistic API is missing and old handlers still refetch the list.

- [ ] **Step 3: Implement optimistic card updates**

Expose controller methods that patch one word across active state and cached
pages and return a rollback closure. Update `toggleWordLevel` and
`toggleMastered` to:

1. derive the optimistic record;
2. patch and render immediately;
3. serialize mutations per word;
4. await `DB.updateWord`;
5. replace optimistic data with the returned D1 record;
6. roll back and show the existing vocabulary error on failure.

Do not reload the whole list. Preserve the word's A/B/C Level when Mastered
changes.

- [ ] **Step 4: Run the focused frontend tests and verify GREEN**

Run: `node --test tests/frontend/api-base.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/vocabulary-state.js public/index.html tests/frontend/api-base.test.js
git commit -m "feat: update vocabulary cards optimistically"
```

### Task 3: Complete word editor

**Files:**
- Modify: `public/vocabulary-state.js`
- Modify: `public/index.html`
- Modify: `tests/frontend/api-base.test.js`
- Modify: `tests/api/words-query.test.js`

- [ ] **Step 1: Write failing field-mapping and API tests**

Add pure helper tests showing that the editor maps exactly:

```js
[
  'word', 'part_of_speech', 'level', 'mastered', 'chinese_meaning',
  'english_definition', 'example_sentence', 'register',
  'sentence_pattern', 'collocations', 'synonyms', 'notes',
]
```

Verify newline-separated list fields become trimmed arrays, blank optional
fields become `""` or `[]`, Word is required, and omitted Topic, IELTS Usage,
Learning Action, Source, Source Key, and pronunciation values are absent from
the payload.

Add an API test that saves explicit blanks while retaining an omitted Topic,
IELTS Usage, Learning Action, and Source Key.

- [ ] **Step 2: Run focused tests and verify RED**

Run:

```bash
node --test tests/frontend/api-base.test.js
node --test tests/api/words-query.test.js
```

Expected: editor helpers and UI are missing; the API preservation test should
document current behavior and pass or expose a real partial-update defect.

- [ ] **Step 3: Implement the editor UI**

Add a dedicated edit overlay rather than overloading the Add Word modal. Include
only the confirmed fields, with:

- a circular pencil button on the card back;
- a warm-paper dialog with a serif title and current form controls;
- Level and Mastered pills;
- auto-growing or comfortably sized textareas;
- one-item-per-line list inputs;
- word-specific accessible labels;
- a real dialog focus trap that cycles Tab/Shift+Tab within the editor;
- Escape close, trigger-focus restoration, and an alert region;
- `Saving…`, success acknowledgement, and failure state that preserves drafts.

Use `event.stopPropagation()` on editor controls so they do not flip the card.
Add executable keyboard tests for the focus-trap boundaries, Escape close, and
focus restoration.

- [ ] **Step 4: Wire save to D1 and local cache patching**

Submit one `DB.updateWord(id, payload)` call. On success, pass the returned D1
record to the controller's record-patching method, close the dialog, and do not
refetch the list. Keep the dialog open on failure.

Existing Topic, IELTS Usage, Learning Action, Source, Source Key, and
pronunciation data must survive because they are omitted from the partial
payload.

- [ ] **Step 5: Run focused tests and verify GREEN**

Run:

```bash
node --test tests/frontend/api-base.test.js
node --test tests/api/words-query.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add public/vocabulary-state.js public/index.html tests/frontend/api-base.test.js tests/api/words-query.test.js
git commit -m "feat: edit vocabulary cards in place"
```

### Task 4: Wide equal-width card layout

**Files:**
- Modify: `public/index.html`
- Test: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Write failing responsive-layout assertions**

Assert:

- `#sec-vocab` uses a Reading-like maximum width near 1500px;
- desktop `.word-grid` has four equal columns;
- tablet media rules retain three equal columns;
- phone media rules use one column;
- long back fields span the full card width;
- the pencil control remains pinned to the back top-right.

- [ ] **Step 2: Run the frontend file and verify RED**

Run: `node --test tests/frontend/api-base.test.js`

Expected: current container is 880px and the grid is always three columns until
the phone breakpoint.

- [ ] **Step 3: Implement the responsive CSS**

Use explicit desktop/tablet/phone media rules with `minmax(0, 1fr)` so every
column is equal. Preserve the front-face structure. Add a back detail grid that
uses two columns only when space permits, while Definition, Example, Sentence
Patterns, Collocations, Synonyms, and Notes span the full card.

- [ ] **Step 4: Run the frontend file and verify GREEN**

Run: `node --test tests/frontend/api-base.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/index.html tests/frontend/api-base.test.js
git commit -m "style: widen vocabulary card grid"
```

### Task 5: Focused final validation and Sites release

**Files:**
- Verify: `public/vocabulary-state.js`
- Verify: `public/index.html`
- Verify: `sites/dist/**`

- [ ] **Step 1: Run only the directly affected tests once**

Run:

```bash
node --test tests/frontend/api-base.test.js tests/api/words-query.test.js
```

Expected: PASS.

- [ ] **Step 2: Run one production Sites build**

Run: `npm run build` from `sites/`.

Expected: build completes and copies the root `public/` frontend into the Sites
client output.

- [ ] **Step 3: Inspect repository state**

Run: `git status --short && git log -5 --oneline`

Expected: only intentional changes, with no generated `sites/dist/` files
staged.

- [ ] **Step 4: Push and deploy the exact validated commit**

Push the current `main` commit to GitHub and the existing Sites source
repository, package the successful build, save one Sites version, deploy it
privately, and poll until production succeeds.

- [ ] **Step 5: Report the production URL**

Return the live Sites URL and summarize the four user-visible improvements:
cached filtering, optimistic label changes, in-place editing, and the wider
responsive grid.
Do not run a second build, full-suite test, or unrelated review unless a focused
verification step fails.
