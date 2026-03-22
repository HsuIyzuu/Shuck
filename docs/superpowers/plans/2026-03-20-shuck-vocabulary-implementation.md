# Shuck Vocabulary Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build an IELTS-oriented vocabulary draft workflow in the existing app, keep the current frontend style, and rename visible product references from `Verbly` to `Shuck`.

**Architecture:** Keep the app as a small Express + SQLite + single-page HTML application. Add a draft layer in the backend, expose draft-focused API endpoints, and extend the existing Vocabulary section in `public/index.html` with a same-style quick-input and draft-review flow rather than a full UI redesign.

**Tech Stack:** Node.js, Express, SQLite via `better-sqlite3`, single-file frontend HTML/CSS/JS, Anthropic proxy endpoint, optional `node:test` + `supertest` for API verification

---

## File Structure

### Existing files to modify

- `package.json`
  Responsibility: package metadata, scripts, and any test dependency declarations.
- `server.js`
  Responsibility: SQLite schema setup, API routes, AI draft generation orchestration, visible server startup rename.
- `public/index.html`
  Responsibility: current single-file frontend, current Vocabulary UI, shared styles, client-side API wrapper, visible product rename.
- `SETUP.md`
  Responsibility: local setup and product-facing project name references.

### New files to create

- `tests/api/vocab-drafts.test.js`
  Responsibility: request-level tests for draft generation, draft confirmation, and backward-safe words listing behavior.
- `tests/helpers/test-server.js`
  Responsibility: reusable server bootstrap for tests without starting the production listener automatically.

### Optional follow-up file split if `server.js` becomes too noisy during implementation

- `src/vocab/ai.js`
  Responsibility: build prompt and parse structured vocabulary draft output.
- `src/vocab/normalizers.js`
  Responsibility: normalize JSON payloads for drafts and confirmed words.

Do not create these optional files unless `server.js` becomes hard to reason about during the work. YAGNI applies.

### Data model changes

- Add a `vocab_drafts` table in SQLite
- Expand `words` to support richer IELTS-oriented fields while preserving compatibility for existing rows

### Constraints to preserve

- Do not redesign site-wide layout, nav, or overall visual language
- Keep Listening, Reading, and Writing behavior unchanged unless rename copy touches them
- Keep old saved words renderable even if they only have `pos`, `hint`, `def`, and `ex`

### Task 1: Add a Minimal API Test Harness

**Files:**
- Modify: `package.json`
- Create: `tests/helpers/test-server.js`
- Create: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Add a failing test entry point**

Add a `test` script and, if needed, a dev dependency for request testing.

```json
{
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "test": "node --test"
  },
  "devDependencies": {
    "supertest": "^7.0.0"
  }
}
```

- [ ] **Step 2: Write the first failing API test**

Create a test that expects `POST /api/vocab/drafts/generate` to exist and return a structured JSON payload shape.

```js
test('POST /api/vocab/drafts/generate returns a draft shell', async () => {
  const response = await request(app)
    .post('/api/vocab/drafts/generate')
    .send({ word: 'mitigate', context: 'reading passage' });

  assert.equal(response.status, 200);
  assert.equal(response.body.ok, true);
  assert.equal(typeof response.body.data.id, 'number');
  assert.equal(response.body.data.word, 'mitigate');
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npm test -- --test-name-pattern="draft shell"`

Expected: FAIL because the app is not exported for testing and the route does not exist yet.

- [ ] **Step 4: Make the server importable without auto-listening**

Refactor `server.js` so app construction is reusable from tests, then expose a helper from `tests/helpers/test-server.js`.

```js
const app = createApp();
if (require.main === module) {
  app.listen(PORT, () => { ... });
}

module.exports = { createApp };
```

- [ ] **Step 5: Re-run the test to confirm the failure is now route-specific**

Run: `npm test -- --test-name-pattern="draft shell"`

Expected: FAIL with 404 or similar route-missing error, which confirms the test harness is valid.

- [ ] **Step 6: Commit**

```bash
git add package.json tests/helpers/test-server.js tests/api/vocab-drafts.test.js server.js
git commit -m "test: add api harness for vocabulary workflow"
```

If git is not initialized yet, skip the commit and note the skip in the working log.

### Task 2: Add SQLite Draft Persistence and Richer Word Fields

**Files:**
- Modify: `server.js`
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write failing schema-level behavior tests**

Add tests that assume:

- draft generation persists a draft row
- draft confirmation creates a word row with richer fields
- `GET /api/words` still works for older rows

```js
test('confirming a draft creates a word entry with IELTS fields', async () => {
  const generated = await request(app).post('/api/vocab/drafts/generate').send({ word: 'coherent' });
  const confirmed = await request(app).post(`/api/vocab/drafts/${generated.body.data.id}/confirm`).send({
    part_of_speech: 'adjective'
  });

  assert.equal(confirmed.status, 200);
  assert.equal(confirmed.body.data.word, 'coherent');
  assert.ok(confirmed.body.data.english_definition);
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- --test-name-pattern="draft|confirming"`

