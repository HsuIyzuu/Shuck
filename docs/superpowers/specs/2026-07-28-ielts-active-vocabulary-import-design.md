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

### Card layout

The card front retains its current word, pronunciation, part of speech, short
meaning, active labels, four colored controls, and flip affordance. Replacing
the three old labels with A/B/C is the only visible front-side change.

The card back keeps the existing definition, example, collocations, and
synonyms sections and adds optional sections for:

- Topic
- Sentence pattern
- Learning action
- Notes

The back uses content-driven height. Empty sections are omitted entirely.
Flipping one card must not change the resting dimensions of unflipped cards.
The mobile single-column layout must continue to work without horizontal
overflow.

## Data model

Add the following nullable columns to `words` in local SQLite and D1:

- `level TEXT`
- `topic TEXT`
- `sentence_pattern TEXT`
- `learning_action TEXT`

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
repository. GitHub stores:

- application and migration code;
- the normalized vocabulary source artifact;
- import and validation tooling.

GitHub does not store `shuck.db` or live D1 contents.

Both database import paths consume the same normalized artifact. Re-running an
import must be idempotent.

## Merge rules

Matching is case-insensitive on trimmed English word text.

For a normal existing match:

- enrich or update workbook-owned learning content;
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
not flatten or delete those six sense records.

The importer must report other ambiguous multi-row matches instead of silently
deleting or collapsing them.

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

Before mutating the local database, create a timestamped recoverable backup.
Perform schema migration and content import in a single SQLite transaction.
Validation failures must roll back all local changes.

D1 schema and data changes use versioned, repeatable deployment inputs. Import
must not overwrite mastery, pronunciation relationships, or creation
timestamps. The D1 path must provide a before/after report and fail clearly on
invalid levels, missing words, malformed list fields, or unresolved ambiguous
matches.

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
- A/B/C and Mastered filtering;
- rendering of all new optional back sections;
- omission of empty sections;
- unchanged front-card layout contract;
- content-driven flipped-card height;
- repeated import without row growth.

Expected local post-import row count is 3,856:

- 3,849 workbook words;
- 2 retained non-workbook words;
- 5 additional existing `strike` sense rows beyond the workbook's one row.

Expected local level counts are:

- A: 623
- B: 626
- C: 2,607

No local row may retain a `pronunciation`, `meaning`, or `memory` category.

Before deployment, run the existing local and Sites test suites, inspect a
representative A, B, and C card at desktop and mobile widths, validate database
counts, and confirm a second import produces zero new rows.

## Rollout sequence

1. Add failing tests for normalization, merge rules, schema, API behavior, and
   frontend contracts.
2. Implement the shared normalization and import artifact.
3. Extend local SQLite and the Express API.
4. Extend the Sites D1 schema and Worker adapter.
5. Update A/B/C controls, filters, and the content-driven card back.
6. Back up and import the local database.
7. Run complete local verification and inspect representative cards.
8. Commit and push the implementation to GitHub.
9. Save and deploy a Sites version with the D1 schema/data import.
10. Verify production counts, representative records, mastery persistence, and
    idempotency.

## Out of scope

- Automatic bidirectional progress synchronization between local SQLite and D1
- Spaced-repetition scheduling or review history
- Collapsing multiple existing sense cards into one record
- Changing the workbook itself
- Redesigning the vocabulary card front
