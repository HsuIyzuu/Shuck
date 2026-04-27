# Shuck Reading Reader Layout Refinement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Reshape the Reading screen into a wider reader-first layout with numbered marginal annotations positioned near their source text and text-owned edit/delete popovers.

**Architecture:** Keep the existing backend annotation API unchanged and focus entirely on frontend layout and interaction. Extend `public/reading-annotations.js` with the new numbering, reader-copy, rail-placement, and state helpers, then rework `public/index.html` so the reader renders numbered highlights, marginal rails positioned by measured text coordinates, and a slimmer action popover that is triggered only from the text annotations.

**Tech Stack:** Vanilla browser JavaScript in `public/index.html`, pure frontend helpers in `public/reading-annotations.js`, Node test runner (`node --test`)

---

## File Map

- Modify: `public/index.html`
  Responsibility: reading layout markup/CSS, highlight markers, marginal note rendering, positioning pass, and popover interaction changes.
- Modify: `public/reading-annotations.js`
  Responsibility: pure helpers for numbering, rail distribution, body text, rail placement/collision handling, and reader state transitions.
- Modify: `tests/frontend/reading-annotations.test.js`
  Responsibility: regression coverage for numbering, empty-state copy, body placeholder text, note placement, and delete/reset helper behavior.
- Reference: `docs/superpowers/specs/2026-04-27-shuck-reading-reader-layout-refinement-design.md`
  Responsibility: approved behavioral source of truth for this refinement.

## Task 1: Lock the Reader Refinement Rules in Tests First

**Files:**
- Modify: `tests/frontend/reading-annotations.test.js`
- Reference: `public/reading-annotations.js`

- [ ] **Step 1: Write failing tests for the new pure layout helpers**

Add focused tests for:

```js
test('assignAnnotationNumbers numbers annotations by source order', () => {
  const numbered = assignAnnotationNumbers([
    { id: 9, start_offset: 20 },
    { id: 2, start_offset: 3 },
    { id: 4, start_offset: 11 },
  ]);

  assert.deepEqual(
    numbered.map((item) => [item.id, item.annotation_number]),
    [[2, 1], [4, 2], [9, 3]]
  );
});

test('placeRailNotes keeps notes near source positions and pushes collisions downward', () => {
  const placed = placeRailNotes([
    { id: 1, annotation_number: 1, anchor_top: 40, height: 88 },
    { id: 2, annotation_number: 2, anchor_top: 65, height: 88 },
    { id: 3, annotation_number: 3, anchor_top: 220, height: 88 },
  ], { gap: 12 });

  assert.equal(placed[0].top, 40);
  assert.equal(placed[1].top >= 140, true);
  assert.equal(placed[2].top >= 220, true);
});
```

Also update the existing delete/reset and body-text tests to match the new numbering and reader-state model.

- [ ] **Step 2: Run the frontend helper tests to verify they fail**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: FAIL because the new numbering/placement helpers do not exist yet and existing copy expectations no longer match.

- [ ] **Step 3: Commit the red tests**

```bash
git add tests/frontend/reading-annotations.test.js
git commit -m "test: define reader refinement helper behavior"
```

## Task 2: Implement the Pure Reader Helpers

**Files:**
- Modify: `public/reading-annotations.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Add source-order numbering and concrete rail-distribution helpers**

Implement small focused helpers:

```js
function assignAnnotationNumbers(annotations) {
  return sortAnnotations(annotations).map((annotation, index) => ({
    ...annotation,
    annotation_number: index + 1,
  }));
}

function distributeNumberedAnnotations(annotations) {
  const numbered = assignAnnotationNumbers(annotations);
  return numbered.reduce((rails, annotation, index) => {
    rails[index % 2 === 0 ? 'left' : 'right'].push(annotation);
    return rails;
  }, { left: [], right: [] });
}
```

- [ ] **Step 2: Add rail placement helpers**

Implement a deterministic collision-avoidance pass:

```js
function placeRailNotes(items, options = {}) {
  const gap = Number(options.gap ?? 12);
  let lastBottom = -Infinity;

  return items.map((item) => {
    const anchorTop = Number(item.anchor_top ?? 0);
    const height = Number(item.height ?? 0);
    const top = Math.max(anchorTop, lastBottom + gap);
    lastBottom = top + height;
    return { ...item, top };
  });
}
```

- [ ] **Step 3: Run the helper tests to verify they pass**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 4: Commit the helper implementation**

```bash
git add public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: add reader refinement helpers"
```

## Task 3: Rebuild the Reader Layout as a Real Reading Surface

**Files:**
- Modify: `public/index.html`
- Reference: `docs/superpowers/specs/2026-04-27-shuck-reading-reader-layout-refinement-design.md`

- [ ] **Step 1: Update the reading markup to reflect a reader-first shell**

Refactor the Reading viewer markup toward:

```html
<div class="reading-stage">
  <aside class="reading-margin reading-margin-left">
    <div class="reading-margin-track" id="reading-rail-left"></div>
  </aside>
  <section class="reading-page">
    <div class="reading-page-head">...</div>
    <div class="reading-page-body" id="reading-body"></div>
  </section>
  <aside class="reading-margin reading-margin-right">
    <div class="reading-margin-track" id="reading-rail-right"></div>
  </aside>
