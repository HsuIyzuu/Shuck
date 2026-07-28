# IELTS Active Vocabulary Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import the approved 3,856-card IELTS vocabulary corpus into local SQLite and Sites D1, replace the three legacy category dots with mutually exclusive A/B/C levels, preserve Mastered, and render richer content on an auto-growing card back.

**Architecture:** A deterministic repository artifact is generated from the workbook's first sheet plus a seven-card retention artifact. Local SQLite and Sites D1 consume the same corpus through separate transactional adapters, while both APIs share the same level, search, cursor-pagination, and statistics contract. Sites D1 remains authoritative for live study progress; deployment uses staging migrations and one guarded atomic apply phase.

**Tech Stack:** Node.js 20/CommonJS, Express, better-sqlite3, vanilla HTML/CSS/JavaScript, Node test runner, Node.js 24/ES modules, Cloudflare D1, Drizzle SQL migrations, Vinext/Sites.

---

## Scope and file map

### New source files

- `lib/vocabulary-artifact.js` — deterministic row normalization, level/list validation, source-key generation, and artifact validation.
- `lib/vocabulary-cursor.js` — Express cursor encoding/decoding and normalized query handling.
- `scripts/build-ielts-vocabulary-artifact.mjs` — converts artifact-tool worksheet values into the committed workbook artifact.
- `scripts/import-ielts-vocabulary.js` — WAL-safe backup, schema migration, local reconciliation, transactional import, and verification report.
- `scripts/generate-sites-vocabulary-migrations.js` — emits staging batches and the guarded final D1 apply migration.
- `data/ielts-active-vocabulary.v1.json` — deterministic 3,849-row workbook artifact.
- `data/vocabulary-retention.v1.json` — deterministic two-word/five-sense retention artifact without progress data.
- `tests/fixtures/ielts-vocabulary-rows.json` — small normalization fixture.
- `tests/fixtures/ielts-vocabulary-artifact.expected.json` — byte-for-byte golden artifact for the small fixture.
- `tests/vocabulary/vocabulary-artifact.test.js` — artifact parsing, validation, and determinism.
- `tests/vocabulary/vocabulary-import.test.js` — local merge, backup, rollback, legacy tags, counts, and idempotency.
- `tests/api/words-query.test.js` — local level/mastery/search/pagination contract.
- `tests/browser/vocabulary-browser-check.mjs` — explicitly invoked runtime pagination, responsive overflow, and card-geometry assertions; its name intentionally stays outside Node's default test discovery.
- `sites/lib/vocabulary-query.js` — Worker cursor, level, and search query helpers.
- `sites/verification/vocabulary-api.mjs` — D1 API contract tests.
- `sites/verification/vocabulary-migrations.mjs` — staging, guard, cleanup, atomicity, and repeatability tests.
- `sites/drizzle/0001_ielts_vocabulary_schema.sql` — live schema and staging schema.
- `sites/drizzle/0002_...sql` onward — generated staging batches and final apply migration.
- `sites/db/vocabulary-reconciliation.v1.json` — sanitized production identity manifest generated immediately before final implementation commit.

### Existing files to modify

- `package.json` — artifact, import, local verification, and migration-generation scripts.
- `server.js` — new columns, serializer, level validation, paginated query contract, stats endpoint, and level-aware create/update/draft confirmation.
- `public/index.html` — A/B/C/Mastered controls, server-side search/filter pagination, richer conditional card back, and non-stretching grid.
- `tests/api/vocab-drafts.test.js` — default-C and explicit-level draft coverage.
- `tests/frontend/api-base.test.js` — tag replacement, pagination, conditional sections, and layout contracts.
- `sites/db/schema.ts` — Drizzle representation of the new word columns and source-key index.
- `sites/lib/shuck-api.js` — Worker equivalent of local words API and draft behavior.
- `sites/package.json` — include new verification files in `npm test`.
- `sites/verification/rendered-html.mjs` — packaged migration and frontend contract coverage.
- `sites/build/sites-vite-plugin.ts` — only if verification proves migration ordering/packaging needs an explicit sorted copy check.

### Runtime state, never committed

- `shuck.db` and WAL/SHM files.
- Timestamped local SQLite backup and restore-smoke-test copy.
- Raw production `/api/words` preflight export.
- Sites deployment archive.

## Required skills during execution

- Use @superpowers:test-driven-development for Tasks 1–9.
- Use @spreadsheets:Spreadsheets when extracting the workbook with `@oai/artifact-tool`.
- Use @sites:sites-building for Sites source validation and packaging.
- Use @sites:sites-hosting for saving and deploying the pushed commit.
- Use @superpowers:verification-before-completion before every completion claim.
- Use @superpowers:finishing-a-development-branch after production verification.

### Task 1: Lock the artifact contract with failing tests

**Files:**
- Create: `tests/fixtures/ielts-vocabulary-rows.json`
- Create: `tests/vocabulary/vocabulary-artifact.test.js`
- Create: `lib/vocabulary-artifact.js`

- [ ] **Step 1: Create a representative raw-row fixture**

Include one rich A row, one partially populated B row, one sparse C row, an
invalid level, whitespace, empty semicolon segments, and a duplicate normalized
word:

```json
[
  {
    "Word": " mitigate ",
    "Level": "a",
    "Topic": "General Recognition",
    "Core Meaning": "减轻，缓和",
    "Collocations": "mitigate risk; mitigate the impact;;",
    "Sentence Pattern": "",
    "IELTS Example": "Green spaces can mitigate urban heat.",
    "Synonyms / Related Words": "",
    "Learning Action": "背3个搭配",
    "Notes": ""
  },
  {
    "Word": "abbreviation",
    "Level": "C",
    "Topic": "Language",
    "Core Meaning": "缩写",
    "Collocations": "",
    "Sentence Pattern": "",
    "IELTS Example": "",
    "Synonyms / Related Words": "",
    "Learning Action": "",
    "Notes": ""
  }
]
```

- [ ] **Step 2: Write failing normalization tests**

Test that:

```js
const {
  normalizeWorkbookRows,
  validateArtifact,
  stableStringifyArtifact,
} = require("../../lib/vocabulary-artifact");

assert.equal(result.entries[0].word, "mitigate");
assert.equal(result.entries[0].level, "A");
assert.deepEqual(result.entries[0].collocations, [
  "mitigate risk",
  "mitigate the impact",
]);
assert.equal(result.entries[0].source_key, "ielts-active:mitigate");
assert.equal(result.normalized_key_algorithm_version, 1);
assert.throws(() => normalizeWorkbookRows(invalidRows), /level/i);
assert.throws(() => normalizeWorkbookRows(duplicateRows), /duplicate/i);
assert.equal(
  stableStringifyArtifact(result),
  fs.readFileSync(expectedArtifactPath, "utf8"),
);
```

