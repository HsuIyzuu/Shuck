# Shuck Remove Rotating Picks Design

Date: 2026-03-24
Status: Approved in brainstorming, pending implementation plan

## Context

The Vocabulary Lexicon recently gained a `Rotating picks` feature intended to make browse mode feel more alive.

The feature is currently implemented only in the frontend and affects:

- Lexicon header layout
- an extra featured-card area
- supporting CSS
- random selection state and render logic

The user has reviewed the result and decided the feature should be removed entirely from the active product.

## Goal

Remove `Rotating picks` from the working product implementation so the Lexicon returns to a single, deterministic browse surface.

The removal should affect only active code. Historical documentation should remain intact.

## Non-Goals

- rewriting old specs or execution-log history
- redesigning the Lexicon beyond what is needed to remove the feature
- changing backend routes or persistence

## Chosen Approach

Use complete implementation removal rather than hiding the feature.

### Why

- avoids dead state and dead rendering paths
- reduces complexity in an already large single-file frontend
- restores a simpler Lexicon interaction model

## Scope

### Remove

- the `Rotating picks` UI block in Lexicon
- the refresh button for picks
- the `lexicon-picks*` CSS rules
- the `lexicon-pick` animation class
- `lexiconPickIds`
- `refreshLexiconPicks()`
- random-pick logic inside `renderWords()`
- any call sites that only exist to refresh pick state

### Keep

- Lexicon search
- tag filters
- main word-card rendering
- empty state behavior
- all other Vocabulary workflows

## Expected Result

Lexicon should render as:

- search area
- tag filters
- one main word grid
- existing empty state when no results exist

There should be no random featured section and no duplicate rendering of featured cards.

## Verification

Implementation should be verified by:

- confirming `Rotating picks` no longer appears in the served HTML
- confirming Lexicon still renders and filters correctly
- running the automated test suite after the frontend change
