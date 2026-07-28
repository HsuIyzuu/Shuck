# Shuck Listening Correction Design

**Date:** 2026-04-12

## Goal

Upgrade the listening auto-correction flow so it reads like a human teacher's markup instead of a raw token diff. The default result should be a manual-correction view that highlights only the meaningful edits, avoids cascading alignment noise, and gives extra visual help for name/title fragments.

## Problem

The current listening correction already improved from positional comparison to aligned replacement groups, but it still lacks three behaviors that matter for real study:

1. It does not distinguish deletion-only, insertion-only, spelling, and mishearing cases in the rendered output.
2. Proper-noun fragments such as company names are not visually grouped as one named phrase while still showing local fixes.
3. It has only one output mode, so the same view has to serve both learner-facing correction and implementation/debug inspection.

The result is usable, but still not close enough to the user's manual correction style.

## User-Facing Outcome

### Default View: Manual Correction

This becomes the default listening result.

- Correct text remains plain.
- Extra words from the learner are shown as red strikethrough only.
- Missing words from the transcript are shown as green insertions only.
- Replacements show red removal plus green correction.
- Proper-noun fragments keep local edits visible, but the whole fragment gets an underline wrapper so the learner can see it is one name/title issue.
- Error meaning comes from color and markup, not text labels.

### Secondary View: Detailed Diff

This is an optional helper view for inspection.

- It reuses the same alignment and classification result.
- It shows the same segments with more explicit technical grouping.
- It is meant for debugging and algorithm review, not as the primary study surface.

## Behavioral Rules

### Alignment

Keep the existing token-alignment foundation in `public/listening-diff.js`:

- tokenize each side
- normalize for comparison
- align with dynamic programming
- group local changes into meaningful replacement spans

This remains the base layer because it already prevents position-based drift.

### Change Classification

After alignment/grouping, classify each change segment into one of these categories:

- `extra`
  - learner side has tokens, transcript side does not
  - render as red strikethrough only
- `missing`
  - transcript side has tokens, learner side does not
  - render as green insertion only
- `spelling`
  - both sides exist, token lengths are close, and normalized edit distance is small
  - examples: `earning -> earnings`, `Dicovery -> Discovery`
- `misheard`
  - both sides exist, but the change is not a near-spelling variant
  - examples: `source -> soars`, `while -> why`
- `named-fragment`
  - this is an overlay classification for a span, not a standalone atomic token type
  - applies when a local segment is part of a proper noun / title / branded phrase

Classification should stay conservative. If the heuristics are uncertain, prefer `misheard` over inventing a more specific type.

### Proper-Noun Fragment Detection

The system should detect when adjacent change segments belong to one proper-noun phrase.

Heuristics may include:

- title-case tokens in the middle of a sentence
- abbreviations such as `Bros.`, `Co.`, `Inc.`, `U.S.`
- contiguous replacements around title-case tokens
- common organization/person/location formatting

When detected:

- keep local edits as separate small corrections where possible
- wrap the whole phrase in an underline container
- do not collapse the whole phrase into one giant replacement unless alignment leaves no better option

Desired example:

- local fixes inside the fragment remain visible
- the entire `Warner ... Discovery` range is underlined as one named phrase

## UI Structure

## Listening Result Controls

Add a lightweight mode switch above the rendered result:

- `Manual correction`
- `Detailed diff`

Rules:

- default to `Manual correction`
- preserve current compare button flow
- no extra explanatory copy unless needed for clarity

## Visual Language

The UI should stay quiet and study-oriented.

- red: extra / incorrect learner tokens
- green: missing / corrected transcript tokens
- underline: named-fragment scope
- avoid visible text badges in the manual view
- detailed diff may include slightly more explicit grouping, but should still remain compact

## Implementation Boundaries

### `public/listening-diff.js`

Extend the helper module to include:

- post-alignment change classification
- named-fragment grouping
- manual-correction renderer
- detailed-diff renderer
- a small API to select the render mode without duplicating alignment logic

The existing module should remain the single source of truth for listening diff behavior.

### `public/index.html`

Add:

- result-mode switch UI
- any incremental CSS needed for the new correction styles
- updated `compareDictation()` integration to render the default manual mode and allow switching to detailed diff

Do not restructure the overall listening layout.

### Tests

Update frontend tests to cover:

- deletion-only rendering
- insertion-only rendering
- spelling vs misheard classification on representative examples
- proper-noun underline grouping for a case like `Warner ... Discovery`
- default mode is manual correction
- detailed diff mode remains available

## Non-Goals

This iteration should not:

- introduce server-side correction logic
- use external NLP or named-entity packages
- add audio playback analysis
- add textual teacher comments per correction
- redesign the listening page beyond the result block

## Risks

### Over-classification

If the heuristics become too ambitious, the UI will feel machine-generated. Mitigation: keep categories few, and bias ambiguous replacements to `misheard`.

### Proper-Noun False Positives

Some sentence-initial capitalization may look like names. Mitigation: require multiple signals or adjacent local changes before wrapping a named fragment.

### Render Drift Between Views

If manual and detailed views build from separate pipelines, they will diverge. Mitigation: compute one normalized correction model, then render two views from that same model.

## Acceptance Criteria

- Listening comparison defaults to manual correction view.
- Extra words render as deletions only.
- Missing words render as insertions only.
- Near-spelling errors are visually handled without looking like raw token churn.
- Misheard replacements stay grouped locally and do not trigger cascading repeated diffs.
- Proper-noun fragments can show small local fixes while also being underlined as one phrase.
- Detailed diff remains available as a secondary mode.
- Existing frontend listening regression coverage passes.
