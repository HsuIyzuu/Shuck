# Shuck Vocabulary Frontend Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the Vocabulary `Input` frontend so the layout, draft review experience, and duplicate strip match the newly approved UI direction without disturbing the existing Lexicon workflow.

**Architecture:** Keep the current single-file frontend structure in `public/index.html`, but tighten the Vocabulary-specific markup, styles, and client-side state transitions around `Entry bar`, `Smart Paste`, `Duplicate review`, and `Draft review`. Extend the existing request tests only where behavior changes cross the API boundary, especially around deleting confirmed drafts instead of retaining them.

**Tech Stack:** Static HTML/CSS/JS in `public/index.html`, Node HTTP server in `server.js`, Node test runner in `tests/api/vocab-drafts.test.js`

---

### Task 1: Lock In Confirmed-Draft Deletion Behavior

**Files:**
- Modify: `server.js`
- Test: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Write the failing test**

Add a request-level test that confirms `POST /api/vocab/drafts/confirm` saves the selected cards into `words` and removes those draft rows from `vocab_drafts`.

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- --test-name-pattern='confirm removes selected drafts'`
Expected: FAIL because confirmed drafts are still retained or still queryable after confirmation.

- [ ] **Step 3: Write minimal implementation**

Update the confirm handler in `server.js` so successful confirm:
- persists words first
- preserves pronunciation lookup behavior
- deletes the confirmed draft rows from `vocab_drafts`
- returns a success payload that still works with the current frontend contract

- [ ] **Step 4: Run targeted tests to verify they pass**

Run: `npm test -- --test-name-pattern='confirm removes selected drafts|confirm grouped drafts'`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add server.js tests/api/vocab-drafts.test.js
git commit -m "feat: delete confirmed vocabulary drafts"
```

### Task 2: Refine Entry Bar and Smart Paste Layout

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Document the concrete DOM and copy changes to implement:
- title becomes `Build Your Vocabulary`
- remove the standalone section description
- move workflow sentence into the Entry Bar
- place `Smart Paste`, `Manual Add`, and `Clear` under POS in one horizontal row
- add `Structured JSON` clear action
- keep Smart Paste spacing comfortable rather than compressed

Because this repo does not have frontend DOM tests yet, the red phase is a manual UI checklist captured directly in this task.

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect `public/index.html` and confirm:
- old title and subtitle still exist
- workflow copy still sits in the cream workflow card
- action buttons are not laid out per the new spec
- `Structured JSON` lacks `Clear`

- [ ] **Step 3: Write minimal implementation**

Update the Vocabulary markup, CSS, and client-side handlers in `public/index.html` to:
- apply the new title/copy structure
- tighten the Word/POS grouping
- adjust the POS dropdown arrow alignment
- move the action row under POS
- add `clearSmartPasteInput()`
- keep the Smart Paste panel visually coordinated with surrounding cards

- [ ] **Step 4: Run manual verification**

Run the app and verify in the browser:
- `Build Your Vocabulary` appears
- the old subtitle is gone
- the workflow sentence lives in the Entry Bar
- action buttons sit under POS
- `Structured JSON` has a working `Clear`

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: refine vocabulary entry bar layout"
```

### Task 3: Rebuild Duplicate Strip and Draft Review Layout

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Capture the UI behaviors that are currently wrong:
- duplicate candidates consume too much space
- duplicate review is not sticky inside the Draft Review area
- pronunciation availability can misreport as `No audio yet`
- Draft Review fields are not split into compact vs. long-form columns

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect the current DOM/CSS and confirm:
- duplicate review is a separate full card above Draft Review
- duplicate audio status is based on outdated conditions
- draft fields render in a less efficient stacked layout

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- move duplicate rendering into a compact sticky strip inside the Draft Review card
- render pronunciation availability from the real `pronunciation` object
- rebuild each draft card editor into a two-column layout
- keep styling aligned with the existing Shuck visual language

- [ ] **Step 4: Run manual verification**

Run the app and verify:
- duplicate strip remains visible while scrolling the review area
- entries with pronunciation no longer show false `No audio yet`
- draft cards use the intended two-column information split

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: refine vocabulary draft review layout"
```

### Task 4: Regression Verification and Documentation

**Files:**
- Modify: `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`
- Verify: `public/index.html`
- Verify: `server.js`
- Verify: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Run the automated suite**

Run: `npm test`
Expected: PASS

- [ ] **Step 2: Run final manual smoke checks**

Verify:
- Smart Paste copy/parse/clear still works
- Manual Add still creates review cards
- confirm saves entries and clears the active review state
- Lexicon still renders and filters correctly

- [ ] **Step 3: Update the execution log**

Add a concise log entry describing the refinement implementation and verification outcome.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/logs/2026-03-21-shuck-execution-log.md
git commit -m "docs: log vocabulary frontend refinement execution"
```