- [ ] **Step 3: Run the test and verify RED**

Run:

```bash
node --test tests/vocabulary/vocabulary-artifact.test.js
```

Expected: FAIL because `lib/vocabulary-artifact.js` does not exist.

- [ ] **Step 4: Implement the minimal artifact module**

Export:

```js
const LEVELS = new Set(["A", "B", "C"]);

function normalizeWord(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function splitSemicolonList(value) {
  return String(value || "")
    .split(";")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeWorkbookRows(rows, metadata) {
  const seen = new Set();
  const entries = rows.map((row, index) => {
    const word = normalizeWord(row.Word);
    const normalizedWord = word.toLocaleLowerCase("en");
    const level = String(row.Level || "").trim().toUpperCase();
    if (!word) throw new Error(`Row ${index + 1}: word is required`);
    if (!LEVELS.has(level)) throw new Error(`Row ${index + 1}: invalid level`);
    if (seen.has(normalizedWord)) throw new Error(`Duplicate word: ${word}`);
    seen.add(normalizedWord);
    return {
      source_key: `ielts-active:${normalizedWord}`,
      word,
      level,
      topic: String(row.Topic || "").trim(),
      chinese_meaning: String(row["Core Meaning"] || "").trim(),
      collocations: splitSemicolonList(row.Collocations),
      sentence_pattern: String(row["Sentence Pattern"] || "").trim(),
      example_sentence: String(row["IELTS Example"] || "").trim(),
      synonyms: splitSemicolonList(row["Synonyms / Related Words"]),
      learning_action: String(row["Learning Action"] || "").trim(),
      notes: String(row.Notes || "").trim(),
      source: "ielts-active-vocabulary-database",
    };
  });
  return {
    schema_version: 1,
    normalized_key_algorithm_version: 1,
    ...metadata,
    entries,
  };
}
```

Implement recursive stable-key serialization and artifact validation for exact
schema version, normalized-key algorithm version, workbook SHA-256, worksheet
name, row count, and level counts. Do not include a generation timestamp.

Commit the expected fixture artifact at
`tests/fixtures/ielts-vocabulary-artifact.expected.json`. Regenerate from the
raw fixture into a temporary path and compare exact bytes to this golden file.

- [ ] **Step 5: Run tests and verify GREEN**

Run:

```bash
node --test tests/vocabulary/vocabulary-artifact.test.js
```

Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add lib/vocabulary-artifact.js tests/fixtures/ielts-vocabulary-rows.json tests/fixtures/ielts-vocabulary-artifact.expected.json tests/vocabulary/vocabulary-artifact.test.js
git commit -m "test: define vocabulary artifact contract"
```

### Task 2: Generate and validate the full corpus artifacts

**Files:**
- Create: `scripts/build-ielts-vocabulary-artifact.mjs`
- Create: `data/ielts-active-vocabulary.v1.json`
- Create: `data/vocabulary-retention.v1.json`
- Modify: `package.json`
- Test: `tests/vocabulary/vocabulary-artifact.test.js`

- [ ] **Step 1: Add a failing full-artifact validation test**

Assert:

```js
assert.equal(workbookArtifact.entries.length, 3849);
assert.deepEqual(countLevels(workbookArtifact.entries), {
  A: 623,
  B: 626,
  C: 2600,
});
assert.equal(retentionArtifact.entries.length, 7);
assert.equal(
  [...workbookArtifact.entries, ...retentionArtifact.entries].length,
  3856,
);
```

Also assert that the retention artifact contains `eloquent`, `pervasive`, and
five additional deterministic `strike` source keys and contains no `tags`,
`mastered`, pronunciation ID, or timestamps.

- [ ] **Step 2: Run the test and verify RED**

Run:

```bash
node --test tests/vocabulary/vocabulary-artifact.test.js
```

Expected: FAIL because the full artifacts do not exist.

- [ ] **Step 3: Build the workbook artifact with `@oai/artifact-tool`**

The extraction script must:

1. load the workbook from the supplied absolute path;
2. select worksheet `Vocabulary Database`;
3. locate the header row whose first cell is `Word`;
4. map the first ten columns to header-keyed row objects;
5. call `normalizeWorkbookRows`;
6. calculate the workbook SHA-256;
7. write stable JSON only when `--output` is supplied.

Use `codex_app.load_workspace_dependencies` to obtain the bundled Node and
`node_modules` paths. In a temporary task directory, copy the generator and
`lib/vocabulary-artifact.js` while preserving their `scripts/` and `lib/`
relative paths, then create a top-level `node_modules` symlink to that exact
dependency directory. Invoke the staged copy with the bundled Node:

```bash
/Users/hsuiyzuu/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node \
  "<temporary task directory>/scripts/build-ielts-vocabulary-artifact.mjs" \
  --input "/Users/hsuiyzuu/Documents/Codex/2026-07-28/prompt-codex-xlsx-markdown-task-build/outputs/IELTS_Active_Vocabulary_Database.xlsx" \
  --output /Users/hsuiyzuu/Code/Shuck/.worktrees/ielts-vocab-import/data/ielts-active-vocabulary.v1.json
