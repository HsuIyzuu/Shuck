# Shuck Writing Revisions Design

## Goal

Add a manual revision mode for IELTS Writing submissions. A user can open a saved submission, mark grammar corrections inline like Word revisions, and attach improvement notes in the side margins using the same spatial idea as Reading annotations.

The first version is manual only. AI-generated revision suggestions are out of scope for this design, but the data model should leave room to add them later.

## User Flow

1. The Writing history list remains compact.
2. Expanding a submission shows the existing details: task, type, source, question, images, essay, score, and editable improvement suggestion.
3. A new `Revise` action opens Revision mode for that submission.
4. Revision mode shows:
   - the original question and task images above or near the essay context;
   - the essay in the center;
   - left and right note rails beside the essay;
   - a compact toolbar with `Replace`, `Delete`, `Insert`, `Comment`, and `Save`.
5. The user selects text in the essay and applies a revision action.
6. Saving returns to the submission detail view, where the revised essay renders with inline revision marks and side notes.

## Revision Behavior

### Replace

The user selects an existing text range and enters replacement text.

Display:
- original selected text as a red deletion with strikethrough;
- replacement text as a green insertion immediately after the deleted text.

Use this for most grammar corrections.

### Delete

The user selects an existing text range and marks it deleted.

Display:
- selected text as a red deletion with strikethrough;
- no side note unless the user also creates a comment.

### Insert

The user places the cursor or selects a zero-width position and enters inserted text.

Display:
- inserted text as a green insertion at that offset.

If the browser selection API cannot reliably capture a collapsed cursor in the first implementation, allow the user to select a nearby word and choose whether the insertion goes before or after that selection.

### Comment

The user selects an existing text range and writes a note.

Display:
- the selected range gets a numbered inline marker;
- the note appears in the side rails, not inline;
- notes are sorted by essay position and alternated left/right by order.

Comments are for better phrasing, grammar explanations, or reusable writing patterns.

## Data Model

Use independent Writing Revision data rather than reusing Reading annotations.

Add a `writing_revisions` table:

```sql
CREATE TABLE IF NOT EXISTS writing_revisions (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id   INTEGER NOT NULL,
  revision_type   TEXT NOT NULL,
  selected_text   TEXT,
  replacement_text TEXT,
  note            TEXT,
  start_offset    INTEGER NOT NULL,
  end_offset      INTEGER NOT NULL,
  created_at      TEXT DEFAULT (datetime('now')),
  updated_at      TEXT DEFAULT (datetime('now'))
);
```

Allowed `revision_type` values:
- `replace`
- `delete`
- `insert`
- `comment`

Offset rules:
- offsets are measured against the original saved essay text;
- `replace`, `delete`, and `comment` require `start_offset < end_offset`;
- `insert` may use `start_offset === end_offset`;
- `selected_text` must match the original essay slice for non-insert revisions;
- overlapping text-changing revisions should be rejected in version one to keep rendering predictable;
- comments may overlap text-changing revisions if needed, but should not overlap another comment in version one.

## API

Add submission-scoped revision endpoints:

- `GET /api/submissions/:id/revisions`
  Returns revisions sorted by `start_offset`, then `id`.

- `POST /api/submissions/:id/revisions`
  Creates one revision after validating offsets and selected text against the submission essay.

- `PUT /api/writing-revisions/:id`
  Updates editable fields for an existing revision. For version one, allow changing `replacement_text` and `note`; changing offsets can be added later if needed.

- `DELETE /api/writing-revisions/:id`
  Removes one revision.

When deleting a submission, delete its writing revisions too.

## Frontend Architecture

Create a small Writing Revision module rather than adding all logic inline to the existing Writing script.

Suggested file:

- `public/writing-revisions.js`

Responsibilities:
- sort revisions by source position;
- validate client-side overlap before sending;
- segment original essay into renderable parts;
- render inline deletion and insertion marks;
- number comment revisions by source order;
- distribute comment notes across left and right rails;
- calculate rail placement using the same general strategy as Reading annotations.

The existing `public/index.html` owns:
- showing and hiding Revision mode;
- loading revisions for the active submission;
- calling DB methods;
- wiring toolbar actions to the module helpers.

## Rendering

Revision mode and saved display should render from the original essay plus revision records. Do not mutate the stored `submissions.essay` text.

Inline styling:
- deletion: red text, light red background, strikethrough;
- insertion: green text, light green background;
- comment marker: small numbered marker tied to the side note.

Side notes:
- only comments appear in side rails;
- side notes are ordered by source position;
- note 1 left, note 2 right, note 3 left, and so on;
- clicking a note focuses or scrolls to the matching essay marker;
- clicking a marker highlights the note.

Mobile behavior:
- collapse rails below the essay, matching Reading's responsive behavior;
- keep inline revision marks visible.

## Error Handling

Show direct alerts or inline status messages for:
- no text selected for `Replace`, `Delete`, or `Comment`;
- empty replacement text for `Replace`;
- empty insertion text for `Insert`;
- empty note for `Comment`;
- stale offsets when the essay text no longer matches the selected text;
- overlapping text-changing revisions.

## Testing

Backend tests:
- create/list/delete writing revisions for a submission;
- validate selected text against essay offsets;
- reject overlapping text-changing revisions;
- cascade-delete revisions when deleting a submission;
- reject unknown `revision_type`.

Frontend tests:
- segmentation preserves original essay order;
- replace renders deletion then insertion;
- delete renders deletion only;
- insert renders inserted text at a zero-width offset;
- comment numbering follows source order;
- comments distribute left/right by order;
- Writing history exposes `Revise` and loads saved revisions.

## Non-Goals

- AI-generated writing corrections.
- Rich-text essay editing.
- Accept/reject individual revisions.
- Rewriting the existing Reading annotation module.
- Migrating old submissions into a new essay format.