</div>
<div class="reading-popover" id="reading-popover" hidden></div>
```

Goals:
- wider stage than the generic page content
- quieter rails
- stronger paper-like central reader shell

- [ ] **Step 2: Replace the current generic rail/list styles**

Update CSS so:
- the reading stage is wider than the old layout
- the center page is dominant
- the rails are fixed-width margins
- the rails can host absolutely positioned notes
- the rails can fall back to ordered stacked blocks when positioned placement is unavailable
- the narrow-screen breakpoint falls back to a single column with normal stacked notes

Use visual cues from the approved `localhost:59498` mockup:
- warm page shell
- wider rails
- calmer margin surfaces

- [ ] **Step 3: Run a quick static check for accidental breakage**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: still PASS, since the layout change should not break the pure helper suite.

- [ ] **Step 4: Commit the layout shell**

```bash
git add public/index.html
git commit -m "feat: widen reading stage and margin layout"
```

## Task 4: Move Annotation Identity From Offsets to Reader Numbers

**Files:**
- Modify: `public/index.html`
- Modify: `public/reading-annotations.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Thread annotation numbers and alternating rail assignment through the reader state**

When opening a material and before rendering:

```js
const numbered = ReadingAnnotations.assignAnnotationNumbers(annotations);
readingState.annotations = numbered;
```

Then, during rail rendering, always use:

```js
const rails = ReadingAnnotations.distributeNumberedAnnotations(readingState.annotations);
```

Make sure the numbered form is refreshed after:
- create
- delete
- material reopen

- [ ] **Step 2: Render numbered text markers instead of raw highlights alone**

Change the reading-body rendering to something like:

```js
return `
  <button type="button"
          class="reader-annotation"
          data-annotation-id="${segment.annotation.id}"
          onclick="openAnnotation(${segment.annotation.id})">
    <span class="reader-highlight-text">${escapeHtml(segment.text)}</span>
    <sup class="reader-annotation-marker">${segment.annotation.annotation_number}</sup>
  </button>`;
```

Requirements:
- number marker visible in the text
- active annotation styling shared between highlight + marker
- no offset text exposed in the UI

- [ ] **Step 3: Render rail notes as number + note only**

Update rail rendering so items show:

```html
<button type="button" class="reading-note-chip" onclick="openAnnotation(…)">
  <span class="reading-note-number">2</span>
  <span class="reading-note-body">This is the note body.</span>
</button>
```

No source excerpt, no offset metadata, no edit/delete buttons in the rail.
Keep rail notes keyboard-focusable buttons so they remain reachable without pointer input.

- [ ] **Step 4: Update tests for numbering and rail-distribution content rules**

Add/adjust pure tests so they verify numbering output, alternating left/right rail assignment, and the absence of offset-oriented assumptions.

- [ ] **Step 5: Run the helper tests to verify they pass**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 6: Commit the numbering refactor**

```bash
git add public/index.html public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: number reading annotations by source order"
```

## Task 5: Position Rail Notes Near Their Source Text