```

The script resolves `@oai/artifact-tool` through the temporary-directory
`node_modules` symlink; do not use `NODE_PATH` and do not add an unrelated
spreadsheet parser.

- [ ] **Step 4: Generate the retention artifact from approved local records**

Read the two unmatched words and six `strike` senses from local SQLite, then
write only:

```js
{
  schema_version: 1,
  entries: [
    // eloquent C, pervasive C, and five non-primary strike senses
  ]
}
```

Each retention key is a stable SHA-256-derived key based on normalized word,
part of speech, meaning, definition, and example—not the local numeric ID.
Select one `strike` sense as the workbook-adopted primary and exclude it from
the seven-card retention artifact.

- [ ] **Step 5: Add package scripts**

```json
{
  "scripts": {
    "vocab:artifact": "node scripts/build-ielts-vocabulary-artifact.mjs",
    "vocab:validate": "node --test tests/vocabulary/vocabulary-artifact.test.js"
  }
}
```

- [ ] **Step 6: Run deterministic and count verification**

Regenerate the representative fixture and the full workbook twice, then compare:

```bash
cmp /tmp/ielts-vocab-fixture.json tests/fixtures/ielts-vocabulary-artifact.expected.json
cmp /tmp/ielts-vocab-a.json /tmp/ielts-vocab-b.json
npm run vocab:validate
```

Expected: both `cmp` commands exit 0; tests pass with all required metadata,
3,849 workbook rows, seven retention rows, and the approved level counts.

- [ ] **Step 7: Commit**

```bash
git add package.json scripts/build-ielts-vocabulary-artifact.mjs data tests/vocabulary/vocabulary-artifact.test.js
git commit -m "feat: add deterministic IELTS vocabulary corpus"
```

### Task 3: Implement the local transactional importer in short TDD cycles

**Files:**
- Create: `scripts/import-ielts-vocabulary.js`
- Create: `tests/vocabulary/vocabulary-import.test.js`
- Modify: `package.json`

- [ ] **Step 1: Write the failing schema and clean-insert tests**

Against temporary databases, assert that the five columns/index are created and
a clean import produces 3,856 rows with levels 623/626/2,607.

- [ ] **Step 2: Run the schema/insert tests and verify RED**

Run:

```bash
node --test --test-name-pattern="schema|clean import" tests/vocabulary/vocabulary-import.test.js
```

Expected: FAIL because the importer module is absent.

- [ ] **Step 3: Implement only schema creation and clean inserts**

Add columns within the import transaction:

```sql
ALTER TABLE words ADD COLUMN level TEXT;
ALTER TABLE words ADD COLUMN topic TEXT;
ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
ALTER TABLE words ADD COLUMN learning_action TEXT;
ALTER TABLE words ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS words_source_key_unique
ON words(source_key) WHERE source_key IS NOT NULL;
```

Use `PRAGMA table_info(words)` to make each change conditional.

For a newly inserted workbook card, populate:

```js
{
  word: imported.word,
  pos: "",
  hint: imported.chinese_meaning,
  def: "",
  ex: imported.example_sentence,
  tags: [],
  part_of_speech: "",
  ielts_usage: "",
  register: "",
  chinese_meaning: imported.chinese_meaning,
  english_definition: "",
  example_sentence: imported.example_sentence,
  collocations: imported.collocations,
  synonyms: imported.synonyms,
  notes: imported.notes,
  source: imported.source,
  pronunciation_id: null,
  level: imported.level,
  topic: imported.topic,
  sentence_pattern: imported.sentence_pattern,
  learning_action: imported.learning_action,
  source_key: imported.source_key,
};
```

- [ ] **Step 4: Run the schema/insert tests and verify GREEN**

```bash
node --test --test-name-pattern="schema|clean import" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 5: Write failing normal-merge preservation tests**

For an existing unambiguous row, assert:

- nonblank workbook fields update their exact importer-owned destinations;
- `chinese_meaning` updates together with compatibility `hint`;
- `example_sentence` updates together with compatibility `ex`;
- blank workbook fields preserve nonblank existing values;
- `pos`, `part_of_speech`, `def`, `english_definition`, `ielts_usage`, and
  `register` are preserved because the workbook does not own them;
- `pronunciation_id`, `added`, and existing `mastered` are preserved;
- only `pronunciation`, `meaning`, and `memory` are removed from tags;
- `custom` and other unrelated tags survive.

- [ ] **Step 6: Run the merge tests and verify RED**

```bash
node --test --test-name-pattern="merge|blank|mastered|legacy tags|pronunciation|timestamp" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 7: Implement the exact normal-update whitelist**

```js
const WORKBOOK_TEXT_TARGETS = {
  topic: "topic",
  chinese_meaning: "chinese_meaning",
  example_sentence: "example_sentence",
  sentence_pattern: "sentence_pattern",
  learning_action: "learning_action",
  notes: "notes",
};
```

Update a target only when the imported value is nonblank. When
`chinese_meaning` updates, set both `chinese_meaning` and `hint`; when
`example_sentence` updates, set both `example_sentence` and `ex`. Replace
collocations/synonyms only when the imported arrays are nonempty. Always set
`level`, `source`, and `source_key`. Clean only the three legacy tag strings.
Never write `pronunciation_id` or `added`.

- [ ] **Step 8: Run the merge tests and verify GREEN**

```bash
node --test --test-name-pattern="merge|blank|mastered|legacy tags|pronunciation|timestamp" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 9: Write failing six-sense and ambiguity tests**

Assert that:

- the approved primary `strike` content fingerprint receives
  `ielts-active:strike`;
- the other five exact fingerprints receive their five retention source keys;
- all six retain POS, meaning, definition, example, pronunciation, tags other
  than legacy cleanup, and timestamps;
- all six become C and receive workbook Topic/Source;
- no seventh `strike` is inserted;
- any different unresolved multi-row word aborts before mutation.

- [ ] **Step 10: Run the sense-reconciliation tests and verify RED**

```bash
node --test --test-name-pattern="strike|ambiguous" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 11: Implement fingerprint-key reconciliation**

Build the same stable fingerprint used by the retention artifact from normalized
word, part of speech, meaning, definition, and example. Require a one-to-one
match for the approved six fingerprints. Apply level/topic/source plus the
assigned source key; do not apply workbook meaning/example/list fields to the
multi-sense group.

- [ ] **Step 12: Run the sense tests and verify GREEN**

```bash
node --test --test-name-pattern="strike|ambiguous" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 13: Write failing backup, rollback, and idempotency tests**

Cover:

- checkpoint busy/failure aborts before backup;
- backup is restored into a separate temporary DB;
- restored copy passes `integrity_check` and representative row counts;
- invalid artifact or ambiguous reconciliation rolls back schema/content;
- second full import produces zero row growth and unchanged preserved fields.

- [ ] **Step 14: Run backup/rollback tests and verify RED**

```bash
node --test --test-name-pattern="backup|restore|rollback|idempotent" tests/vocabulary/vocabulary-import.test.js
```

- [ ] **Step 15: Implement WAL-safe backup and a real restore smoke test**

Expose:

```js
async function createVerifiedBackup(db, sourcePath, backupPath) {
  const [{ busy }] = db.pragma("wal_checkpoint(FULL)");
  if (busy !== 0) throw new Error("WAL checkpoint is busy");
  await db.backup(backupPath);
  const backup = new Database(backupPath, { readonly: true });
  const restorePath = `${backupPath}.restore-smoke.db`;
  await backup.backup(restorePath);
  backup.close();
  const restored = new Database(restorePath, { readonly: true });
  const integrity = restored.pragma("integrity_check", { simple: true });
  if (integrity !== "ok") throw new Error("Restored backup integrity check failed");
  restored.prepare("SELECT COUNT(*) FROM words").get();
  restored.close();
  return { backupPath, restorePath };
}
```

