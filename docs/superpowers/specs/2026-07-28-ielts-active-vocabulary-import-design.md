# IELTS Active Vocabulary Import Design

**Date:** 2026-07-28  
**Status:** Approved for planning  
**Source workbook:** `IELTS_Active_Vocabulary_Database.xlsx`, first worksheet (`Vocabulary Database`)

## Goal

Import the workbook's 3,849 unique vocabulary entries into both the local
SQLite database and the Sites D1 database, while extending Shuck's vocabulary
model and card back to preserve the workbook's richer learning content.

The vocabulary card front must retain its existing dimensions and composition.
Only the flipped card may grow vertically to fit additional content.

Sites D1 is the single source of truth for live study progress. The local
SQLite database remains a development and offline content copy rather than a
second progress authority.

## Confirmed source characteristics

The first worksheet contains one header row and 3,849 populated vocabulary
rows with no duplicate normalized words.

Level distribution:

- A: 623
- B: 626
- C: 2,600

Source fields:

1. Word
2. Level
3. Topic
4. Core Meaning
5. Collocations
6. Sentence Pattern
7. IELTS Example
8. Synonyms / Related Words
9. Learning Action
10. Notes

A and B entries generally contain richer active-learning content. C entries
often contain only a topic and core meaning. Empty optional values are valid
and must not render empty sections.

## Product decisions

### Level and mastery controls

The three existing category controls are replaced in place:

- `pronunciation` becomes A
- `meaning` becomes B
- `memory` becomes C

A, B, and C are mutually exclusive. Selecting one replaces the current level.
`Mastered` remains a fourth, independent control and can coexist with any
level.

The same replacement applies to the filter row. Pronunciation assets and the
speaker control are not removed; only the old pronunciation *category tag* is
removed.

Internally, level is stored as a dedicated field so its single-value invariant
can be enforced. Mastery remains independent of level. The API serializer may
continue exposing compatibility tags while the frontend is migrated, but level
must not be represented by three simultaneously selectable persistent states.

The public API contract is:

- serialized words include `level: "A" | "B" | "C"`;
- POST and draft confirmation accept `level`, defaulting to C when omitted;
- PUT accepts `level` and rejects values outside A/B/C with HTTP 400;
- clicking the currently active level is a no-op, so a saved card cannot become
  unclassified;
- `GET /api/words?level=A` filters by level;
- `GET /api/words?mastered=true` filters by mastery;
- level and mastery filters may be combined with search and pagination;
- legacy `?tag=mastered` remains temporarily compatible, but the frontend uses
  the explicit parameters.

The persistent `tags` array no longer stores A/B/C. After migration it contains
only independent states such as `mastered`.

### Card layout

The card front retains its current word, pronunciation, part of speech, short
meaning, active labels, four colored controls, and flip affordance. Replacing
the three old labels with A/B/C is the only visible front-side change.

The card back keeps the existing meaning, definition, example, collocations,
and synonyms sections and adds optional sections for:

- Topic
- Sentence pattern
- Learning action
- Notes

Every back section is conditional, including part of speech, definition, and
example. A sparse C card normally presents Core Meaning and Topic without empty
labels or quote marks. The back uses content-driven height. Empty sections are
omitted entirely.
Flipping one card must not change the resting dimensions of unflipped cards.
The mobile single-column layout must continue to work without horizontal
overflow.

The vocabulary grid uses non-stretching row items (for example,
`align-items: start`). Automated browser checks capture sibling bounding boxes
before and after a flip and allow no more than one CSS pixel of movement.
Desktop and mobile visual snapshots establish that the unflipped front retains
the pre-change composition and spacing.

## Data model

Add the following nullable columns to `words` in local SQLite and D1:

- `level TEXT`
- `topic TEXT`
- `sentence_pattern TEXT`
- `learning_action TEXT`
- `source_key TEXT`