Expected: FAIL because neither the draft table nor the confirm route exists.

- [ ] **Step 3: Add the new database structures**

Update SQLite initialization in `server.js`.

```sql
CREATE TABLE IF NOT EXISTS vocab_drafts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL,
  context TEXT DEFAULT '',
  draft_payload TEXT NOT NULL,
  status TEXT DEFAULT 'pending',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
```

Add backward-safe columns to `words` if they do not exist yet:

- `part_of_speech`
- `ielts_usage`
- `register`
- `chinese_meaning`
- `english_definition`
- `example_sentence`
- `collocations`
- `synonyms`
- `notes`
- `source`
- `updated_at`

- [ ] **Step 4: Normalize words on read**

Implement a helper that maps both old and new rows into one response shape for the frontend.

```js
function serializeWord(row) {
  return {
    id: row.id,
    word: row.word,
    part_of_speech: row.part_of_speech || row.pos || '',
    english_definition: row.english_definition || row.def || '',
    example_sentence: row.example_sentence || row.ex || '',
    tags: safeJson(row.tags, []),
    ...
  };
}
```

- [ ] **Step 5: Run the targeted tests**

Run: `npm test -- --test-name-pattern="confirming|words"`

Expected: FAIL later in the route layer, not in schema setup.

- [ ] **Step 6: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: add vocabulary draft persistence schema"
```

### Task 3: Implement AI Draft Generation and Draft Routes

**Files:**
- Modify: `server.js`
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write failing route tests for generation, update, discard**

Add tests for:

- `POST /api/vocab/drafts/generate`
- `PUT /api/vocab/drafts/:id`
- `DELETE /api/vocab/drafts/:id`

Mock AI behavior in the tests so they do not depend on a live Anthropic key.

```js
test('PUT /api/vocab/drafts/:id updates editable draft fields', async () => {
  const generated = await createDraft('mitigate');
  const updated = await request(app)
    .put(`/api/vocab/drafts/${generated.id}`)
    .send({ register: 'formal', notes: 'Often useful in Task 2.' });

  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.register, 'formal');
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm test -- --test-name-pattern="updates editable draft|generate"`

Expected: FAIL because the routes and AI parsing contract are not implemented.

- [ ] **Step 3: Build a strict vocabulary-draft prompt and parser**

Implement a helper inside `server.js` or a small local helper module that asks the AI for JSON only.

```js
const system = 'You generate concise IELTS vocabulary entry drafts. Return valid JSON only.';
const userPrompt = {
  word,
  context,
  format: {
    part_of_speech: 'string',
    ielts_usage: 'string',
    register: 'string',
    chinese_meaning: 'string',
    english_definition: 'string',
    example_sentence: 'string',
    collocations: ['string'],
    synonyms: ['string'],
    notes: 'string'
  }
};
```

- [ ] **Step 4: Implement the draft routes**

Behavior:

- `generate` validates `word`, calls AI, stores `draft_payload`, returns normalized draft
- `PUT` updates editable fields within `draft_payload`
- `DELETE` marks the draft discarded or deletes it

- [ ] **Step 5: Add explicit error responses**

Handle:

- missing `ANTHROPIC_API_KEY`
- malformed AI JSON
- missing draft ID
- empty input word

Expected response shape:

```js
{ ok: false, error: 'Readable message' }
```

- [ ] **Step 6: Re-run route tests**

Run: `npm test -- --test-name-pattern="generate|updates editable draft|discard"`

Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: add vocabulary draft generation endpoints"
```

### Task 4: Implement Draft Confirmation and Rich Word Save Flow

**Files:**
- Modify: `server.js`
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write a failing confirm-flow test**

The test should verify:

- confirmed draft becomes a word row
- draft is no longer treated as pending
- response body matches the frontend word shape

```js
test('POST /api/vocab/drafts/:id/confirm persists the reviewed word', async () => {
  const generated = await createDraft('robust');
  const confirmed = await request(app)
    .post(`/api/vocab/drafts/${generated.id}/confirm`)
    .send({
      chinese_meaning: '强有力的',
      collocations: ['robust growth']
    });

  assert.equal(confirmed.status, 200);
  assert.deepEqual(confirmed.body.data.collocations, ['robust growth']);
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `npm test -- --test-name-pattern="persists the reviewed word"`

Expected: FAIL because confirmation logic does not yet exist.

- [ ] **Step 3: Implement confirmation logic**

Behavior:

- load draft by ID
- merge stored draft payload with user edits from request body
- write a new `words` row using the richer schema
- preserve `tags` as an empty array unless provided
- mark draft as `confirmed`

- [ ] **Step 4: Ensure `GET /api/words` returns the richer fields**

The normalized API response should include:

- `part_of_speech`
- `ielts_usage`
- `register`
- `chinese_meaning`
- `english_definition`
- `example_sentence`
- `collocations`
- `synonyms`
- `notes`
- `tags`

- [ ] **Step 5: Re-run the confirm tests**

Run: `npm test -- --test-name-pattern="confirm|words"`

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: confirm reviewed vocabulary drafts into words"
```

### Task 5: Rename Visible Product References from Verbly to Shuck

**Files:**
- Modify: `public/index.html`
- Modify: `server.js`
- Modify: `SETUP.md`
- Modify: `package.json`

- [ ] **Step 1: Write a rename checklist before touching strings**

Track visible references in:

- HTML `<title>`
- navbar logo
- empty-state and setup copy if needed
- startup logs
- package metadata and description
- setup instructions

- [ ] **Step 2: Run a reference search**

Run: `rg -n "Verbly|verbly" public/index.html server.js SETUP.md package.json`

Expected: list of current visible or product-level references to rename.

- [ ] **Step 3: Apply the rename conservatively**

Rules:

- rename visible product text everywhere in the app
- rename package metadata and setup copy
- keep stable API paths unless a rename materially improves clarity
- do not churn internal names that add no value

- [ ] **Step 4: Re-run the reference search**

Run: `rg -n "Verbly|verbly" public/index.html server.js SETUP.md package.json`

Expected: no remaining product-facing references, except any intentionally preserved low-risk internal artifacts documented in code comments or plan notes.

- [ ] **Step 5: Commit**

```bash
git add public/index.html server.js SETUP.md package.json
git commit -m "chore: rename visible product references to shuck"
```

### Task 6: Extend the Vocabulary Frontend Without Changing Site Style

**Files:**
- Modify: `public/index.html`
- Test: manual verification notes in plan execution log

- [ ] **Step 1: Add a failing manual acceptance checklist**

The UI is correct only if all are true:

- Vocabulary still looks like the same product
- Navigation and other modules still work
- There is a quick word input surface in the Vocabulary section
- Draft generation is visible before save
- Draft fields are editable
- Save creates a permanent word card

- [ ] **Step 2: Add same-style UI containers**

Inside the existing Vocabulary section, add:

- quick input card
- draft review card
- existing word grid below

Re-use existing classes such as `.card`, `.form-label`, `.btn`, and current theme variables before introducing any new CSS.

- [ ] **Step 3: Extend the client-side DB wrapper**

Add frontend methods:

```js
generateVocabDraft(word, context)
updateVocabDraft(id, payload)
confirmVocabDraft(id, payload)
deleteVocabDraft(id)
```

- [ ] **Step 4: Replace direct modal-first flow for new entries**

Keep the modal only if it still serves a clear secondary role. Prefer the main workflow to happen inline:

- type a word
- click generate
- review draft
- edit fields
- confirm save

- [ ] **Step 5: Update vocabulary card rendering for richer fields**

Front side should remain compact.

Recommended front-side content:

- word
- part of speech
- short Chinese meaning or one-line hint
- tags and actions

Recommended back-side content:

- english definition
- example sentence
- register
- top collocations or synonyms if available

- [ ] **Step 6: Handle loading and error states inline**

Add visible states for:

- generating draft
- failed generation
- empty draft state
- confirming save

- [ ] **Step 7: Perform manual verification**

Run:

```bash
npm install
npm start
```

Then verify in browser:

- generate a draft for a new word
- edit fields
- confirm save
- refresh page and confirm persistence
- flip saved card and verify richer content
- confirm other tabs still work

- [ ] **Step 8: Commit**

```bash
git add public/index.html
git commit -m "feat: add shuck vocabulary draft review workflow"
```

### Task 7: Final Verification and Cleanup

**Files:**
- Modify: `public/index.html` if small fixes are needed
- Modify: `server.js` if small fixes are needed
- Modify: `SETUP.md` if setup instructions changed during implementation
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Run the full automated test suite**

Run: `npm test`

Expected: PASS

- [ ] **Step 2: Run a focused product smoke test**

Run:

```bash
npm start
```

Verify:

- server starts with `Shuck` naming
- vocabulary generation works with valid API key
- vocabulary generation fails gracefully without API key
- word cards still render for seeded or older entries

- [ ] **Step 3: Remove dead UI and compatibility leftovers only if proven unused**

Examples:

- modal-only code paths that are no longer reachable
- stale copy that still says `Verbly`

Do not remove compatibility helpers needed for old rows.

- [ ] **Step 4: Update setup documentation if runtime requirements changed**

If tests introduce new install steps or if the vocabulary workflow needs any new local instruction, reflect that in `SETUP.md`.

- [ ] **Step 5: Final commit**

```bash
git add package.json server.js public/index.html SETUP.md tests/api/vocab-drafts.test.js tests/helpers/test-server.js
git commit -m "feat: ship shuck vocabulary workflow"
```

If git is still not initialized, document the skip clearly and leave the working tree clean.