**Files:**
- Modify: `public/index.html`
- Modify: `public/reading-annotations.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Add a measurement pass for visible annotation anchors**

After rendering the numbered text annotations, collect their positions:

```js
function collectAnnotationAnchorMetrics() {
  const body = document.getElementById('reading-body');
  const bodyRect = body.getBoundingClientRect();

  return Array.from(body.querySelectorAll('[data-annotation-id]')).map((el) => {
    const rect = el.getBoundingClientRect();
    return {
      id: Number(el.dataset.annotationId),
      anchor_top: rect.top - bodyRect.top + body.scrollTop,
    };
  });
}
```

- [ ] **Step 2: Place notes into rails using the helper collision pass**

For each rail:
- map numbered annotations to their anchor metrics
- estimate note heights after render or use a two-pass render
- call `ReadingAnnotations.placeRailNotes(...)`
- apply `style.top = ...px`

Desktop behavior:
- positioned notes near source
- collisions push later notes downward

Narrow-screen behavior:
- skip positioned placement
- fall back to standard stacked flow

Failure behavior:
- if measurement data is incomplete or placement cannot be trusted, fall back to the ordered stacked rail flow instead of leaving notes in broken positions

- [ ] **Step 3: Recompute placement on relevant layout changes**

Re-run placement after:
- material open
- annotation create
- annotation delete
- window resize
- annotation edit if note height changes

Keep the recompute path deterministic; do not build a complex layout engine.

- [ ] **Step 4: Add a small pure helper or state flag for placement fallback**

Add explicit logic the renderer can test, for example:

```js
function shouldUseStackedRailLayout(metrics, viewportWidth) {
  if (viewportWidth <= 980) return true;
  if (!Array.isArray(metrics) || !metrics.length) return true;
  return metrics.some((item) => !Number.isFinite(item.anchor_top));
}
```

- [ ] **Step 5: Extend tests for collision ordering and fallback**

Add/keep pure tests proving:
- input order preserved
- collisions push later notes downward
- already separated notes stay near their anchor
- invalid/missing anchor metrics force stacked fallback

- [ ] **Step 6: Run the helper tests**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 7: Commit the placement logic**

```bash
git add public/index.html public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: position marginal notes near source text"
```

## Task 6: Move Edit/Delete Ownership Fully Into the Text Popover

**Files:**
- Modify: `public/index.html`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Slim the rails to passive reading aids**

Remove rail-embedded action controls and expanded edit forms from the rail rendering path.

The rail should only:
- show annotation number
- show note body
- highlight active state
- focus the text annotation on click

- [ ] **Step 2: Rework `openAnnotation()` to place the action popover near the text anchor**

When a text annotation is clicked:
- measure the clicked annotation element
- position the popover nearby
- render annotation number + note body + `Edit` + `Delete`

When a rail note is clicked:
- activate the corresponding text annotation
- scroll it into view if needed
- open the same text popover near the text, not inside the rail

- [ ] **Step 3: Keep creation popover lightweight and distinct**

Creation remains:
- selection
- `Add note`
- textarea + `Save` + `Cancel`

Viewing/editing remains:
- text-driven popover with annotation number context and `Edit` / `Delete`

Do not merge the two states into a rail-based editor.

- [ ] **Step 4: Preserve keyboard accessibility in the refined interaction**

Make sure the implementation explicitly keeps:
- rail notes as focusable controls
- text annotation triggers as focusable controls
- popover actions reachable by keyboard
- active-state styling not dependent on hover alone

If a helper extraction makes this easier to test, do that rather than burying the logic entirely in inline DOM strings.

- [ ] **Step 5: Run the relevant frontend tests**

Run:

```bash
node --test tests/frontend/reading-annotations.test.js
```

Expected: PASS

- [ ] **Step 6: Commit the interaction migration**

```bash
git add public/index.html tests/frontend/reading-annotations.test.js
git commit -m "feat: move annotation actions into text popover"
```

## Task 7: Final Verification

**Files:**
- Modify: `public/index.html`
- Modify: `public/reading-annotations.js`
- Modify: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Run the focused frontend suite**

Run:

```bash
node --test tests/frontend/reading-annotations.test.js
```

Expected: PASS

- [ ] **Step 2: Run the full project suite**

Run:

```bash
npm test
```

Expected: PASS

- [ ] **Step 3: Manually verify the reader behavior in the browser**

Run:

```bash
npm start
```

Manual checks:
- reading stage is visibly wider than before
- reader feels like the dominant surface
- rail notes show numbers + note text only
- text annotations show number markers
- clicking text opens the action popover near the text
- rail clicks focus the matching text annotation
- nearby rail notes get pushed down instead of overlapping
- narrow-screen fallback remains readable

- [ ] **Step 4: Create the final feature commit**

```bash
git add public/index.html public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: refine reading reader layout"
```

## Notes for Execution

- Keep this plan frontend-only unless a real blocker proves the existing API insufficient.
- Do not add connector lines in this iteration.
- Do not add new backend fields for numbering; numbering is derived from source order on the frontend.
- Keep narrow-screen fallback simple and readable instead of forcing positioned margins on small devices.
