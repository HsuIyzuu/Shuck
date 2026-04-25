# Shuck Vocabulary Frontend Polish Design

Date: 2026-03-24
Status: Approved in brainstorming, pending implementation plan

## Context

Shuck already has a working Vocabulary module with:

- an `Input` and `Lexicon` split
- `Smart Paste` and `Manual Add` intake flows
- a multi-card `Draft Review`
- a confirmed vocabulary browsing surface

The module is functionally usable, but the frontend still has clear UX problems:

- the `Input` surface does not feel orderly enough in its resting state
- the `Draft Review` is difficult to scan during repeated editing
- the duplicate-review treatment competes with editing space
- status feedback is too buried inside surrounding content
- the `Lexicon` is usable but not yet tuned for fast browsing and review

This work is a frontend polish pass on the existing Vocabulary experience. It is not a product redesign and does not change Listening, Reading, or Writing.

## Product Direction

This pass should preserve the existing Shuck visual language while making the Vocabulary module more intentional and task-matched.

The chosen direction is:

- `Input` initial state emphasizes order, alignment, and white space
- `Draft Review` emphasizes information efficiency for high-frequency editing
- `Lexicon` emphasizes information efficiency for lookup and review

The module should feel like one coherent product, but different sub-surfaces may use different density levels when the task requires it.

## Design Context Applied

This design follows the project-level context in `.impeccable.md`.

Key constraints:

- preserve the warm editorial visual language already present in Shuck
- avoid generic SaaS dashboard patterns
- avoid playful or child-oriented educational styling
- avoid flashy AI-product aesthetics
- optimize for a single primary user using the product repeatedly
- prioritize clarity, restraint, and positive momentum

## Goals

- Make the `Input` surface calmer and more structured
- Make `Draft Review` faster to scan and easier to edit repeatedly
- Move operational status into a clearer and more observable place
- Reduce duplicate-review interference during editing
- Make the `Lexicon` more useful as a daily browse and review surface

## Non-Goals

- changing the overall site navigation
- redesigning Listening, Reading, or Writing
- introducing a new design system or color palette
- turning Lexicon into a dense table or enterprise-style dashboard
- changing the underlying vocabulary workflow contract beyond what the frontend requires

## Information Density Model

Vocabulary should intentionally use different density levels by state.

### 1. Input

The `Input` resting state should feel composed and orderly.

It should:

- lead with the core word-entry controls
- use stronger alignment and grouping
- avoid visual competition between primary actions and supporting copy
- keep enough breathing room to feel elegant rather than compressed

### 2. Draft Review

`Draft Review` is the main working surface and should shift into a denser editing mode.

It should:

- foreground editable content
- reduce decorative spacing that slows repeated use
- keep card headers concise
- use consistent field placement so multiple cards can be processed quickly

### 3. Lexicon

`Lexicon` should remain compact and scan-friendly.

It should:

- support fast retrieval
- support lightweight browsing even without a search term
- surface core word information without over-expanding each card

## Layout and Interaction Design

### Input Surface

The top of the page remains the Vocabulary landing surface and should act like a clear intake desk.

Required changes:

- keep `Word` and `Part of speech` as the dominant control group
- keep action buttons in a predictable second row
- reduce the feeling that workflow guidance is a competing panel
- improve alignment, spacing rhythm, and button hierarchy
- unify the visual structure of `Smart Paste` and `Manual Add`

The page title and vocabulary sub-navigation remain, but the first view should feel cleaner and more deliberate than the current implementation.

### Status Placement

Operational status should no longer live inside a minor workflow helper area.

Required changes:

- create a dedicated status band or status block in a more observable position
- ensure status can report idle, in-progress, success, and failure states clearly
- keep the visual treatment restrained, but distinct enough to be noticed quickly

Recommended placement:

- directly below the `Entry bar`
- or between the `Entry bar` and the currently active composer/review surface

The status treatment should improve observability without becoming noisy.

### Smart Paste and Manual Add

