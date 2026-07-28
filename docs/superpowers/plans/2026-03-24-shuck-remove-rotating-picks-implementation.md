# Shuck Remove Rotating Picks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the `Rotating picks` Lexicon feature from the active product implementation while preserving the rest of the Vocabulary workflow.

**Architecture:** This is a frontend-only cleanup in `public/index.html`. Remove the Lexicon featured block, the supporting CSS and animation class, the pick-tracking state, and the render branches that populate the extra region. Keep search, tag filters, and the main word grid unchanged.

**Tech Stack:** Static HTML/CSS/JS in `public/index.html`, Node test runner via `npm test`

---

### Task 1: Remove Rotating Picks Implementation

**Files:**
- Modify: `public/index.html`
- Test: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Use presence checks as a red-phase proxy for this UI-only removal:

```bash
rg -n "Rotating picks|lexicon-picks|lexiconPickIds|refreshLexiconPicks|lexicon-pick" public/index.html
```

- [ ] **Step 2: Run the surrogate to verify it fails**

Run:

```bash
rg -n "Rotating picks|lexicon-picks|lexiconPickIds|refreshLexiconPicks|lexicon-pick" public/index.html
```

Expected: PASS with matches because the feature is still present.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to remove:
- the `Rotating picks` block in Lexicon
- `lexicon-picks*` CSS rules
- the `lexicon-pick` animation class
- `lexiconPickIds`
- `refreshLexiconPicks()`
- random featured-card rendering logic in `renderWords()`
- feature-specific refresh calls in Lexicon flow

- [ ] **Step 4: Run the surrogate to verify the feature is gone**

Run:

```bash
rg -n "Rotating picks|lexicon-picks|lexiconPickIds|refreshLexiconPicks|lexicon-pick" public/index.html
```

Expected: FAIL with exit code `1` because no matches remain.

- [ ] **Step 5: Run automated verification**

Run:

```bash
export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"; npm test
```

Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add public/index.html
git commit -m "refactor: remove rotating picks from lexicon"
```