The CLI requires explicit `--db`, writes a timestamped backup beside the DB or
under an explicit `--backup-dir`, validates artifacts before backup, verifies
the restored copy, then runs the schema and data transaction.

- [ ] **Step 16: Implement dry-run and JSON report support**

`--dry-run` performs validation/reconciliation and prints:

```json
{
  "existing_rows": 9,
  "inserted_rows": 3847,
  "updated_rows": 9,
  "final_rows": 3856,
  "levels": {"A": 623, "B": 626, "C": 2607},
  "ambiguous": []
}
```

It must not create a backup or mutate the DB.

- [ ] **Step 17: Add package scripts and run the complete importer suite**

```json
{
  "scripts": {
    "vocab:import:dry": "node scripts/import-ielts-vocabulary.js --dry-run",
    "vocab:import": "node scripts/import-ielts-vocabulary.js"
  }
}
```

Run:

```bash
node --test tests/vocabulary/vocabulary-import.test.js
node scripts/import-ielts-vocabulary.js --db ./shuck.db --dry-run
```

Expected: tests pass; dry run reports 3,856 final rows and no mutation.

- [ ] **Step 18: Capture the pre-change front-card baseline**

This must happen now, before Task 4 changes the `/api/words` response envelope.
Start the still-legacy frontend/server against a fixed three-card fixture
database. At desktop 1440×1000 and mobile 390×844:

- save full front-card screenshots under a non-committed task work directory;
- record the three unflipped cards' x/y/width/height plus computed padding,
  font sizes, element order, and footer position into
  `vocabulary-front-baseline.json`;
- record the exact fixture database path, fixture words, and viewport sizes.

- [ ] **Step 19: Commit**

```bash
git add package.json scripts/import-ielts-vocabulary.js tests/vocabulary/vocabulary-import.test.js
git commit -m "feat: add transactional local vocabulary importer"
```

### Task 4: Define the local words query/API contract in short TDD cycles

**Files:**
- Create: `lib/vocabulary-cursor.js`
- Create: `tests/api/words-query.test.js`
- Modify: `server.js`

- [ ] **Step 1: Write failing serialization and level-mutation tests**

Cover:

```text
POST /api/words without level -> level C
POST /api/words with level X -> 400
PUT /api/words/:id level B -> replaces level atomically
PUT /api/words/:id level null -> 400
draft confirmation without level -> level C
```

- [ ] **Step 2: Run level tests and verify RED**

```bash
node --test --test-name-pattern="level|default C" tests/api/words-query.test.js tests/api/vocab-drafts.test.js
```

Expected: FAIL because the API lacks level fields.

- [ ] **Step 3: Implement serializer/create/update/draft level behavior**

Add new columns to `WORD_RICH_COLUMNS`, serialize:

```js
level: normalizeLevel(row.level || "C"),
topic: row.topic || "",
sentence_pattern: row.sentence_pattern || "",
learning_action: row.learning_action || "",
source_key: row.source_key || null,
```

Add `level` to draft fields, default confirmed/manual words to C, and reject
invalid levels before SQL writes.

- [ ] **Step 4: Run level tests and verify GREEN**

```bash
node --test --test-name-pattern="level|default C" tests/api/words-query.test.js tests/api/vocab-drafts.test.js
```

- [ ] **Step 5: Write failing filter/search tests**

Cover level, Mastered, combined level+Mastered+search, every approved search
field, and legacy `?tag=mastered` compatibility.

- [ ] **Step 6: Run filter/search tests and verify RED**

```bash
node --test --test-name-pattern="filter|search|legacy tag" tests/api/words-query.test.js
```

- [ ] **Step 7: Implement parameterized SQL filters**

Filter `level` directly; filter Mastered with `json_each(words.tags)`; normalize
`q` by trimming/collapsing whitespace and lowercasing; search word, Chinese
meaning, English definition, notes, topic, sentence pattern, learning action,
collocations, and synonyms. Treat `?tag=mastered` as
`?mastered=true`; reject other legacy tag values.

- [ ] **Step 8: Run filter/search tests and verify GREEN**

```bash
node --test --test-name-pattern="filter|search|legacy tag" tests/api/words-query.test.js
```

- [ ] **Step 9: Write failing limit/cursor continuity tests**

Cover:

```text
default limit = 60
limit maximum = 100
limit 0, negative, non-integer, or >100 -> 400
page 1 then page 2 has no duplicate or skipped (lower(word), id) tuple
same normalized query with superficial whitespace/case can reuse cursor
changed level/mastered/normalized search rejects cursor with 400
end page returns next_cursor null
```

- [ ] **Step 10: Run pagination tests and verify RED**

```bash
node --test --test-name-pattern="limit|cursor|page" tests/api/words-query.test.js
```

- [ ] **Step 11: Implement opaque cursor helpers**

`lib/vocabulary-cursor.js` exports:

```js
function queryFingerprint({ level, mastered, q }) {
  return createHash("sha256")
    .update(JSON.stringify({ level, mastered, q }))
    .digest("base64url")
    .slice(0, 16);
}

function encodeCursor({ normalizedWord, id, fingerprint }) {
  return Buffer.from(JSON.stringify({ normalizedWord, id, fingerprint }))
    .toString("base64url");
}
```

`decodeCursor` validates the shape and exact query fingerprint.

- [ ] **Step 12: Implement the complete keyset predicate**

Build parameterized SQL only. Use:

```sql
AND (
  lower(words.word) > ?
  OR (lower(words.word) = ? AND words.id > ?)
)
ORDER BY lower(words.word) ASC, words.id ASC
LIMIT ?
```

Apply the keyset clause only when a cursor is present. Bind the decoded
`normalizedWord` twice and decoded `id` once. Parse `limit`, default to 60,
reject invalid values, cap the contract at 100, fetch `limit + 1`, and return:

```js
ok(res, {
  items: rows.slice(0, limit).map(serializeWord),
  next_cursor: hasMore ? encodeCursor(lastRow) : null,
});
```

- [ ] **Step 13: Run pagination tests and verify GREEN**

```bash
node --test --test-name-pattern="limit|cursor|page" tests/api/words-query.test.js
```

- [ ] **Step 14: Write the failing statistics test**

Assert live totals, per-level counts, and Mastered count.

- [ ] **Step 15: Run the statistics test and verify RED**

