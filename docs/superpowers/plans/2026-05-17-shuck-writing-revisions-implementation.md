# Shuck Writing Revisions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build manual Revision mode for Writing submissions with inline Word-style edits and ordered side comments.

**Architecture:** Store Writing revisions in a new submission-scoped table, render revisions from the immutable original essay, and keep pure rendering/sorting helpers in `public/writing-revisions.js`. `server.js` owns validation and persistence; `public/index.html` owns UI state, toolbar actions, and integration with Writing history.

**Tech Stack:** Node.js, Express-style routes in `server.js`, better-sqlite3, plain HTML/CSS/JavaScript, Node test runner.

---

## File Structure

- Create `public/writing-revisions.js`
  - Pure helpers for sorting, overlap checks, segment building, comment numbering, and rail distribution.
  - CommonJS export for Node tests and browser global for `index.html`.
- Create `tests/frontend/writing-revisions.test.js`
  - Unit tests for revision segmentation, display ordering, insert/replace/delete/comment behavior, and rail distribution.
- Create `tests/api/writing-revisions.test.js`
  - API tests for create/list/update/delete, validation, overlap rejection, and submission deletion cleanup.
- Modify `server.js`
  - Add `writing_revisions` schema and index.
  - Add validation helpers and revision serialization helpers.
  - Add `GET/POST /api/submissions/:id/revisions`.
  - Add `PUT/DELETE /api/writing-revisions/:id`.
  - Delete revisions when deleting a submission.
- Modify `public/index.html`
  - Load `writing-revisions.js`.
  - Add DB methods for Writing revisions.
  - Add Revision mode UI and state.
  - Render saved revision marks in expanded history.
  - Wire toolbar actions to selection capture and API calls.
- Modify `tests/frontend/api-base.test.js`
  - Add structural assertions for the Revision mode script tag, DB methods, Revise button, and API route strings.

## Task 1: Frontend Revision Helper Module

**Files:**
- Create: `public/writing-revisions.js`
- Test: `tests/frontend/writing-revisions.test.js`

- [ ] **Step 1: Write failing helper tests**

Create tests for:

```js
const {
  sortWritingRevisions,
  buildWritingRevisionSegments,
  assignWritingCommentNumbers,
  distributeWritingCommentsAcrossRails,
  hasTextChangingRevisionOverlap,
} = require('../../public/writing-revisions.js');

test('replace renders original deletion followed by insertion', () => {
  const segments = buildWritingRevisionSegments('It show growth.', [
    { id: 1, revision_type: 'replace', selected_text: 'show', replacement_text: 'shows', start_offset: 3, end_offset: 7 },
  ]);
  assert.deepEqual(segments.map((s) => [s.type, s.text]), [
    ['text', 'It '],
    ['delete', 'show'],
    ['insert', 'shows'],
    ['text', ' growth.'],
  ]);
});
```

Also cover delete, insert at zero-width offset, comment markers without moving text, source-order numbering, left/right comment distribution, and text-changing overlap rejection.

- [ ] **Step 2: Run helper tests to verify failure**

Run: `node --test tests/frontend/writing-revisions.test.js`

Expected: FAIL because `public/writing-revisions.js` does not exist.

- [ ] **Step 3: Implement helper module**

Implement:

```js
function sortWritingRevisions(revisions) { /* stable sort by start_offset, end_offset, id/input order */ }
function buildWritingRevisionSegments(essay, revisions) { /* render from original essay only */ }
function assignWritingCommentNumbers(revisions) { /* comment-only numbering by source order */ }
function distributeWritingCommentsAcrossRails(revisions) { /* odd left, even right */ }
function hasTextChangingRevisionOverlap(revisions, range, excludeId) { /* replace/delete/insert overlap rules */ }
```

Use browser-safe plain JavaScript and export via:

```js
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.WritingRevisions = api;
```

- [ ] **Step 4: Run helper tests to verify pass**

Run: `node --test tests/frontend/writing-revisions.test.js`

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add public/writing-revisions.js tests/frontend/writing-revisions.test.js
git commit -m "feat: add writing revision helpers"
```

## Task 2: Backend Writing Revision API

**Files:**
- Modify: `server.js`
- Test: `tests/api/writing-revisions.test.js`

- [ ] **Step 1: Write failing API tests**

Create a helper to add submissions:

```js
async function createSubmission(baseUrl, essay = 'The chart show growth.') {
  const { response, body } = await requestJson(baseUrl, '/api/submissions', {
    method: 'POST',
    body: JSON.stringify({ task: 1, topic: 'Writing sample', essay, scores: { overall: '6.5' } }),
  });
  assert.equal(response.status, 200);
  return body.data;
}
```

Test cases:
- `POST /api/submissions/:id/revisions` creates `replace`, trims note fields, and `GET` lists by source order.
- invalid `selected_text` or offsets return 400.
- unknown `revision_type` returns 400.
- overlapping text-changing revisions return 400.
- `PUT /api/writing-revisions/:id` updates `replacement_text` and `note` only.
- `DELETE /api/writing-revisions/:id` removes one revision.
- deleting a submission removes its revisions.

- [ ] **Step 2: Run API tests to verify failure**

Run: `node --test tests/api/writing-revisions.test.js`

Expected: FAIL with missing routes or missing table.

- [ ] **Step 3: Implement schema and helpers**

In `server.js`, add table:

```sql
CREATE TABLE IF NOT EXISTS writing_revisions (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id    INTEGER NOT NULL,
  revision_type    TEXT NOT NULL,
  selected_text    TEXT,
  replacement_text TEXT,
  note             TEXT,
  start_offset     INTEGER NOT NULL,
  end_offset       INTEGER NOT NULL,
  created_at       TEXT DEFAULT (datetime('now')),
  updated_at       TEXT DEFAULT (datetime('now'))
);
```

Add index:

```js
db.exec('CREATE INDEX IF NOT EXISTS idx_writing_revisions_submission_id ON writing_revisions (submission_id)');
```

Add helpers:
- `serializeWritingRevision(row)`
- `normalizeWritingRevisionType(value)`
- `validateWritingRevisionPayload(essay, payload)`
- `findOverlappingWritingRevision(db, { submissionId, startOffset, endOffset, revisionType, excludeId })`

- [ ] **Step 4: Implement routes**

Add routes near Writing submissions:

```js
app.get('/api/submissions/:id/revisions', ...);
app.post('/api/submissions/:id/revisions', ...);
app.put('/api/writing-revisions/:id', ...);
app.delete('/api/writing-revisions/:id', ...);
```

Update submission deletion:

```js
db.prepare('DELETE FROM writing_revisions WHERE submission_id = ?').run(req.params.id);
```

- [ ] **Step 5: Run API tests**

Run: `node --test tests/api/writing-revisions.test.js`

Expected: PASS.

- [ ] **Step 6: Run full API/frontend smoke tests**

Run: `npm test`

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server.js tests/api/writing-revisions.test.js
git commit -m "feat: add writing revision API"
```