`level` is nullable at the schema level for a safe legacy migration, but every
created or imported word is assigned A/B/C by application validation.
`source_key` is a stable importer identity and has a unique partial index for
non-null values. It makes repeatable imports possible without incorrectly
treating intentional same-word sense cards as duplicates.

Reuse existing columns for:

| Workbook field | Shuck field |
| --- | --- |
| Word | `word` |
| Core Meaning | `chinese_meaning` and legacy `hint` compatibility value |
| Collocations | `collocations` JSON array |
| IELTS Example | `example_sentence` and legacy `ex` compatibility value |
| Synonyms / Related Words | `synonyms` JSON array |
| Notes | `notes` |

Set `source` to a stable workbook identifier such as
`ielts-active-vocabulary-database`.

Semicolon-delimited list fields are normalized by trimming whitespace and
dropping empty items while preserving source order. Text fields retain their
original Chinese and English content.

## Import artifact and GitHub

The workbook is an input, not a runtime dependency. A deterministic importer
normalizes the first worksheet into a versioned data artifact committed to the
repository. A second versioned retention artifact contains the two non-workbook
cards and five additional `strike` senses needed to produce the same base
corpus in a fresh local or D1 database. It excludes mastery and other live
progress state.

GitHub stores:

- application and migration code;
- the normalized workbook artifact and retention artifact;
- import and validation tooling.

GitHub does not store `shuck.db` or live D1 contents.

Both database import paths consume the same normalized artifact. Re-running an
import must be idempotent.

Artifact metadata includes:

- artifact schema version;
- exact worksheet name;
- normalized-key algorithm version;
- source workbook SHA-256;
- row count and A/B/C counts.

Wall-clock generation time is not stored in the deterministic artifact.
Operational logs may record it separately. Two consecutive generations from
the same workbook and importer version must produce byte-identical output.

A fixture-based test regenerates a small representative artifact and compares
it byte-for-byte with the expected output.

## Merge rules

Matching is case-insensitive on trimmed English word text.

For a normal existing match:

- assign the stable `source_key`;
- overwrite a workbook-owned field only when the workbook value is nonblank;
- preserve an existing nonblank value when the workbook cell is blank;
- set level from the workbook;
- preserve `mastered`;
- preserve pronunciation records and relationships;
- preserve the original creation timestamp;
- do not create another card.

Legacy `pronunciation`, `meaning`, and `memory` category values are removed.
Any existing `mastered` value is preserved.

Two existing local words are absent from the workbook:

- `eloquent`
- `pervasive`

Both are retained and assigned level C.

The local database currently contains six intentional `strike` sense cards.
The workbook's single `strike` row must match this group without creating a
seventh card. All six cards receive level C while retaining their existing
part-of-speech, meaning, definition, and example content. Workbook data must
not flatten or delete those six sense records. Level, Topic, and Source may be
propagated to all six. Sense-specific fields are not overwritten. One receives
the workbook source key; the other five receive deterministic retention keys
derived from stable content rather than local numeric IDs.

The importer must report other ambiguous multi-row matches instead of silently
deleting or collapsing them.

The target base corpus is therefore 3,856 cards in both a clean local database
and a clean D1 database. Before production import, export the existing D1 word
inventory through the currently deployed application API. Because the legacy
API does not expose `source_key`, this preflight compares normalized word text
and IDs. Any repeated normalized word in production is treated as ambiguous and
stops the import for an explicit mapping decision. The local six-sense `strike`
rule is encoded in the target retention artifact; it does not authorize an
automatic mapping of multiple independently created production `strike` rows.
If D1 contains production-only cards, stop and report them for explicit
retention/mapping approval; do not delete or silently produce divergent base
content.

Preflight generates a deterministic reconciliation SQL phase for the current
production snapshot:

1. An unambiguous existing row with a null `source_key` is adopted by assigning
   the matching target key.
2. Missing target senses remain available for the later insert phase.
3. Any ambiguous same-word match aborts generation before deployment.
4. The committed reconciliation manifest contains only current numeric ID,
   normalized word, and assigned target `source_key`. It explicitly excludes
   tags/mastery, pronunciations, timestamps, meanings, definitions, examples,
   and other live content.
