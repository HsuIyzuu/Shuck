# Shuck Reading Reader Layout Refinement Design

Date: 2026-04-27

## Goal

Refine the Reading experience so it behaves more like a true reader with marginal annotations, rather than a generic feature panel with note utilities attached.

This change is not about adding new annotation capabilities. The annotation data model and backend APIs already exist. The goal is to reshape the layout, interaction model, and reading rhythm so the interface feels like a reading surface first.

## Problem Statement

The current implementation is functionally correct, but the interaction model still feels too much like an app dashboard:

- the reading column is too constrained
- the side rails behave like stacked utility lists
- rail items expose too much metadata that is not useful while reading
- annotation actions are too tied to the rails instead of the text
- the overall composition does not feel close enough to the previously approved reader mockup

The user preference is clear:

- prioritize the reading experience
- keep marginal notes visually near the source text
- use the rails as reader margins, not as generic note cards

## Confirmed Scope

- Increase the available width for the Reading screen so the reader can breathe.
- Keep a three-column reader layout on larger screens:
  - left marginal note rail
  - center reading column
  - right marginal note rail
- Use annotation numbering based on text order in the material.
- Show annotation numbers in the text as small superscript-style markers attached to highlighted ranges.
- Remove source-text excerpts from the marginal rails.
- Remove offset display from the rails.
- Show annotation content in the rails using annotation number plus note body only.
- Position rail notes near the corresponding source location in the text instead of tightly stacking them as a normal list.
- If nearby notes would collide, push later notes downward while preserving source order.
- Clicking a text annotation opens a floating popover near the text for `Edit` and `Delete`.
- Rails remain visible as persistent context, but actions are owned by the text popover.
- Clicking a rail note should still focus or scroll to the corresponding text annotation.

## Out of Scope

- New backend API work
- New annotation schema changes
- Annotation connector lines between text and rails
- Freeform drag positioning for notes
- Dynamic side switching of notes between left and right rails
- Rich text notes
- Global note management

## UX Direction

### Reader First

The page should read like a document viewer with margins, not like a settings panel.

The center column is the primary experience. The rails are supporting structure.

That means:

- more width for the full reading workspace
- more visual calm in the side rails
- less list-like chrome
- less metadata competing with the text

### Annotation Roles

Each annotation has three synchronized representations:

1. **Text highlight**
   - indicates the selected source range
   - includes a small annotation number marker

2. **Marginal note**
   - shows annotation number and note content
   - lives in the nearest feasible vertical position in a side rail
   - does not expose raw source text

3. **Text popover**
   - appears when the user clicks the text annotation
   - contains the note content plus `Edit` and `Delete`

The rail is for persistent orientation. The popover is for action.

## Layout Design

### Width Strategy

The current reading workspace is too narrow because it inherits the general page constraints used by the rest of the app.

The refined reader should:

- allow a wider maximum width than the other feature areas
- give the center reading column noticeably more room
- keep the side rails wide enough to hold real marginal notes without truncation pressure

Recommended layout intent on large screens:

- left rail: stable marginal width
- center reader: clearly dominant width
- right rail: stable marginal width

This should feel like an opened annotated page, not a narrow app card squeezed between utilities.

### Desktop Composition

Large-screen structure:

- left rail
- center reader
- right rail

The center reader should have:

- warm paper-like surface
- distinct shell that reads as the main document body
- subtle top line / reading context if needed
- generous inner padding

The rails should feel like page margins:

- lighter visual weight than the main reader
- quieter containers
- positioned note items rather than ordinary stacked cards

### Narrow Screens

On narrower widths, the layout still collapses to one column.

Order:

- reader first
- notes below

The positioned-note behavior does not need to remain spatially mapped on narrow screens. In that mode, notes can fall back to normal ordered blocks.

## Annotation Numbering

Annotations are numbered in source order:

- first annotation in the material = `1`
- second = `2`
- third = `3`

This numbering should be derived from the ordered annotation list for the current material.

The number should appear:

- in the text marker attached to the highlight
- in the corresponding marginal note
- in the active popover context when needed

The number is the primary cross-reference. Offset values should not be visible in the UI.

## Text Annotation Behavior

### In-Text Appearance

The selected range remains softly highlighted.

