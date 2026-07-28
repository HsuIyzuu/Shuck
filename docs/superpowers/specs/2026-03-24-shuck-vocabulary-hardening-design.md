# Shuck Vocabulary Hardening Design

Date: 2026-03-24
Status: Approved in brainstorming, pending implementation plan

## Context

The current Vocabulary UI is visually aligned with the intended Shuck direction, but several interaction details are still under-hardened:

- the `Input / Lexicon` view switch behaves visually like tabs without full tab semantics
- icon-only controls in Lexicon rely too much on visual context
- duplicate review expand/collapse needs stronger ARIA wiring
- some tiny interactive elements are difficult to use on touch devices
- status updates should remain observable without changing the current visual design

This task is a hardening pass, not a redesign.

## Goal

Improve the Vocabulary interface for semantics, labels, ARIA, and keyboard behavior while preserving the current visual presentation and interaction structure.

## Non-Goals

- changing the visual design direction
- rearranging Vocabulary layout
- reworking content density
- changing backend APIs or data flow
- modifying non-Vocabulary modules

## Chosen Approach

Apply an in-place semantic and interaction hardening pass to the existing Vocabulary UI.

### Why

- fixes real accessibility and keyboard issues
- keeps the current visual style intact
- avoids reopening the broader front-end design work

## Scope

### 1. Vocabulary Subtabs

The `Input / Lexicon` control should become a semantically correct tab system.

Required changes:

- add `role="tablist"` to the container
- add `role="tab"` to each subtab button
- keep `aria-selected` accurate
- connect tabs to panels using `aria-controls`
- give the panels appropriate ids and roles

This should preserve the current appearance while improving assistive technology behavior.

### 2. Duplicate Review Summary

The duplicate review toggle should be more explicit and accessible.

Required changes:

- keep `aria-expanded` in sync with the actual state
- connect the button to the controlled list with `aria-controls`
- make the collapsed and expanded state unambiguous to assistive technologies
- preserve keyboard reachability

### 3. Icon-Only and Tiny Controls

Lexicon card actions should be understandable without relying on color, icons, or hover titles alone.

Required changes:

- add explicit `aria-label` values to icon-only controls such as speaker and delete
- ensure tag toggles expose a readable name and state
- enlarge the click/tap area for tiny controls without making the visible UI noticeably bulkier

The visual mark can remain small as long as the interactive target becomes more usable.

### 4. Status Banner

The current status banner should remain visually quiet, but its accessibility behavior should stay intentional.

Required changes:

- preserve the current live-region pattern
- ensure updates are appropriate for progress, success, and error messaging
- do not redesign the banner visually

## Expected Result

After implementation:

- `Input / Lexicon` behaves like a real tab interface for assistive technologies
- duplicate summary expand/collapse is more robust
- Lexicon action controls are understandable and easier to use
- keyboard and touch interaction is more reliable
- the page still looks like the same Shuck Vocabulary UI

## Verification

Implementation should be verified by:

- checking the rendered HTML for tab/ARIA wiring
- manually verifying keyboard access for Vocabulary controls
- confirming icon-only controls expose clear labels
- running the automated test suite after the frontend changes