5. Before any live corpus mutation, SQL assertions verify the exact existing
   row count and the full set of ID/normalized-word pairs. They also verify the
   expected number of adopted rows. A mismatch deliberately violates a guard
   constraint and aborts the data-application transaction.

A production-like D1 fixture with a matching null-key row must complete without
row growth. Additional fixtures change a word identity or add a production row
after preflight and verify that the final apply phase aborts with zero mutations
to live vocabulary rows.

The raw legacy API export is ephemeral and is never committed. After generating
the sanitized manifest, retain only its SHA-256 and aggregate counts in the
task log, then remove the raw working copy.

## Local and Sites synchronization model

Vocabulary content is imported into both stores from the same versioned
artifact:

```text
Workbook -> normalized artifact -> local SQLite
                                -> Sites D1
```

Sites D1 is authoritative for learning progress. Users should perform normal
study actions, including changing `Mastered`, on the deployed Sites version
when they want the state shared across devices.

The local SQLite copy is used for development, verification, and offline
content inspection. Changing mastery locally does not push automatically to
D1. Bidirectional offline synchronization, conflict resolution, device
identity, and background queues are outside this scope.

Code changes continue to be made locally, committed to GitHub, and deployed to
Sites. Deployments must preserve the existing D1 database.

## Failure handling and recoverability

Before mutating the local database, create a timestamped recoverable backup
using SQLite's online backup mechanism or `VACUUM INTO`, not a plain copy of
the WAL-mode main file. Checkpoint WAL as appropriate, run `PRAGMA
integrity_check` on the backup, and perform a restore smoke test against the
backup file. The import command owns both `ALTER TABLE` operations and content
changes in a single SQLite transaction; startup-time `ensureColumns` remains a
compatibility fallback rather than the primary migration path. Validation
failures must roll back all local changes.

D1 schema changes use immutable Drizzle migrations:

1. A schema migration adds the new live columns/index and creates an isolated
   staging table.
2. Deterministic staging migrations load no more than 250 target records per
   batch. These migrations do not mutate live `words` rows.
3. One final data-application migration runs in a single transaction. It
   executes the inventory assertions, adopts pre-existing null-key rows from the
   sanitized manifest, normalizes legacy tags, and merges the full staged
   corpus into `words` by `source_key`.
4. Post-merge assertions verify row and level counts before commit. The staging
   table is dropped only after successful assertions.

If schema or staging succeeds but final assertions fail, the deployment may
leave inert schema/staging structures, but live vocabulary content and progress
remain unchanged. Re-running the same deployment inputs is safe.

The final merge updates only importer-owned content columns; it never overwrites
mastery, pronunciation relationships, or creation timestamps.

Within the final data-application migration, a logically separate
tag-normalization step removes only `pronunciation`, `meaning`, and `memory`
from JSON tag arrays in both adopted and otherwise preserved rows. It is
transactionally inseparable from inventory assertions, adoption, merge, and
post-merge assertions. It retains `mastered` and every unrelated/custom tag.
Corpus upserts remain forbidden from otherwise updating tags. D1 tests include:

```text
["mastered", "memory", "custom"] -> ["mastered", "custom"]
```

Sites applies those immutable migrations while saving/deploying the version.
The migration files themselves are one-shot. Repeatability tests execute the
complete generated staging-and-apply sequence twice: staging setup uses
`CREATE TABLE IF NOT EXISTS`, deterministic refill, and `DROP TABLE IF EXISTS`
cleanup, while the live merge remains idempotent by `source_key`. The test does
not attempt to rerun an isolated post-drop final migration without recreating
its staging input.
Before the implementation commit is finalized, the preflight compares the
legacy production API inventory with the target artifact and generates the
reconciliation migration. The raw preflight snapshot is never committed; only
the sanitized reconciliation manifest/migration is committed and pushed with
the deployable source. After deployment, a
vocabulary statistics endpoint reports
total and per-level counts; representative record requests verify content and
mastery preservation. Save the preflight and post-deploy summaries in the task
output/log.

