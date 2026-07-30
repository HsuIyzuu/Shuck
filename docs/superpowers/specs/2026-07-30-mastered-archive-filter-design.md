# Mastered Archive Filter Design

## Goal

Reuse the existing `mastered` tag as an archive marker. A mastered word keeps
its A, B, or C level, but the level pages no longer display it.

## User-visible behavior

The existing All, A, B, C, and Mastered controls behave as mutually exclusive
pages:

| Page | Visible words | Search scope |
| --- | --- | --- |
| All | All words, including Mastered | All words |
| A | Level A and not Mastered | Level A and not Mastered |
| B | Level B and not Mastered | Level B and not Mastered |
| C | Level C and not Mastered | Level C and not Mastered |
| Mastered | Mastered words from every level | Mastered words from every level |

Mastering a word never removes or changes its A/B/C level. The level dot remains
visible on a mastered card.

Changing page or search text resets the current result list and pagination
cursor. Load More continues within the active page and search scope.

## Architecture

No schema, migration, or new archive field is needed. The frontend maps the
active page to the existing query contract:

- All: omit `level` and `mastered`;
- A/B/C: send the selected `level` and `mastered=false`;
- Mastered: send `mastered=true` and omit `level`;
- search adds `q` without changing the page's visibility rule.

The Express and Sites APIs remain composable and unchanged. The frontend must
send an explicit `mastered=false` for A/B/C queries; it currently omits false
values.

## Validation

Use focused executable frontend tests for:

- query mapping for All, A/B/C, and Mastered;
- search preserving the active page rule;
- page changes resetting items and cursor;
- Load More retaining the same query rule;
- the Mastered action preserving the word level.

Run the focused frontend suite, the existing API contract suite, the Sites
build/tests, and one browser smoke check before private deployment.
