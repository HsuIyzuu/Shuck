# Shuck Vocabulary Frontend Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refine the Vocabulary frontend so Input feels more orderly, Draft Review supports faster repeated editing, duplicate review stops obstructing editing, status becomes more observable, and Lexicon becomes denser and more engaging for browse/review.

**Architecture:** Keep the existing single-file frontend in `public/index.html` and implement the polish pass by tightening the Vocabulary-specific HTML, CSS, and client-side state. Avoid backend API changes unless verification reveals a frontend-facing gap. Use small state additions for duplicate-summary expansion, status presentation, and Lexicon rotating picks.

**Tech Stack:** Static HTML/CSS/JS in `public/index.html`, Node HTTP server in `server.js`, Node test runner in `tests/api/vocab-drafts.test.js`

---

### Task 1: Lock In Current Vocabulary Behavior Before Layout Changes

**Files:**
- Verify: `public/index.html`
- Verify: `server.js`
- Verify: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Capture the pre-change UI checklist**

Record the behaviors that must still work after the polish pass:
- Entry bar still requires `word` and `part_of_speech`
- `Smart Paste` still copies prompt, parses JSON, and creates draft cards
- `Manual Add` still creates draft cards
- `Confirm selected` still saves selected drafts into Lexicon
- `Discard group` still clears the active review group
- Lexicon search and tag filters still work

- [ ] **Step 2: Review existing automated coverage**

Inspect the current API tests and confirm the backend already covers confirmed-draft deletion behavior well enough that this pass can remain frontend-focused.

- [ ] **Step 3: Run the targeted automated baseline**

Run: `npm test -- --test-name-pattern='confirm removes selected drafts|confirm grouped drafts'`
Expected: PASS

- [ ] **Step 4: Commit planning checkpoint**

```bash
git add docs/superpowers/specs/2026-03-24-shuck-vocabulary-frontend-polish-design.md docs/superpowers/plans/2026-03-24-shuck-vocabulary-frontend-polish-implementation.md
git commit -m "docs: plan vocabulary frontend polish"
```

### Task 2: Rebuild Input Hierarchy and Observable Status

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Document the red-phase UI failures directly in this task:
- Entry bar still feels split between primary inputs and a competing workflow card
- status is still embedded in a low-visibility helper area
- Smart Paste and Manual Add do not yet feel visually coordinated

- [ ] **Step 2: Verify current UI fails that checklist**

Inspect the current Vocabulary markup and styles in `public/index.html` and confirm those conditions are true before editing.

- [ ] **Step 3: Write minimal implementation**

Update Vocabulary-specific HTML, CSS, and JS to:
- turn the Input resting state into a cleaner intake desk
- regroup `Word`, `Part of speech`, and the main action row
- move status into a dedicated, more visible status block
- preserve idle / in-progress / success / failure messaging
- unify the visual rhythm of Smart Paste and Manual Add

- [ ] **Step 4: Run manual verification**

Run the app and verify:
- Input first impression is calmer and more orderly
- status is easy to notice without overwhelming the layout
- Smart Paste and Manual Add feel like parts of one system

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: polish vocabulary input hierarchy"
```

### Task 3: Replace Sticky Duplicate Review With Expandable Summary

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Capture the current UX problem:
- duplicate review remains visually present during editing and interferes with dense draft work

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect the current DOM/CSS and confirm duplicate review is rendered as a persistent visible block near the top of Draft Review rather than a compact summary with explicit expansion.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- replace the current duplicate strip with a compact duplicate summary block
- default it to collapsed summary state
- add expand / collapse behavior
- keep likely-duplicate versus related-entry labeling clear
- keep the interaction keyboard reachable

- [ ] **Step 4: Run manual verification**

Run the app and verify:
- duplicate review no longer occupies constant editing space
- the summary is still noticeable
- expand / collapse works with mouse and keyboard

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: streamline duplicate review in drafts"
```

### Task 4: Increase Draft Review Editing Efficiency

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Capture the current dense-editing problems:
- draft cards still take too much vertical space
- headers and selection state are not concise enough for repeated review
- field grouping does not yet maximize scan speed

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect the current draft editor markup and CSS to confirm those limitations before editing.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- tighten draft card headers and control rhythm
- reinforce the compact-column versus long-form-column split
- improve alignment across repeated cards
- preserve all current edit and confirm behaviors

- [ ] **Step 4: Run manual verification**

Run the app and verify:
- multiple draft cards are easier to scan and edit consecutively
- the denser layout remains readable
- confirm and discard actions remain obvious

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: improve draft review editing density"
```

### Task 5: Densify Lexicon and Add Rotating Picks

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Capture the current Lexicon gaps:
- browsing layout is still more static than necessary
- cards could fit more useful information without becoming cluttered
- empty-search browse mode does not yet encourage lightweight review

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect current Lexicon markup and render logic and confirm there is no rotating featured set, no refresh affordance, and card density can still improve.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- refine Lexicon search/filter layout and spacing
- tune word-card hierarchy for faster scan
- add `Rotating picks` behavior when search is empty
- refresh picks on Lexicon entry and explicit refresh action
- add restrained animation for featured-card reshuffle or reveal
- disable rotating picks during active search results

- [ ] **Step 4: Run manual verification**

Run the app and verify:
- Lexicon is denser but still readable
- rotating picks appear only when search is empty
- picks can refresh and visually update
- search results remain deterministic once searching starts

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: polish vocabulary lexicon browsing"
```

### Task 6: Final Verification and Execution Log

**Files:**
- Modify: `docs/superpowers/logs/2026-03-21-shuck-execution-log.md`
- Verify: `public/index.html`
- Verify: `server.js`
- Verify: `tests/api/vocab-drafts.test.js`

- [ ] **Step 1: Run automated verification**

Run: `npm test`
Expected: PASS

- [ ] **Step 2: Run manual smoke checks**

Verify:
- Entry bar validation still works
- Smart Paste copy / clear / parse still works
- Manual Add still creates draft cards
- duplicate summary expands and collapses correctly
- draft confirmation still clears the active group and updates Lexicon
- Lexicon search and tag filters still work
- rotating picks only appear without search input

- [ ] **Step 3: Update the execution log**

Add a concise entry describing the frontend polish implementation and verification outcome.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/logs/2026-03-21-shuck-execution-log.md
git commit -m "docs: log vocabulary frontend polish execution"
```