Both paths fail clearly on invalid levels, missing words, malformed list
fields, artifact hash/count mismatch, or unresolved ambiguous matches.

No import path may delete existing cards automatically.

## Verification

Automated tests must cover:

- workbook field normalization;
- rejection of invalid or missing levels;
- semicolon list parsing and empty optional fields;
- case-insensitive idempotent merge behavior;
- preservation of mastery, pronunciation, and creation timestamps;
- removal of legacy category tags;
- A/B/C mutual exclusivity;
- `strike` sense-card preservation;
- API serialization in both Express/SQLite and Worker/D1 adapters;
- POST/PUT level validation and default-C manual/draft creation;
- A/B/C and Mastered filtering, including combined filters;
- server-side search and cursor pagination;
- rendering of all new optional back sections;
- omission of empty sections;
- unchanged front-card layout contract;
- content-driven flipped-card height;
- stable sibling-card bounding boxes after a flip;
- repeated import without row growth.

Expected clean-store post-import row count is 3,856:

- 3,849 workbook words;
- 2 retained non-workbook words;
- 5 additional existing `strike` sense rows beyond the workbook's one row.

Expected clean-store level counts are:

- A: 623
- B: 626
- C: 2,607

No local row may retain a `pronunciation`, `meaning`, or `memory` category.

For a non-clean store, preflight calculates:

```text
expected final rows =
  existing rows with approved preserved source keys
  + target source keys not already present
```

Exact 3,856 and per-level totals remain the current local snapshot and
clean-database fixture expectation rather than an unconditional assertion for
an independently modified production store.

The vocabulary list must not fetch or render all records at once. Both APIs
support `limit` (default 60, maximum 100), an opaque cursor, `level`,
`mastered`, and debounced search parameters. The frontend initially renders at
most 60 cards, resets pagination when filters/search change, and appends the
next page through the existing results surface. Acceptance checks assert no
more than 60 card nodes after initial load and responsive filter/search
interaction against the full corpus.

The paginated response retains the existing envelope and returns:

```json
{
  "ok": true,
  "data": {
    "items": [],
    "next_cursor": null
  }
}
```

Rows use stable `ORDER BY lower(word) ASC, id ASC`. The opaque cursor encodes
the complete last-seen sort tuple plus a fingerprint of the normalized search
and filters. Reusing a cursor with different query parameters returns HTTP 400.
Search is case-insensitive across word, Chinese meaning, English definition,
notes, topic, sentence pattern, learning action, collocations, and synonyms.
The local Express and Worker/D1 implementations must pass the same contract
tests.

Before deployment, run the existing local and Sites test suites, inspect a
representative A, B, and C card at desktop and mobile widths, validate database
counts, and confirm a second import produces zero new rows.

## Rollout sequence

1. Add failing tests for normalization, merge rules, schema, API behavior, and
   frontend contracts.
2. Implement the shared normalization and import artifact.
3. Extend local SQLite and the Express API, including cursor pagination.
4. Extend the Sites D1 schema and Worker adapter with the same API contract.
5. Update A/B/C controls, filters, paginated results, and the content-driven
   card back.
6. Generate and verify the chunked D1 data migrations.
7. Create and restore-check the local backup, then import the local database.
8. Run complete local verification and inspect representative cards.
9. Run production inventory preflight and generate the guarded reconciliation
   migration.
10. Commit and push the exact implementation and generated migrations to
    GitHub.
11. Save and deploy a Sites version with the D1 schema/data migrations.
12. Verify production counts, representative records, mastery persistence, and
    idempotency.

## Out of scope

- Automatic bidirectional progress synchronization between local SQLite and D1
- Spaced-repetition scheduling or review history
- Collapsing multiple existing sense cards into one record
- Changing the workbook itself
- Redesigning the vocabulary card front
