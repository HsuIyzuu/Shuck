# Shuck Vocabulary Input and Lexicon Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the Vocabulary module into `Input` and `Lexicon`, support grouped single-word draft review with multi-card confirmation, and add confirm-time pronunciation lookup with URL deduplication while preserving the existing Shuck visual style.

**Architecture:** Extend the existing Express + SQLite draft workflow instead of replacing it. Keep the current `server.js` and `public/index.html` foundations, but add grouped draft concepts, pronunciation persistence, and a two-view vocabulary UI that reuses the current styling language. Treat the old inline workflow as migration source material, not as the final page structure.

**Tech Stack:** Node.js, Express, SQLite via `better-sqlite3`, single-file frontend HTML/CSS/JS, OpenAI draft generation, Free Dictionary API (`dictionaryapi.dev`), `node:test`

---

## File Structure

### Existing files to modify

- `server.js`
  Responsibility: draft APIs, grouped confirmation, duplicate candidate lookup, pronunciation lookup integration, SQLite schema updates, and normalized word/pronunciation responses.
- `public/index.html`
  Responsibility: Vocabulary `Input` / `Lexicon` UI split, grouped draft review, Smart Paste + Manual Add flows, duplicate surfacing, pronunciation display, and preserving the current visual language.
- `tests/api/vocab-drafts.test.js`
  Responsibility: request-level regression coverage for grouped draft generation, unified confirmation, duplicate candidate behavior, and pronunciation lookup fallback/dedup behavior.
- `tests/helpers/test-server.js`
  Responsibility: app bootstrap for tests plus draft generator / pronunciation lookup injection so tests stay deterministic.
- `SETUP.md`
  Responsibility: environment variable documentation and any setup notes required by the confirm-time pronunciation lookup.
- `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`
  Responsibility: execution record once implementation begins.

### New files to create

- `tests/fixtures/smart-paste-sample.json`
  Responsibility: canonical Smart Paste JSON example used by tests and implementation reference.

### Optional file splits if current files become hard to reason about

- `src/vocab/pronunciations.js`
  Responsibility: normalize dictionary API responses, choose pronunciation by POS when possible, and deduplicate by normalized audio URL.
- `src/vocab/drafts.js`
  Responsibility: draft-card normalization, draft grouping, and duplicate-candidate shaping.

Do not create the optional split files unless `server.js` becomes difficult to maintain during implementation.

### Migration notes from the current implementation

- The current frontend already has a single-page inline draft flow with one active draft.
- The new implementation should replace that with `Input` and `Lexicon` views while reusing the existing vocabulary card styling and API wrapper style.
- Existing single-draft endpoints and storage should be extended to support grouped draft cards rather than discarded outright.
- Existing saved words must remain readable in Lexicon after the migration.

## Smart Paste Reference Shape

Use this concrete JSON contract during implementation planning and testing:

```json
{
  "word": "bank",
  "part_of_speech": "noun",
  "entries": [
    {
      "part_of_speech": "noun",
      "ielts_usage": "Useful in reading passages about finance.",
      "register": "neutral",
      "chinese_meaning": "银行",
      "english_definition": "A financial institution that keeps and lends money.",
      "example_sentence": "The bank approved her student loan.",
      "collocations": ["bank account", "bank loan"],
      "synonyms": ["financial institution"],
      "notes": "Financial sense, not river bank."
    },
    {
      "part_of_speech": "noun",
      "ielts_usage": "Useful in geography or environment passages.",
      "register": "neutral",
      "chinese_meaning": "河岸",
      "english_definition": "The land along the edge of a river.",
      "example_sentence": "They sat on the grassy bank beside the river.",
      "collocations": ["river bank"],
      "synonyms": ["shore"],
      "notes": "Physical-landform sense."
    }
  ]
}
```

Rules:

- The top-level `word` and `part_of_speech` must align with the entry bar inputs.
- `entries` must be a non-empty array.
- Each array item becomes one draft card.

## Task 1: Lock the New Request-Level Contract in Tests

**Files:**
- Modify: `tests/api/vocab-drafts.test.js`
- Modify: `tests/helpers/test-server.js`
- Create: `tests/fixtures/smart-paste-sample.json`

- [ ] **Step 1: Add a fixture for the Smart Paste contract**

Create `tests/fixtures/smart-paste-sample.json` using the canonical shape above so tests and implementation share one structured example.

- [ ] **Step 2: Write a failing grouped-draft generation test**

Add a test for `POST /api/vocab/drafts/generate` that sends one word plus a mock multi-entry source and expects grouped draft cards back.

