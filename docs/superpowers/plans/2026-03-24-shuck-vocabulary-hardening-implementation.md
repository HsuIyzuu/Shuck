# Shuck Vocabulary Hardening Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Harden the Vocabulary UI for semantics, labels, ARIA, and keyboard details without changing its visual design.

**Architecture:** Keep the work confined to `public/index.html`. Update the existing Vocabulary markup, CSS, and client-side state wiring so the subtab switch becomes a real tab interface, icon-only controls get explicit labels, duplicate review gets stronger ARIA relationships, and tiny controls get larger hit areas while preserving the existing look.

**Tech Stack:** Static HTML/CSS/JS in `public/index.html`, Node test runner via `npm test`

---

### Task 1: Harden Vocabulary Tabs and Panels

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Use semantic-presence checks as the red phase:

```bash
rg -n 'role="tablist"|role="tab"|aria-selected|aria-controls|role="tabpanel"' public/index.html
```

- [ ] **Step 2: Run the surrogate to verify it fails**

Run:

```bash
rg -n 'role="tablist"|role="tab"|aria-selected|aria-controls|role="tabpanel"' public/index.html
```

Expected: partial or missing matches because the current subtab system is not fully wired semantically.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- add `role="tablist"` to the Vocabulary subtab container
- add `role="tab"` to `Input` and `Lexicon`
- keep `aria-selected` accurate during tab switches
- connect tabs and panels with ids and `aria-controls`
- add `role="tabpanel"` to the controlled content panels

- [ ] **Step 4: Run the surrogate to verify it passes**

Run:

```bash
rg -n 'role="tablist"|role="tab"|aria-selected|aria-controls|role="tabpanel"' public/index.html
```

Expected: PASS with the expected semantic hooks present.

### Task 2: Harden Duplicate Summary and Icon Controls

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Use targeted presence checks:

```bash
rg -n 'duplicate-toggle-btn|aria-expanded|aria-controls|aria-label=' public/index.html
```

- [ ] **Step 2: Run the surrogate to verify it fails**

Run:

```bash
rg -n 'duplicate-toggle-btn|aria-expanded|aria-controls|aria-label=' public/index.html
```

Expected: duplicate toggle lacks full control wiring and icon-only controls are missing explicit labels.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- connect the duplicate toggle to the controlled list with `aria-controls`
- keep `aria-expanded` synchronized
- add clear `aria-label` values to icon-only controls
- expose readable state for tag toggles

- [ ] **Step 4: Run the surrogate to verify it passes**

Run:

```bash
rg -n 'duplicate-toggle-btn|aria-expanded|aria-controls|aria-label=' public/index.html
```

Expected: PASS with the required labels and ARIA relationships present.

### Task 3: Enlarge Hit Areas and Verify

**Files:**
- Modify: `public/index.html`

- [ ] **Step 1: Write the failing test surrogate**

Inspect the current tiny-control styles and document the issue:
- tag dots and icon controls have visually small and practically small targets

- [ ] **Step 2: Verify current UI fails the checklist**

Inspect the Lexicon control CSS in `public/index.html` and confirm the hit areas are below the intended mobile-friendly size.

- [ ] **Step 3: Write minimal implementation**

Update `public/index.html` to:
- enlarge the interactive hit area for small controls
- preserve the visible restrained styling
- avoid broader visual changes

- [ ] **Step 4: Run automated verification**

Run:

```bash
export PATH="$HOME/.nvm/versions/node/v20.20.1/bin:$PATH"; npm test
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add public/index.html
git commit -m "feat: harden vocabulary accessibility semantics"
```
