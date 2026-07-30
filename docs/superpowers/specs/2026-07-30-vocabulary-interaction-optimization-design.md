# Vocabulary Interaction Optimization Design

## Goal

Make Vocabulary filtering and editing feel immediate without changing D1's role
as the authoritative store. Add query caching, optimistic card-level updates,
and a complete word editor while preserving Shuck's existing visual language.

## Scope

This change covers:

- session-scoped caching for All, A, B, C, Mastered, and search result pages;
- optimistic Level and Mastered mutations without a full list refresh;
- card-level editing from the back of a vocabulary card;
- a wider, equal-width responsive vocabulary grid.

It does not add local/Sites synchronization, edit import metadata, or change
pronunciation asset management.

## Query cache

The vocabulary controller owns an in-memory cache keyed by normalized query
state: Level, Mastered scope, search text, and cursor. Cached pages are
session-only and are never written to browser storage.

On first access, the controller fetches from D1 normally. On a repeated query,
it renders the cached page immediately and revalidates it in the background.
Search results use the same cache but remain limited to the current page
session. Concurrent or stale responses must not overwrite a newer query.

Successful word mutations patch or evict the affected word in every cached page
whose membership can be determined. A background revalidation may correct page
fill after an item leaves a filtered page, but it must not blank the grid.

## Optimistic Level and Mastered updates

Level and Mastered controls update the visible card and query caches
immediately, then persist through the existing D1 update endpoint.

- All keeps the card and updates its badges and dots.
- A, B, or C removes a card when the new Level or Mastered state excludes it.
- Mastered removes a card when Mastered is cleared.
- A word keeps its A/B/C Level when Mastered changes.

The mutation must not trigger a full list refresh. On persistence failure, the
controller restores the previous record and cache membership, then presents a
clear retryable error. Repeated actions on one word are serialized so an older
response cannot overwrite a newer choice.

## Word editor

The back of each card gains a circular pencil button in its top-right corner.
The control uses the current warm paper palette, soft border, and restrained
icon styling. Clicking it stops card-flip propagation and opens an accessible
editor dialog.

The editor exposes only:

1. Word
2. Part of Speech
3. Level A/B/C
4. Mastered
5. Chinese Meaning
6. English Definition
7. IELTS Example
8. Register
9. Sentence Patterns
10. Collocations
11. Synonyms
12. Notes

Word is required and Level must be A, B, or C. Every other text field may be
empty. Sentence Patterns, Collocations, and Synonyms accept one item per line
and are stored as string arrays.

Fields omitted from the editor, including Topic, IELTS Usage, Learning Action,
Source, Source Key, and pronunciation metadata, remain unchanged when saving.
Empty editable fields are saved as empty values and produce neither content nor
empty labels on either side of the card.

Saving disables duplicate submission and shows a restrained `Saving…` state.
On success, the dialog closes, the returned D1 record replaces the word in all
relevant caches, and a brief `Saved` acknowledgement appears. The list is not
refetched. On failure, the dialog stays open with the user's draft intact and a
retryable error.

## Layout

Vocabulary uses a wide container comparable to Reading, capped near 1500px.
The grid uses equal-width cards:

- desktop: four columns;
- tablet: three columns;
- phone: one column.

The front face keeps its existing appearance. The back face uses compact
two-column placement only for short metadata when the card has enough space.
Definition, Example, Sentence Patterns, Collocations, Synonyms, and Notes span
the full card width. Narrow cards fall back to a single-column detail flow.
Card widths remain equal within each row; height may grow with content.

## Accessibility and interaction

- The edit button has a word-specific accessible label and keyboard focus
  treatment.
- The dialog traps focus, closes with Escape, restores focus to its triggering
  button, and labels validation and save errors.
- Level and Mastered controls retain their pressed-state semantics.
- Loading cached or background data never removes keyboard focus or blanks the
  existing result grid.

## Focused verification

Testing is intentionally scoped to the changed behavior:

- controller tests for cache hits, stale response protection, cache patching,
  optimistic rollback, and filtered-page membership;
- editor tests for field mapping, blank-field omission, array parsing,
  successful save, and failure preservation;
- existing vocabulary API tests for partial updates and retained omitted fields;
- one Sites production build after the focused tests pass.

Avoid unrelated full-suite review or repeated browser passes unless a focused
test or build exposes a regression.