## Task 3: Writing History Revision Mode UI

**Files:**
- Modify: `public/index.html`
- Modify: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Write failing structural tests**

In `tests/frontend/api-base.test.js`, assert:

```js
assert.match(html, /<script src="writing-revisions\.js"><\/script>/);
assert.match(html, /getWritingRevisions:\s*async \(id\)/);
assert.match(html, /addWritingRevision:\s*async \(id,payload\)/);
assert.match(html, /updateWritingRevision:\s*async \(id,payload\)/);
assert.match(html, /deleteWritingRevision:\s*async \(id\)/);
assert.match(html, /function openWritingRevisionMode\(id\)/);
assert.match(html, /class="writing-revision-stage"/);
assert.match(html, /Replace/);
assert.match(html, /Comment/);
```

- [ ] **Step 2: Run structural tests to verify failure**

Run: `node --test tests/frontend/api-base.test.js`

Expected: FAIL because Revision mode UI is not wired.

- [ ] **Step 3: Add CSS and HTML shell**

In `public/index.html`:
- Add `<script src="writing-revisions.js"></script>` after `reading-annotations.js`.
- Add CSS classes:
  - `.writing-revision-stage`
  - `.writing-revision-rail`
  - `.writing-revision-page`
  - `.writing-revision-toolbar`
  - `.writing-revision-delete`
  - `.writing-revision-insert`
  - `.writing-revision-comment-marker`
  - `.writing-revision-note-chip`
- Add a hidden Revision mode container inside `#sec-writing` or reuse the history detail area.

- [ ] **Step 4: Add DB methods and UI state**

Add methods to `DB`:

```js
getWritingRevisions: async (id) => { ... },
addWritingRevision: async (id,payload) => { ... },
updateWritingRevision: async (id,payload) => { ... },
deleteWritingRevision: async (id) => { ... },
```

Add state:

```js
let writingRevisionState = {
  submission: null,
  revisions: [],
  activeRevisionId: null,
  pendingSelection: null,
};
```

- [ ] **Step 5: Render saved revisions in history details**

When expanding a submission:
- fetch revisions for that submission;
- render original essay through `WritingRevisions.buildWritingRevisionSegments`;
- render comments through `WritingRevisions.distributeWritingCommentsAcrossRails`;
- keep existing question/image/improvement blocks.

Version one may load revisions lazily inside `openWritingRevisionMode` and during expanded history render. If async rendering complicates `renderSubmissions`, use a small `writingRevisionCache` keyed by submission id.

- [ ] **Step 6: Implement Revision mode actions**

Implement:
- `openWritingRevisionMode(id)`
- `closeWritingRevisionMode()`
- `renderWritingRevisionMode()`
- `getWritingRevisionSelectionDetails()`
- `createWritingReplaceRevision()`
- `createWritingDeleteRevision()`
- `createWritingInsertRevision()`
- `createWritingCommentRevision()`
- `saveWritingRevisionMode()`

Use `prompt()` for replacement/insert/comment text in version one to keep scope tight. Keep styling and layout polished enough to match the current app.

- [ ] **Step 7: Run structural tests**

Run: `node --test tests/frontend/api-base.test.js`

Expected: PASS.

- [ ] **Step 8: Run focused helper and API tests**

Run:

```bash
node --test tests/frontend/writing-revisions.test.js
node --test tests/api/writing-revisions.test.js
```

Expected: PASS.

- [ ] **Step 9: Commit**

```bash
git add public/index.html tests/frontend/api-base.test.js
git commit -m "feat: add writing revision mode"
```

## Task 4: Final Verification

**Files:**
- No new files unless tests reveal defects.

- [ ] **Step 1: Run the full test suite**

Run: `npm test`

Expected: PASS.

- [ ] **Step 2: Check git status**

Run: `git status --short`

Expected:
- committed source/test changes are clean;
- untracked `.superpowers/brainstorm/...` and `.trash/` may remain and should not be committed.

- [ ] **Step 3: Commit fixes if needed**

If verification reveals defects, fix them with focused patches, rerun failing tests, then:

```bash
git add <changed source/test files>
git commit -m "fix: stabilize writing revision mode"
```

- [ ] **Step 4: Final report**

Report:
- commit hashes created;
- tests run;
- any untracked files intentionally left out.