```bash
node --test --test-name-pattern="stats" tests/api/words-query.test.js
```

- [ ] **Step 16: Add `/api/words/stats`**

Return:

```json
{
  "total": 3856,
  "levels": {"A": 623, "B": 626, "C": 2607},
  "mastered": 0
}
```

Counts must be computed from the active DB, not hard-coded.

- [ ] **Step 17: Run statistics and regression tests**

```bash
node --test tests/api/words-query.test.js tests/api/vocab-drafts.test.js
npm test
```

Expected: all tests pass.

- [ ] **Step 18: Commit**

```bash
git add lib/vocabulary-cursor.js server.js tests/api/words-query.test.js tests/api/vocab-drafts.test.js
git commit -m "feat: add paginated vocabulary API"
```

### Task 5: Replace the frontend controls and pagination

**Files:**
- Modify: `public/index.html`
- Modify: `tests/frontend/api-base.test.js`

- [ ] **Step 1: Verify the pre-change baseline is usable**

Confirm Task 3's non-committed baseline JSON, screenshots, and exact
three-card fixture database still exist. Do not regenerate them after Task 4.

- [ ] **Step 2: Write failing control/mutation contract tests**

Assert:

- legacy labels and filter buttons are absent;
- A/B/C/Mastered controls appear in the original control locations;
- `TAG_CFG` contains only independent Mastered styling;
- `LEVEL_CFG` contains A/B/C;
- `toggleWordLevel` sends `{level}`;
- clicking the active level is a no-op;

- [ ] **Step 3: Run control/mutation tests and verify RED**

```bash
node --test --test-name-pattern="level controls|level mutation|mastered mutation" tests/frontend/api-base.test.js
```

Expected: FAIL on the existing Pronunciation/Meaning/Memory controls.

- [ ] **Step 4: Replace the modal/filter controls and mutations**

Use four color dots in the same order and position:

```html
<button data-level="A">A</button>
<button data-level="B">B</button>
<button data-level="C">C</button>
<button data-tag="mastered">Mastered</button>
```

The visible style continues to use the existing dot/button classes. Labels,
title, and `aria-label` provide non-color identification. Implement:

```js
async function toggleWordLevel(id, level, currentLevel) {
  if (currentLevel === level) return;
  await DB.updateWord(id, { level });
  await refreshWords({ reset: true });
}

async function toggleMastered(id, currentTags) {
  const tags = currentTags.includes("mastered")
    ? currentTags.filter((tag) => tag !== "mastered")
    : [...currentTags, "mastered"];
  await DB.updateWord(id, { tags });
  await refreshWords({ reset: true });
}
```

- [ ] **Step 5: Run control/mutation tests and verify GREEN**

```bash
node --test --test-name-pattern="level controls|level mutation|mastered mutation" tests/frontend/api-base.test.js
```

- [ ] **Step 6: Write failing query/pagination contract tests**

Assert:

- `DB.getWords` sends level/mastered/q/limit/cursor;
- initial requests use limit 60;
- search is debounced and resets items/cursor;
- filter changes reset items/cursor;
- Load More appends rather than replaces results;
- a null `next_cursor` hides/disables Load More.

- [ ] **Step 7: Run query/pagination tests and verify RED**

```bash
node --test --test-name-pattern="word query|pagination|load more|debounce" tests/frontend/api-base.test.js
```

- [ ] **Step 8: Implement query-state pagination**

Maintain:

```js
const wordQuery = {
  level: "all",
  mastered: false,
  q: "",
  cursor: null,
  items: [],
};
```

`refreshWords({reset:true})` clears items/cursor. `loadMoreWords()` appends
items and updates `next_cursor`. Search uses a 250 ms debounce.

- [ ] **Step 9: Run query/pagination tests and verify GREEN**

```bash
node --test --test-name-pattern="word query|pagination|load more|debounce" tests/frontend/api-base.test.js
```

- [ ] **Step 10: Run all frontend contract tests**

```bash
node --test tests/frontend/api-base.test.js
```

Expected: PASS.

- [ ] **Step 11: Commit**

```bash
git add public/index.html tests/frontend/api-base.test.js
git commit -m "feat: replace vocabulary tags with levels"
```

### Task 6: Extend the flipped card without changing the front

**Files:**
- Modify: `public/index.html`
- Modify: `tests/frontend/api-base.test.js`
- Create: `tests/browser/vocabulary-browser-check.mjs`
- Modify: `package.json`

- [ ] **Step 1: Add failing card-back and layout tests**

Assert:

```text
.word-grid includes align-items:start
front markup keeps word header/pronunciation/meaning/footer order
back fields render through a conditional helper
Topic, Sentence Pattern, Learning Action, Notes labels exist
no unconditional quoted example container
no empty POS/definition/example section
```

- [ ] **Step 2: Write the automated browser test before implementation**

Install the browser client library without downloading a second browser:

```bash
npm install --save-dev playwright
```

Add a `test:browser` script that explicitly runs
`node tests/browser/vocabulary-browser-check.mjs`; the file name prevents
`node --test` from auto-discovering it. The check launches installed Chrome
with `chromium.launch({ channel: "chrome", headless: true })` and uses two
separate contexts:

1. the exact three-card fixture database from Task 3 for baseline geometry;
2. a temporary fully imported database for pagination, filters, and search.

The full-corpus context asserts:

```js
assert.ok(await page.locator(".word-card").count() <= 60);
await page.getByRole("button", { name: "Load more" }).click();
assert.ok(await page.locator(".word-card").count() > 60);
```

It must also:

- select A/B/C/Mastered filters and assert the returned cards match;
- search for `mitigate`, then clear search and assert pagination resets;
- set a mobile viewport and assert
  `document.documentElement.scrollWidth <= document.documentElement.clientWidth`;
- record sibling bounding boxes, flip a rich A card, and assert each sibling
  x/y/width/height delta is ≤1 CSS pixel;
- verify a sparse C back has no empty labeled section;
- verify rich A/B backs expose the expected optional sections;
- load the non-committed baseline JSON and exact three-card fixture DB from
  `VOCAB_FRONT_BASELINE_JSON` and `VOCAB_FRONT_FIXTURE_DB`;
- compare those same three cards at the same viewports, allowing ≤1 CSS pixel
  for rectangles/spacing and exact preservation of front element order.

- [ ] **Step 3: Run static and browser tests and verify RED**