```js
test('POST /api/vocab/drafts/generate returns multiple draft cards for one word', async () => {
  const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
    method: 'POST',
    body: JSON.stringify({
      word: 'bank',
      part_of_speech: 'noun',
      mode: 'smart_paste',
      smart_paste_payload: smartPasteFixture
    })
  });

  assert.equal(response.status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.word, 'bank');
  assert.equal(body.data.cards.length, 2);
  assert.equal(typeof body.data.entry_group_id, 'string');
});
```

- [ ] **Step 3: Write a failing Manual Add test**

Add a request-level test that submits `mode: 'manual_add'` and expects one draft card in the same grouped response shape.

- [ ] **Step 4: Write a failing required POS validation test**

Add a test showing the request fails cleanly when `part_of_speech` is missing and passes when it is `unknown/unsure`.

- [ ] **Step 5: Write a failing Smart Paste JSON validation test**

Add a test that sends malformed Smart Paste content and expects a readable validation error with no draft cards created.

- [ ] **Step 6: Run the targeted tests to confirm they fail**

Run: `npm test -- --test-name-pattern="multiple draft cards|manual add|required POS|Smart Paste"`
Expected: FAIL because the grouped contract and validation do not exist yet.

- [ ] **Step 7: Commit**

```bash
git add tests/api/vocab-drafts.test.js tests/helpers/test-server.js tests/fixtures/smart-paste-sample.json
git commit -m "test: define grouped draft request contract"
```

## Task 2: Extend SQLite for Draft Groups and Pronunciation Reuse

**Files:**
- Modify: `server.js`
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write failing schema behavior tests**

Add tests that assume:

- generated draft cards share one `entry_group_id`
- pronunciation data can be reused across multiple confirmed same-word entries
- existing `GET /api/words` still works for legacy rows without pronunciation data

- [ ] **Step 2: Run the targeted tests to confirm they fail**

Run: `npm test -- --test-name-pattern="entry_group_id|pronunciation|legacy rows"`
Expected: FAIL because the grouping and pronunciation structures do not exist yet.

- [ ] **Step 3: Add draft-group persistence**

Update SQLite initialization in `server.js` to add a grouping field for `vocab_drafts`.

Example direction:

```sql
ALTER TABLE vocab_drafts ADD COLUMN entry_group_id TEXT;
```

Use a backward-safe add-if-missing pattern matching the current schema upgrade style.

- [ ] **Step 4: Add pronunciation persistence**

Prefer a dedicated pronunciation table or equivalent reusable structure.

Example direction:

```sql
CREATE TABLE IF NOT EXISTS pronunciations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  word TEXT NOT NULL,
  part_of_speech TEXT DEFAULT '',
  phonetic_text TEXT DEFAULT '',
  audio_url TEXT NOT NULL UNIQUE,
  created_at TEXT DEFAULT (datetime('now'))
);
```

Add a reference from confirmed words to pronunciation data or a structurally equivalent reusable key.

- [ ] **Step 5: Normalize confirmed-word serialization**

Extend the current `serializeWord()` path so response bodies can expose pronunciation data when present without breaking legacy rows.

- [ ] **Step 6: Run targeted schema tests**

Run: `npm test -- --test-name-pattern="entry_group_id|pronunciation|legacy rows"`
Expected: FAIL later at the route or lookup layer, not in schema setup.

- [ ] **Step 7: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: add draft groups and pronunciation persistence"
```

## Task 3: Refactor Draft Generation Into a Grouped Card Flow

**Files:**
- Modify: `server.js`
- Modify: `tests/api/vocab-drafts.test.js`
- Modify: `tests/helpers/test-server.js`

- [ ] **Step 1: Write a failing generator-injection test**

Add a test that injects a mock generator returning multiple card payloads for one word and expects the response to keep them grouped.

- [ ] **Step 2: Write a failing single-word guard test**

Add a test that rejects Smart Paste or Manual Add payloads where card data does not match the entry-bar word.

- [ ] **Step 3: Run the targeted tests to confirm they fail**

Run: `npm test -- --test-name-pattern="grouped card flow|single-word guard"`
Expected: FAIL because grouped normalization and guards are not implemented.

- [ ] **Step 4: Refactor draft generation helpers**

Change the generation path so it can normalize both:

- AI/manual input that results in one card
- Smart Paste/manual input that results in multiple cards

The normalized server shape should resemble:

```js
{
  entry_group_id,
  word,
  part_of_speech,
  cards: [serializedDraftCard]
}
```

- [ ] **Step 5: Persist one row per draft card with the shared group ID**

Each card should remain individually editable and individually discardable.

- [ ] **Step 6: Support both `smart_paste` and `manual_add` modes**

Implementation must validate mode-specific payloads but return the same grouped response shape.

- [ ] **Step 7: Re-run generation tests**

Run: `npm test -- --test-name-pattern="multiple draft cards|manual add|grouped card flow|single-word guard"`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js tests/helpers/test-server.js
git commit -m "feat: support grouped vocabulary draft cards"
```

