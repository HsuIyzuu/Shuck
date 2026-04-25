# Shuck Reading Annotations Design

Date: 2026-04-25

## Goal

Add lightweight reading annotations to Shuck so a user can select any continuous text range in a reading material, attach a note to that exact range, and see those notes again when reopening the same material.

This feature is scoped to the current material only. It does not include export, search, or a global annotation library.

## Confirmed Scope

- Users can select any continuous range in the reading body.
- Each annotation points to exactly the text the user selected.
- Annotations persist for the same material and reappear when that material is reopened.
- Users can create, view, edit, and delete annotations.
- The reading screen shows persistent annotation rails on both the left and right sides.
- Annotation creation UI is intentionally minimal:
  - selection popover with `Add note`
  - note form with only a textarea, `Save`, and `Cancel`
- Annotation detail UI is also minimal:
  - note content
  - `Edit`
  - `Delete`

## Out of Scope

- Global annotation search or management
- Exporting annotations
- Annotation color customization
- Automatic anchor repair after article content changes
- Overlapping annotations
- Editing the highlighted text range after creation

## UX Design

### Reading Layout

The desktop reader becomes a three-column layout:

- left annotation rail
- center reading panel
- right annotation rail

The center panel remains the primary reading surface. The side rails are always visible and list saved annotations for the current material.

On smaller screens, the layout collapses into a single-column flow:

- reading panel first
- annotation lists below

This avoids squeezing the text column too aggressively on mobile.

### Creating an Annotation

1. The user selects text inside the reading body.
2. If the selection is valid, a small floating popover appears near the selection with one action: `Add note`.
3. Clicking `Add note` opens a compact note form.
4. The form contains:
   - a textarea for the note
   - `Save`
   - `Cancel`
5. Saving creates the annotation, highlights the selected text, and adds the note to one of the side rails.

### Viewing an Annotation

After saving:

- the selected text is shown with a soft highlight
- clicking the highlight opens the annotation card
- clicking the matching item in a side rail opens the same card

The card shows only:

- the note text
- `Edit`
- `Delete`

### Editing an Annotation

Editing changes only the note text. It does not change the selected range.

If the user wants a different range, they must delete the annotation and create a new one.

### Deleting an Annotation

Deleting removes:

- the persisted annotation record
- the text highlight
- the side-rail entry

Deletion should require confirmation.

## Annotation Model

Each annotation belongs to one material and stores the minimum data needed to rebuild the highlight:

- `id`
- `material_id`
- `selected_text`
- `start_offset`
- `end_offset`
- `note`
- `created_at`
- `updated_at`

## Persistence Strategy

The anchor model is offset-based inside the material content:

- `start_offset` is the inclusive character offset in the full material text
- `end_offset` is the exclusive character offset in the full material text

This is the shortest stable path for the current reader because materials are plain text and are rendered from stored content.

### Stability Guarantee

This version guarantees stable restoration only when the material content remains unchanged.

If the material text changes after annotations are created, annotation offsets may no longer point to the intended content. This version does not attempt to re-anchor or repair annotations automatically.

## Side-Rail Behavior

Both rails are always visible on desktop and both show current-material annotations.

To keep the implementation simple and visually balanced, annotations are:

1. sorted by `start_offset`
2. distributed by alternating index between the left and right rail

This avoids more complex spatial positioning logic while still keeping both rails populated.

## Rendering Strategy

The current reader renders each word as an individually clickable span for vocabulary capture. That rendering pattern conflicts with native text selection and annotation anchoring.

The reader should be refactored so that:

1. the material is treated as one continuous text source
2. annotations are loaded for the active material
3. the content is segmented into plain-text slices and highlighted slices using stored offsets
4. only the highlighted slices are wrapped in annotation elements

This keeps browser text selection usable and makes offset math deterministic.

Vocabulary capture from the reader should continue to work, but it must no longer depend on every word being pre-wrapped.

## Selection Rules

A selection is valid only when:

- it is inside the reading body
- it is not empty
- it is not only whitespace
- it maps cleanly to content offsets
- it does not overlap any existing annotation range

If the selected range overlaps an existing annotation, the UI should reject creation and tell the user to remove the existing annotation first.

## API Design

Add annotation endpoints scoped to reading materials:

- `GET /api/materials/:id/annotations`
- `POST /api/materials/:id/annotations`
- `PUT /api/annotations/:id`
- `DELETE /api/annotations/:id`

### Request/response behavior

`POST /api/materials/:id/annotations`

- input: `selected_text`, `start_offset`, `end_offset`, `note`
- validates range and overlap
- returns the created annotation

`PUT /api/annotations/:id`

- input: `note`
- updates only the note text and `updated_at`

`DELETE /api/annotations/:id`

- removes the annotation

`GET /api/materials/:id/annotations`

- returns annotations for one material sorted by `start_offset`

## Data Storage

Add a new `annotations` table:

- `id INTEGER PRIMARY KEY AUTOINCREMENT`
- `material_id INTEGER NOT NULL`
- `selected_text TEXT NOT NULL`
- `start_offset INTEGER NOT NULL`
- `end_offset INTEGER NOT NULL`
- `note TEXT NOT NULL`
- `created_at TEXT NOT NULL`
- `updated_at TEXT NOT NULL`

Recommended index:

- index on `material_id`

Foreign-key style ownership is logical even if the current SQLite setup does not enforce full relational constraints.

## Error Handling

The UI should handle these cases clearly:

- invalid selection
- empty note submission
- overlapping range
- annotation not found during edit/delete
- failure to restore a malformed annotation

Malformed annotations should fail safely:

- skip rendering the broken highlight
- keep the rest of the reader usable

## Accessibility

- highlights must remain visibly distinct without relying on hover alone
- annotation list items should be keyboard focusable
- opening a note card from either highlight or side rail should move focus into the card
- edit/delete controls must be keyboard reachable
- selection popover and annotation card should work without requiring precision pointer input

## Testing Strategy

### API tests

Add server tests covering:

- create annotation for a material
- reject overlapping annotations
- update note text
- delete annotation
- list annotations in offset order

### Frontend tests

Add frontend tests covering:

- rendering highlighted text from annotation offsets
- rebuilding highlights after reopening a material
- splitting annotations into left/right rails
- editing a note updates visible UI
- deleting a note removes highlight and rail entry

### Manual verification

Manual verification should confirm:

- selecting text opens the `Add note` action
- saving creates both highlight and rail entry
- reopening the material restores annotations
- clicking a highlight and clicking a rail item both open the same note content
- mobile layout remains usable when rails collapse below the reader

## Implementation Notes

- Keep the first version minimal and reliable.
- Do not build a global notes system yet.
- Do not add complex layout rules for rail positioning in v1.
- Do not attempt fuzzy re-anchoring in v1.

## Open Constraints Accepted For V1

- annotations break if the underlying material text changes
- annotation ranges cannot overlap
- changing the highlighted range requires delete-and-recreate

These are acceptable tradeoffs for the first shipped version because they keep the feature small, understandable, and consistent with the current plain-text reader architecture.