```bash
node --test tests/frontend/api-base.test.js
VOCAB_FRONT_BASELINE_JSON="<task work path>/vocabulary-front-baseline.json" \
VOCAB_FRONT_FIXTURE_DB="<task work path>/vocabulary-front-fixture.db" \
npm run test:browser
```

Expected: static tests fail on absent conditional sections and the browser test
fails on card-back/layout or baseline assertions.

- [ ] **Step 4: Add a safe conditional detail renderer**

```js
function renderWordDetail(label, value, className = "") {
  const text = String(value || "").trim();
  if (!text) return "";
  return `<div class="word-detail ${className}">
    <div class="card-label">${escapeHtml(label)}</div>
    <div>${escapeHtml(text)}</div>
  </div>`;
}
```

Use existing escaping utilities or add one; never interpolate workbook content
unescaped.

- [ ] **Step 5: Render sparse and rich backs**

Render Core Meaning, Topic, Definition, IELTS Example, Collocations, Sentence
Pattern, Synonyms, Learning Action, and Notes only when populated. Preserve
full list display for collocations/synonyms.

- [ ] **Step 6: Prevent sibling stretch**

Add:

```css
.word-grid { align-items: start; }
.word-card.flipped { height: auto; }
```

Do not set a new fixed/minimum height on `.word-card` or `.wfront`.

- [ ] **Step 7: Run static and browser tests and verify GREEN**

```bash
node --test tests/frontend/api-base.test.js
VOCAB_FRONT_BASELINE_JSON="<task work path>/vocabulary-front-baseline.json" \
VOCAB_FRONT_FIXTURE_DB="<task work path>/vocabulary-front-fixture.db" \
npm run test:browser
```

Expected: PASS in installed Chrome, including before/after front-card geometry.

- [ ] **Step 8: Capture matching post-change visual evidence**

Use @browser:control-in-app-browser with the exact fixture words and viewports
recorded in Task 5 Step 1. Capture desktop/mobile post-change screenshots beside
the baseline screenshots and visually compare composition and spacing. This is
additional evidence, not a replacement for automated assertions. Keep all
screenshots outside Git.

- [ ] **Step 9: Run frontend and full tests**

```bash
node --test tests/frontend/api-base.test.js
npm test
```

Expected: PASS.

- [ ] **Step 10: Commit**

```bash
git add package.json package-lock.json public/index.html tests/frontend/api-base.test.js tests/browser/vocabulary-browser-check.mjs
git commit -m "feat: expand vocabulary card backs"
```

### Task 7: Mirror the words contract in the Sites Worker in short TDD cycles

**Files:**
- Create: `sites/lib/vocabulary-query.js`
- Create: `sites/verification/vocabulary-api.mjs`
- Modify: `sites/lib/shuck-api.js`
- Modify: `sites/db/schema.ts`
- Modify: `sites/package.json`

- [ ] **Step 1: Add failing Worker level/serialization tests**

Extend the fake D1 adapter so it can inspect bound SQL and return multiple
query pages. First port the local contract cases for level validation,
default-C create/draft confirmation, and serialized rich fields.

- [ ] **Step 2: Run the level tests with Node 24 and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="level|default C" sites/verification/vocabulary-api.mjs
```

Expected: FAIL on the legacy array response.

- [ ] **Step 3: Add Drizzle columns and Worker level behavior**

```ts
level: text("level"),
topic: text("topic"),
sentencePattern: text("sentence_pattern"),
learningAction: text("learning_action"),
sourceKey: text("source_key"),
```

Add a unique index on `sourceKey`. The SQL migration uses a partial unique
index because legacy rows may remain null during adoption.

- [ ] **Step 4: Run Worker level tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="level|default C" sites/verification/vocabulary-api.mjs
```

- [ ] **Step 5: Add failing Worker filter/search tests**

Port combined level/Mastered/search coverage, every search field, and
`?tag=mastered` compatibility.

- [ ] **Step 6: Run Worker filter/search tests and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="filter|search|legacy tag" sites/verification/vocabulary-api.mjs
```

Expected: FAIL because Worker GET still ignores the new filters/search contract.

- [ ] **Step 7: Implement Worker filter/search SQL**

Use the same parameterized fields and normalized query rules as Express.

- [ ] **Step 8: Run Worker filter/search tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="filter|search|legacy tag" sites/verification/vocabulary-api.mjs
```

- [ ] **Step 9: Add failing Worker cursor/limit continuity tests**

Port default-60/max-100/rejection tests, normalized query fingerprint reuse,
changed-query rejection, and page-1→page-2 no-overlap/no-skip assertions.

- [ ] **Step 10: Run Worker cursor/limit tests and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="limit|cursor|page" sites/verification/vocabulary-api.mjs
```

Expected: FAIL on legacy unbounded results/cursor behavior.

- [ ] **Step 11: Implement Worker query helpers and keyset routes**

Use Web Crypto for query fingerprinting or a deterministic portable hash
already available in the Worker runtime. Keep cursor structure and validation
semantically identical to Express. Use the exact keyset predicate:

```sql
AND (
  lower(words.word) > ?
  OR (lower(words.word) = ? AND words.id > ?)
)
ORDER BY lower(words.word) ASC, words.id ASC
LIMIT ?
```

Update pagination without changing the already-green level/filter behavior.

- [ ] **Step 12: Run Worker cursor tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="limit|cursor|page" sites/verification/vocabulary-api.mjs
```

- [ ] **Step 13: Add the failing stats test**

Run:

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="stats" sites/verification/vocabulary-api.mjs
```

Expected: FAIL because `/api/words/stats` is absent.

- [ ] **Step 14: Implement active-DB stats**

Add `/api/words/stats` with total, A/B/C, and Mastered aggregation.

- [ ] **Step 15: Run stats tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="stats" sites/verification/vocabulary-api.mjs
```

- [ ] **Step 16: Add verification file to `sites/package.json`**

```json
"test": "npm run build && node --test verification/sites-api.mjs verification/vocabulary-api.mjs verification/vocabulary-migrations.mjs verification/rendered-html.mjs"
```