## Task 4: Add Duplicate Candidate Surfacing Without Hard Blocking

**Files:**
- Modify: `server.js`
- Modify: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write a failing duplicate-candidate test**

Add a test that seeds an existing word with the same normalized word and POS, generates a new draft, and expects duplicate candidate data in the response.

- [ ] **Step 2: Write a failing different-POS test**

Add a test showing same word but different POS is returned as related rather than direct duplicate.

- [ ] **Step 3: Write a failing non-blocking behavior test**

Add a test confirming draft generation still succeeds if duplicate lookup errors or returns no candidates.

- [ ] **Step 4: Run targeted tests to confirm they fail**

Run: `npm test -- --test-name-pattern="duplicate candidate|different POS|non-blocking"`
Expected: FAIL because duplicate surfacing does not exist yet.

- [ ] **Step 5: Implement normalized candidate lookup**

Add a server-side helper that:

- normalizes word text
- compares against existing saved entries
- tags same-word/same-POS as duplicate candidates
- tags same-word/different-POS as related entries

- [ ] **Step 6: Include duplicate candidate data in the grouped draft response**

Do not reject generation because of candidates. Return advisory metadata only.

- [ ] **Step 7: Re-run duplicate tests**

Run: `npm test -- --test-name-pattern="duplicate candidate|different POS|non-blocking"`
Expected: PASS

- [ ] **Step 8: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: surface duplicate candidates in draft review"
```

## Task 5: Add Confirm-Time Pronunciation Lookup and URL Deduplication

**Files:**
- Modify: `server.js`
- Modify: `tests/api/vocab-drafts.test.js`
- Modify: `tests/helpers/test-server.js`
- Modify: `SETUP.md`

- [ ] **Step 1: Inject a pronunciation lookup dependency into the app factory**

Update `createApp()` so tests can provide a fake dictionary lookup and avoid live network calls.

- [ ] **Step 2: Write a failing unified-confirm test**

Add a test for `POST /api/vocab/drafts/confirm` that submits multiple selected draft IDs and expects multiple saved words back.

```js
test('POST /api/vocab/drafts/confirm saves selected cards and reuses pronunciation audio', async () => {
  const confirmResponse = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
    method: 'POST',
    body: JSON.stringify({ draft_ids: [id1, id2] })
  });

  assert.equal(confirmResponse.response.status, 200);
  assert.equal(confirmResponse.body.data.words.length, 2);
  assert.equal(confirmResponse.body.data.words[0].pronunciation.audio_url, sharedUrl);
  assert.equal(confirmResponse.body.data.words[1].pronunciation.audio_url, sharedUrl);
});
```

- [ ] **Step 3: Write a failing POS-preference test**

Add a test showing the confirmation path prefers POS-aligned pronunciation data when the lookup result includes it.

- [ ] **Step 4: Write a failing graceful-fallback test**

Add a test showing confirmation still succeeds when lookup returns no audio or throws an error.

- [ ] **Step 5: Run targeted tests to confirm they fail**

Run: `npm test -- --test-name-pattern="reuses pronunciation audio|POS-aligned pronunciation|graceful fallback"`
Expected: FAIL because grouped confirm and pronunciation lookup are not implemented.

- [ ] **Step 6: Implement dictionary lookup normalization**

Normalize Free Dictionary API responses into:

```js
{
  phonetic_text: string,
  audio_url: string,
  part_of_speech: string
}
```

Prefer POS-matching when possible, otherwise share one result for the confirmed same-word cards.

- [ ] **Step 7: Implement URL-based pronunciation reuse**

Before creating a new pronunciation resource, normalize the returned audio URL and look for an existing record with the same URL.

- [ ] **Step 8: Replace per-draft confirm with grouped confirm**

Support one request that:

- accepts selected draft IDs
- loads all cards in one group
- fetches pronunciation once per word
- saves selected cards as separate words
- leaves deselected cards untouched

Keep compatibility in mind for any still-used single-draft frontend paths during the migration, but move the main flow to grouped confirm.

- [ ] **Step 9: Document pronunciation lookup behavior**

Update `SETUP.md` with any necessary note that pronunciation lookup depends on external dictionary availability, not OpenAI.

- [ ] **Step 10: Re-run grouped confirm tests**

Run: `npm test -- --test-name-pattern="reuses pronunciation audio|POS-aligned pronunciation|graceful fallback|confirm"`
Expected: PASS

- [ ] **Step 11: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js tests/helpers/test-server.js SETUP.md
git commit -m "feat: confirm grouped drafts with pronunciation lookup"
```