Each highlight also gets a compact number marker, visually like a footnote cue or marginal reference marker.

The marker should:

- remain readable without overwhelming the line
- work even when multiple annotations exist in nearby passages
- clearly indicate the mapping between text and rail note

### In-Text Click

Clicking the text annotation should:

- activate that annotation
- emphasize the matching rail note
- open a floating popover near the text

The popover contains:

- note body
- `Edit`
- `Delete`

The rail note itself should not contain edit/delete controls.

## Marginal Rail Behavior

### Content

Each rail note shows only:

- annotation number
- annotation text

It should not show:

- selected source excerpt
- offsets
- extra metadata

### Positioning Model

Marginal notes should be placed according to the approximate vertical position of the corresponding highlight inside the reading column.

Implementation model:

1. Measure each annotation highlight in the reading body.
2. Convert its top position into a target Y coordinate relative to the reader container.
3. Map the annotation into a target rail and desired top position.
4. Walk annotations in source order.
5. If the next note would overlap the previous placed note, push it downward until it clears.

This preserves two critical properties:

- notes remain visually close to their source
- notes remain readable without collisions

### Ordering Rule

When collisions happen, notes still appear in source order.

The UI should never reorder notes out of text order just to satisfy visual proximity.

## Rail Assignment

Notes continue to be assigned across left and right rails in a simple deterministic pattern.

Recommended v1 rule:

- assign ordered annotations alternately left/right

This is acceptable because the stronger “closeness” effect comes from vertical positioning, not from choosing a mathematically optimal side.

## State Synchronization

Each annotation has one active state shared across:

- text highlight
- text number marker
- rail note
- popover

When active:

- the text highlight becomes more prominent
- the rail note becomes visually emphasized
- the popover appears near the text annotation

## Interaction Rules

### Creating a Note

Creation remains lightweight:

1. user selects text
2. nearby `Add note` action appears
3. clicking it opens the minimal create form
4. user saves
5. annotation appears in text with number marker and in the rail with matching number

### Editing a Note

Editing happens from the text popover only.

This preserves the rail as a passive reading aid rather than turning it into a control panel.

### Deleting a Note

Deleting also happens from the text popover only.

After deletion:

- highlight disappears
- number marker disappears
- rail note disappears
- numbering should be recomputed from source order so the UI remains contiguous

## Implementation Notes

### Frontend Refactor Direction

The current implementation already separates some annotation helper logic into `public/reading-annotations.js`.

This refinement should extend that separation where useful:

- number assignment helpers
- rail placement helpers
- collision-avoidance helpers
- reader empty-state helpers if touched

That keeps layout math out of ad hoc inline DOM code where possible.

### Placement Calculation

The rail placement should be recalculated when:

- a material is opened
- annotations are created
- annotations are edited or deleted
- the viewport changes enough to alter layout
- font or container width changes cause highlight positions to move materially

This does not need a heavy layout engine. A deterministic recompute pass is enough.

## Error Handling

If precise positioned placement fails for any reason:

- the reader must remain usable
- annotations should fall back to an ordered vertical list inside the rail

Reading quality degrades, but functionality remains intact.

## Accessibility

- number markers must remain visible and understandable
- active state should not rely on color alone
- rail notes should be keyboard focusable
- opening the popover from a text annotation should keep focus behavior predictable
- editing and deleting from the popover must be keyboard reachable

## Testing Strategy

### Pure Logic Tests

Add or extend frontend tests for:

- annotation numbering by source order
- rail empty-state / helper logic if changed
- rail placement collision handling
- fallback ordering preservation when collisions occur

### Manual Verification

Manual verification should confirm:

- the reading workspace is visibly wider
- text feels like the dominant surface
- rail notes do not show source excerpts or offsets
- annotations display source-order numbers
- clicking text annotations opens the action popover
- rails show the matching numbered notes
- nearby annotations are pushed down rather than overlapping
- narrow-screen fallback remains readable

## Success Criteria

This refinement is successful when:

- the user experiences the page as a reader first
- marginal notes feel attached to the text rather than collected in a utility list
- annotation numbering makes cross-referencing immediate
- edit/delete actions stay close to the text instead of cluttering the rails
- the wider composition gives the reading surface enough room to feel intentional