- [ ] **Step 17: Run Sites tests from repository root**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" npm --prefix sites test
```

Expected: build succeeds and all Sites tests pass.

- [ ] **Step 18: Commit**

```bash
git add sites/db/schema.ts sites/lib/shuck-api.js sites/lib/vocabulary-query.js sites/package.json sites/verification/vocabulary-api.mjs
git commit -m "feat: mirror vocabulary API in Sites"
```

### Task 8: Generate and test D1 staging migrations in short TDD cycles

**Files:**
- Create: `scripts/generate-sites-vocabulary-migrations.js`
- Create: `sites/verification/vocabulary-migrations.mjs`
- Create: `sites/drizzle/0001_ielts_vocabulary_schema.sql`
- Create: generated `sites/drizzle/0002_*.sql` staging batches
- Create: generated final apply migration
- Modify: `sites/verification/rendered-html.mjs`

- [ ] **Step 1: Write failing schema/staging generation tests**

Assert:

- schema adds the five columns and partial unique index;
- staging table contains no Mastered/progress columns;
- each staging file has ≤250 corpus records;
- SQL strings escape apostrophes and preserve Unicode.

- [ ] **Step 2: Run schema/staging tests and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="schema|staging|escape|batch" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 3: Implement deterministic schema/staging SQL generation**

The generator reads both corpus artifacts and an explicit reconciliation
manifest. It refuses to run without:

```json
{
  "schema_version": 1,
  "inventory_count": 0,
  "inventory_sha256": "...",
  "rows": []
}
```

Each manifest row contains only `id`, `normalized_word`, and `source_key`.
Use a staging table keyed by `source_key`; populate with deterministic
`INSERT ... ON CONFLICT DO UPDATE` in batches of at most 250 rows.

- [ ] **Step 4: Run schema/staging tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="schema|staging|escape|batch" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 5: Write failing adoption/merge preservation tests**

Against a temporary SQLite database, assert:

- a null-key unambiguous row is adopted without row growth;
- normal existing matches receive the exact field whitelist from Task 3;
- compatibility pairs `chinese_meaning`/`hint` and
  `example_sentence`/`ex` stay aligned;
- blank imported fields preserve richer existing fields;
- `pronunciation_id`, `added`, POS, definition, and other non-owned fields
  survive;
- the primary `strike` fingerprint receives `ielts-active:strike`, the other
  five receive their retention keys, and all six sense-specific fields survive;
- no seventh `strike` is inserted.

- [ ] **Step 6: Run adoption/merge tests and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="adopt|merge|strike|preserve" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 7: Implement guarded adoption and exact merge whitelist**

The final SQL adopts manifest rows first, then merges staged rows by
`source_key`. Use the same field ownership rules as Task 3 and never update
`pronunciation_id` or `added`.

- [ ] **Step 8: Run adoption/merge tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="adopt|merge|strike|preserve" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 9: Write failing tag/atomic-abort tests**

Assert:

- `["mastered","memory","custom"]` becomes `["mastered","custom"]`;
- tag cleanup is inside the same final transaction;
- changed identity after manifest generation aborts with zero live mutations;
- an unexpected new production row aborts with zero live mutations;
- post-merge row/level mismatch aborts with zero live mutations.

- [ ] **Step 10: Run tag/abort tests and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="tag|abort|stale|unexpected|assertion" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 11: Implement guard assertions and transactional tag cleanup**

The final migration uses a guard table with `CHECK (ok = 1)` assertions before
any live write and after merge. Keep adoption, tag cleanup, merge, assertions,
and staging drop in one transaction.

- [ ] **Step 12: Run tag/abort tests and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="tag|abort|stale|unexpected|assertion" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 13: Write failing complete-sequence repeatability test**

Load legacy schema, run staging + final apply, recreate/refill staging, run the
complete sequence again, and assert no row growth or preserved-field changes.

- [ ] **Step 14: Run repeatability test and verify RED**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="repeatable" sites/verification/vocabulary-migrations.mjs
```

- [ ] **Step 15: Make staging setup/refill/drop repeatable and verify GREEN**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  node --test --test-name-pattern="repeatable" sites/verification/vocabulary-migrations.mjs
```

Expected: PASS for clean/adoption/repeated runs and PASS for expected abort
fixtures with zero live mutations.

- [ ] **Step 16: Verify packaged migrations**

Update `sites/verification/rendered-html.mjs` to require the schema, staging,
and final migration files in `dist/.openai/drizzle`.

Run from repository root:

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" npm --prefix sites test
```

- [ ] **Step 17: Commit the generator and non-production fixture migrations**

Do not generate the real production reconciliation manifest yet.

```bash
git add scripts/generate-sites-vocabulary-migrations.js sites/verification sites/drizzle
git commit -m "feat: add guarded D1 vocabulary migrations"
```

### Task 9: Verify the complete implementation before touching real data

**Files:**
- Modify as needed from Tasks 1–8 only when a failing test identifies a defect.

- [ ] **Step 1: Run root tests**

```bash
npm test
```

Expected: all tests pass.

- [ ] **Step 2: Run Sites tests with Node 24**

```bash
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" \
  npm --prefix sites test
```

Expected: build and all verification tests pass.

- [ ] **Step 3: Run artifact and local import dry-run**

```bash
npm run vocab:validate
node scripts/import-ielts-vocabulary.js --db /Users/hsuiyzuu/Code/Shuck/shuck.db --dry-run
```

Expected: 3,856 final rows; A 623, B 626, C 2,607; no ambiguity.

- [ ] **Step 4: Run automated and visual browser verification**

Run:

```bash
VOCAB_FRONT_BASELINE_JSON="<task work path>/vocabulary-front-baseline.json" \
VOCAB_FRONT_FIXTURE_DB="<task work path>/vocabulary-front-fixture.db" \
npm run test:browser
```

Then use the in-app browser against the same temporary imported database and
visually inspect:

- rich A (`mitigate`);
- rich B;
- sparse C (`abbreviation`);
- all six `strike` senses;
- A/B/C/Mastered filters;
- search and Load More;
- desktop and mobile flipped-card behavior;
- no horizontal overflow;
- initial card node count ≤60.

- [ ] **Step 5: Commit verification-only fixes**

```bash
git add <only files changed by verified fixes>
git commit -m "fix: complete vocabulary import verification"
```

Skip this commit if no fixes were needed.

### Task 10: Back up and import the real local SQLite database

**Files:**
- Runtime only: `/Users/hsuiyzuu/Code/Shuck/shuck.db`
- Runtime only: timestamped verified backup
- Runtime only: JSON import report under the task work/output directory

- [ ] **Step 1: Confirm no Shuck server process is writing the database**

Use read-only process inspection. If a server is running, stop only that exact
process cleanly before import.

- [ ] **Step 2: Run final dry-run**

```bash
node scripts/import-ielts-vocabulary.js \
  --db /Users/hsuiyzuu/Code/Shuck/shuck.db \
  --dry-run
```

Expected: no ambiguity and the approved 3,856/A623/B626/C2607 result.

- [ ] **Step 3: Run the real importer**