## Task 6: Rebuild the Vocabulary Frontend as Input and Lexicon

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write a manual acceptance checklist before touching UI**

The UI is correct only if all are true:

- Vocabulary still looks like the same product
- The module now exposes `Input` and `Lexicon` as same-level views
- `Input` has `word`, required POS, Smart Paste, and Manual Add controls
- `Draft Review` can display multiple cards for one word
- cards are selected by default and can be deselected
- duplicate candidates appear without blocking review
- `Lexicon` still supports search and tag filtering

- [ ] **Step 2: Add the Input/Lexicon view shell using existing visual language**

Reuse the current card, button, and section rhythm rather than introducing a new design direction.

- [ ] **Step 3: Replace the single active draft state with grouped draft state**

Track:

- active input mode
- entry bar values
- current `entry_group_id`
- draft card array
- selected draft IDs
- duplicate candidate data

- [ ] **Step 4: Add the Smart Paste panel**

Render:

- a system prompt template card
- a JSON textarea
- field-level validation feedback
- a parse action wired to the grouped generate API

- [ ] **Step 5: Convert Manual Add into the shared-review model**

Manual Add should create grouped draft cards using the same underlying review structure instead of opening a legacy permanent-save modal.

- [ ] **Step 6: Render grouped Draft Review cards**

Each card should support:

- selected/deselected state
- editable draft fields
- tag editing
- discard action if needed

- [ ] **Step 7: Add the duplicate candidate summary block**

Show related/possible-duplicate entries above the review cards with lightweight summaries.

- [ ] **Step 8: Add unified confirm behavior**

The confirm action should submit only selected draft IDs, show loading state, and then refresh Lexicon results.

- [ ] **Step 9: Update Lexicon rendering**

Keep confirmed entries as independent cards, preserve search and tag filtering, and add pronunciation display where available.

- [ ] **Step 10: Remove or demote obsolete single-draft flow code**

Delete dead paths that only exist for the old inline single-draft UI once the grouped flow fully replaces them.

- [ ] **Step 11: Commit**

```bash
git add public/index.html
git commit -m "feat: split vocabulary ui into input and lexicon"
```

## Task 7: Verify End-to-End Behavior and Clean Up Migration Edges

**Files:**
- Modify: `public/index.html`
- Modify: `server.js`
- Modify: `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`

- [ ] **Step 1: Run the full automated test suite**

Run: `npm test`
Expected: PASS with all request-level vocabulary tests green.

- [ ] **Step 2: Start the app with the supported local Node version**

Run:

```bash
source ~/.nvm/nvm.sh && nvm use 20 && npm start
```

Expected: server starts cleanly and serves the Shuck app.

- [ ] **Step 3: Perform manual Input flow verification**

Verify:

- required POS can be satisfied with `unknown/unsure`
- Smart Paste parses the canonical JSON shape
- Manual Add reaches the same review surface
- multiple cards appear for one word
- deselecting cards changes what gets confirmed

- [ ] **Step 4: Perform manual duplicate and pronunciation verification**

Verify:

- same word / same POS surfaces duplicate candidates
- same word / different POS is treated as related
- confirmation succeeds when pronunciation is missing
- pronunciation appears when dictionary lookup succeeds

- [ ] **Step 5: Perform manual Lexicon verification**

Verify:

- search still works
- tag filters still work
- entries remain independent cards
- same-word entries coexist without forced grouping

- [ ] **Step 6: Remove leftover migration artifacts if found**

Clean up obsolete single-draft helper code only if it is no longer used by the new flow.

- [ ] **Step 7: Update the execution log**

Record:

- grouped draft migration milestones
- pronunciation lookup integration
- test results
- any follow-up risks or deferred work

- [ ] **Step 8: Commit**

```bash
git add public/index.html server.js docs/superpowers/logs/2026-03-21-shuck-execution-log.md
git commit -m "chore: finalize vocabulary input and lexicon migration"
```