Both input paths should feel like coordinated parts of the same system.

Required changes:

- align headings, supportive copy, and actions consistently
- reduce any feeling of ad hoc expansion panels
- keep comfortable spacing in `Smart Paste`
- keep `Manual Add` readable while preparing users for the denser review state that follows

## Draft Review Design

### Draft Editor

Each draft card should become a more efficient editor.

Required structure:

- left / compact column for short and decision-oriented fields
- right / long-form column for explanatory and sentence-length fields

Compact column priority:

- `word`
- `part_of_speech`
- `register`
- `tags`
- `synonyms`
- `chinese_meaning`

Long-form column priority:

- `english_definition`
- `ielts_usage`
- `example_sentence`
- `collocations`
- `notes`

This split should make multi-card editing more repeatable and easier to scan.

### Duplicate Review

The duplicate-review area should no longer remain as a sticky strip inside the active draft workflow.

Selected approach:

- move duplicate review to a compact, non-sticky summary block near the top of `Draft Review`
- default to a concise summary state such as a candidate count and a review affordance
- allow expansion to inspect related entries in place
- allow collapse after inspection

Why this approach was selected:

- it preserves duplicate awareness
- it does not permanently occupy editing space
- it keeps duplicate review connected to draft confirmation
- it avoids the distraction of a constantly visible sticky panel during input-heavy work

The duplicate summary should still clearly signal likely duplicates versus related entries.

### Draft Review Rhythm

The overall review area should support repeated use.

Required changes:

- compress redundant vertical padding
- make card titles, selection state, and controls easier to parse
- maintain strong field alignment across multiple cards
- ensure the active confirmation action remains easy to find

## Lexicon Design

### Core Browsing

Lexicon should remain an efficient review surface.

Required changes:

- keep search and tag filters prominent and fast to interpret
- increase useful information density without collapsing into a table
- improve card hierarchy so the eye can quickly find the word, POS, meaning, and tags
- tune spacing so more useful entries fit in view comfortably

### Rotating Picks

When there is no active search term, Lexicon should show a lightweight rotating featured set.

Required behavior:

- show a small set of randomly selected cards when search is empty
- refresh the selection on entry or explicit refresh action
- allow the selection to vary between visits
- use subtle entrance or reshuffle animation
- disable this behavior once the user starts searching, so search results remain deterministic

Purpose:

- make passive review feel more alive
- encourage repeated browsing
- add motion and variation without turning the page into a novelty surface

## Motion

Motion is allowed but must remain restrained and purposeful.

Allowed emphasis:

- light reveal or reshuffle for Lexicon rotating picks
- subtle state transitions for opening panels, expanding duplicate review, and status changes
- minimal hover or focus feedback that improves clarity

Avoid:

- theatrical page choreography
- bounce or elastic motion
- heavy animation inside dense draft-editing areas

## Accessibility and Interaction Requirements

- preserve or improve text readability
- increase contrast when needed for dense editing surfaces
- maintain or improve keyboard operability
- ensure expanded/collapsed duplicate review is keyboard reachable
- do not rely on color alone for important operational state

## Implementation Guidance

This pass should primarily modify `public/index.html` and reuse the existing frontend architecture.

If frontend behavior requires helper state for:

- duplicate-review expansion
- status presentation
- rotating Lexicon picks

that state should be added with minimal disruption to the current single-file structure.

This is a polish-and-structure pass, not a rewrite.

## Testing and Verification Expectations

Because the frontend is currently single-file and lightly tested, this work should use:

- targeted automated tests only when behavior crosses the API boundary or existing testable logic
- manual verification for layout, density, animation, and keyboard behavior

Manual verification should include:

- orderly `Input` resting state
- visible and clear status feedback during draft actions
- non-sticky duplicate summary with expand/collapse behavior
- faster-scanning `Draft Review`
- denser but readable Lexicon cards
- rotating picks behavior only when search is empty
- no regressions to save, confirm, discard, search, and filter flows