```bash
node scripts/import-ielts-vocabulary.js \
  --db /Users/hsuiyzuu/Code/Shuck/shuck.db \
  --backup-dir "<task work backup directory>" \
  --report "<task output report path>"
```

Expected: verified backup path plus successful import report.

- [ ] **Step 4: Validate real local state**

First open the reported restore-smoke-test copy, run `PRAGMA integrity_check`,
and confirm its pre-import representative row count matches the report. Then run
read-only SQL against the imported real DB:

```sql
PRAGMA integrity_check;
SELECT COUNT(*) FROM words;
SELECT level, COUNT(*) FROM words GROUP BY level;
SELECT COUNT(*) FROM words
WHERE EXISTS (
  SELECT 1 FROM json_each(words.tags)
  WHERE value IN ('pronunciation','meaning','memory')
);
```

Expected: `ok`, 3,856 rows, approved level counts, and zero legacy tags.

- [ ] **Step 5: Run the importer a second time**

Expected: zero new rows and unchanged counts/mastery/pronunciation links.

### Task 11: Run production D1 preflight and finalize the deployable commit

**Files:**
- Create: `sites/db/vocabulary-reconciliation.v1.json`
- Regenerate: Sites staging/final migration files
- Runtime only: raw production API export
- Runtime only: preflight hash/summary log

- [ ] **Step 1: Read `sites/.openai/hosting.json`**

Copy the opaque `project_id` exactly. Do not create another Site.

- [ ] **Step 2: Export current production vocabulary ephemerally**

Use the deployed private Sites URL/API. Save the raw response only under an
ephemeral task work directory. Do not add it to Git.

- [ ] **Step 3: Generate the sanitized reconciliation manifest**

Validate:

- no unexpected production-only normalized word;
- no ambiguous repeated production normalized word;
- every adopted row maps to exactly one target source key.

Write only ID, normalized word, target source key, inventory count, and
inventory SHA-256 to the committed manifest.

- [ ] **Step 4: Remove the raw export**

After the manifest and aggregate log are verified, remove the raw working copy
recoverably or from the task's temporary directory. Confirm `git status` shows
only the sanitized manifest/migrations.

- [ ] **Step 5: Generate final production migrations**

```bash
node scripts/generate-sites-vocabulary-migrations.js \
  --workbook data/ielts-active-vocabulary.v1.json \
  --retention data/vocabulary-retention.v1.json \
  --reconciliation sites/db/vocabulary-reconciliation.v1.json \
  --output sites/drizzle
```

- [ ] **Step 6: Run full verification again**

```bash
npm test
VOCAB_FRONT_BASELINE_JSON="<task work path>/vocabulary-front-baseline.json" \
VOCAB_FRONT_FIXTURE_DB="<task work path>/vocabulary-front-fixture.db" \
npm run test:browser
PATH="<workspace Node 24 bin>:<npm bin>:/usr/bin:/bin" npm --prefix sites test
git diff --check
git status --short
```

Expected: all tests pass and only intended files are changed.

- [ ] **Step 7: Commit and push the exact deployable state**

```bash
git add sites/db/vocabulary-reconciliation.v1.json sites/drizzle
git commit -m "data: prepare production vocabulary import"
git push -u origin feat/ielts-vocab-import
```

Record:

```bash
git rev-parse HEAD
```

This feature-branch SHA is pre-merge provenance only. Do not save or deploy a
Sites version from it; the Sites `commit_sha` will be the later pushed
`origin/main` SHA.

### Task 12: Integrate to GitHub main and deploy Sites

**Files:**
- No new source files beyond the reviewed implementation.
- Runtime: deployable Sites archive built from the exact pushed main commit.

- [ ] **Step 1: Run final branch review**

Use @superpowers:requesting-code-review against the approved spec and this plan.
Resolve every blocking issue with tests.

- [ ] **Step 2: Integrate the feature branch**

Use @superpowers:finishing-a-development-branch. Because the user requested
GitHub synchronization before Sites deployment, merge the reviewed branch into
local `main`, rerun tests, and push `origin/main`.

- [ ] **Step 3: Build the exact pushed main source**

Verify:

```bash
git status --short
git rev-parse HEAD
git rev-parse origin/main
```

Expected: clean worktree and identical SHAs.

Build Sites with Node 24, then package the deployable archive from that exact
source state. Do not include node_modules, local DBs, backups, raw preflight
exports, or task work files.

Package with the Sites helper:

```bash
/Users/hsuiyzuu/.codex/plugins/cache/openai-bundled/sites/0.1.31/scripts/package-site.sh \
  /Users/hsuiyzuu/Code/Shuck/sites \
  "<temporary archive path>/shuck-sites.tar.gz"
```

Inspect the archive manifest and confirm it contains `dist/server/index.js`,
`dist/.openai/hosting.json`, and every `dist/.openai/drizzle/**` migration.

- [ ] **Step 4: Save a Sites version**

Use @sites:sites-hosting with:

- the exact `project_id` from `sites/.openai/hosting.json`;
- `commit_sha` equal to the verified pushed `origin/main` SHA, not the feature
  branch SHA;
- the archive built from that SHA.

Saving is not deployment.

- [ ] **Step 5: Deploy the private saved version**

Use the private deployment operation when Sites confirms owner-only access.
If access is not owner-only, stop for explicit approval before an open-world
deployment.

- [ ] **Step 6: Poll deployment to a terminal state**

On success, record the production URL, version ID/number, deployment ID, and
commit SHA. On failure, inspect deployment status/logs and do not claim the
site was updated.

- [ ] **Step 7: Verify production data and UI**

Check:

```text
GET /api/words/stats -> total 3856, A623, B626, C2607
GET /api/words?level=A&limit=1 -> paginated envelope
GET /api/words?q=mitigate&limit=5 -> mapped rich fields
GET /api/words?q=strike&limit=10 -> six sense cards
```

In the browser, verify A/B/C/Mastered dots, filters, search, Load More, sparse
C backs, rich A/B backs, and stable sibling geometry.

- [ ] **Step 8: Verify Mastered remains authoritative in D1**

Toggle Mastered on one production card, reload from another browser session or
fresh page, and confirm it persists in D1. Restore the original Mastered state
after verification.

- [ ] **Step 9: Report completion**

Report:

- GitHub main commit;
- local backup path and local row/level counts;
- Sites production URL and deployed version;
- production row/level counts;
- test totals;
- confirmation that a repeated local import and D1 merge are idempotent;
- known non-blocking dependency audit warnings, without running forced upgrades.
