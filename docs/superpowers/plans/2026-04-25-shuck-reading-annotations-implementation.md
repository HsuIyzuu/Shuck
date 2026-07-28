# Shuck Reading Annotations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add persistent per-material reading annotations with text highlighting, dual note rails, and create/edit/delete flows in the reader.

**Architecture:** Extend the existing `materials` feature with an `annotations` table and material-scoped REST endpoints in `server.js`, then refactor the reading UI in `public/index.html` so the reader renders from one continuous text source plus annotation ranges. The frontend will compute selection offsets against the material content, persist notes through the new API, and rebuild both highlights and left/right rails from the saved ranges.

**Tech Stack:** Node.js, Express, better-sqlite3, vanilla browser JavaScript in `public/index.html`, Node test runner (`node --test`)

---

## File Map

- Modify: `server.js`
  Responsibility: create `annotations` table, normalize annotation rows, expose CRUD endpoints, enforce range validation and overlap rules, cascade annotation deletion when materials are removed.
- Modify: `public/index.html`
  Responsibility: add reading layout styles, annotation rails, selection popover, note card/form UI, annotation data access methods, range/highlight rendering helpers, and material-reader state management.
- Create: `tests/api/reading-annotations.test.js`
  Responsibility: server coverage for annotation CRUD, ordering, overlap rejection, and cleanup when a material is deleted.
- Create: `tests/frontend/reading-annotations.test.js`
  Responsibility: pure-JS coverage for annotation rendering helpers, offset slicing, rail distribution, and overlap detection logic extracted from the reader.

## Task 1: Add the API Test Harness First

**Files:**
- Create: `tests/api/reading-annotations.test.js`
- Reference: `tests/helpers/test-server.js`
- Reference: `server.js`

- [ ] **Step 1: Write the failing API tests**

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const raw = await response.text();
  return { response, body: raw ? JSON.parse(raw) : null };
}

test('POST /api/materials/:id/annotations creates an annotation and GET returns it in offset order', async () => {
  const { baseUrl, close } = await createTestServer();
  try {
    const material = await requestJson(baseUrl, '/api/materials', {
      method: 'POST',
      body: JSON.stringify({ name: 'sample.txt', content: 'alpha beta gamma' }),
    });

    const create = await requestJson(baseUrl, `/api/materials/${material.body.data.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'beta',
        start_offset: 6,
        end_offset: 10,
        note: 'Key contrast word.',
      }),
    });

    const list = await requestJson(baseUrl, `/api/materials/${material.body.data.id}/annotations`);

    assert.equal(create.response.status, 200);
    assert.equal(list.response.status, 200);
    assert.equal(list.body.data.length, 1);
    assert.equal(list.body.data[0].selected_text, 'beta');
  } finally {
    await close();
  }
});

test('POST /api/materials/:id/annotations rejects overlapping ranges', async () => {
  // create one annotation, then expect 400 for a second overlapping one
});

test('PUT /api/annotations/:id updates note text only', async () => {
  // create, update note, assert offsets unchanged
});

test('DELETE /api/annotations/:id removes the annotation', async () => {
  // create, delete, assert list is empty
});

test('DELETE /api/materials/:id removes associated annotations', async () => {
  // create material + annotation, delete material, assert annotation GET returns 404 via material
});
```

- [ ] **Step 2: Run the API tests to verify they fail**

Run: `node --test tests/api/reading-annotations.test.js`

Expected: FAIL with missing `/api/materials/:id/annotations` or missing annotation table/handlers.

- [ ] **Step 3: Commit the red test**

```bash
git add tests/api/reading-annotations.test.js
git commit -m "test: define reading annotation api behavior"
```

## Task 2: Implement Annotation Persistence in `server.js`

**Files:**
- Modify: `server.js`
- Test: `tests/api/reading-annotations.test.js`

- [ ] **Step 1: Add annotation serialization and validation helpers**

Add focused helpers near the existing serializer/normalizer section:

```js
function serializeAnnotation(row) {
  return {
    id: row.id,
    material_id: row.material_id,
    selected_text: row.selected_text || '',
    start_offset: row.start_offset,
    end_offset: row.end_offset,
    note: row.note || '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function normalizeAnnotationInput(input = {}) {
  return {
    selected_text: String(input.selected_text || ''),
    note: String(input.note || '').trim(),
    start_offset: Number.parseInt(input.start_offset, 10),
    end_offset: Number.parseInt(input.end_offset, 10),
  };
}

function validateAnnotationRange({ selected_text, start_offset, end_offset }, content) {
  if (!selected_text.trim()) return 'selected_text is required';
  if (!Number.isInteger(start_offset) || !Number.isInteger(end_offset)) return 'Offsets must be integers';
  if (start_offset < 0 || end_offset <= start_offset) return 'Offsets are invalid';
  if (end_offset > content.length) return 'Offsets exceed material length';
  if (content.slice(start_offset, end_offset) !== selected_text) return 'Selected text does not match content';
  return null;
}

function hasAnnotationOverlap(db, materialId, startOffset, endOffset, ignoreId = null) {
  const rows = db.prepare(
    `SELECT id FROM annotations
     WHERE material_id = ?
       AND NOT (end_offset <= ? OR start_offset >= ?)
       ${ignoreId ? 'AND id != ?' : ''}`
  ).all(...(ignoreId ? [materialId, startOffset, endOffset, ignoreId] : [materialId, startOffset, endOffset]));
  return rows.length > 0;
}
```

- [ ] **Step 2: Add the `annotations` table and index**

Extend the DB bootstrap block in `server.js`:

```sql
CREATE TABLE IF NOT EXISTS annotations (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id  INTEGER NOT NULL,
  selected_text TEXT NOT NULL,
  start_offset INTEGER NOT NULL,
  end_offset   INTEGER NOT NULL,
  note         TEXT NOT NULL,
  created_at   TEXT DEFAULT (datetime('now')),
  updated_at   TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_annotations_material_id
  ON annotations (material_id);
```

- [ ] **Step 3: Add the annotation endpoints**

Implement:

```js
app.get('/api/materials/:id/annotations', (req, res) => { /* 404 if material missing; ordered list */ });
app.post('/api/materials/:id/annotations', (req, res) => { /* validate content/range/overlap; insert */ });
app.put('/api/annotations/:id', (req, res) => { /* update note only */ });
app.delete('/api/annotations/:id', (req, res) => { /* delete row */ });
```

Key rules:
- verify the material exists before create/list
- reject empty notes
- reject overlapping ranges with `400`
- return rows sorted by `start_offset ASC, id ASC`

- [ ] **Step 4: Cascade annotation cleanup when deleting a material**

Update the existing `DELETE /api/materials/:id` route:

```js
db.prepare('DELETE FROM annotations WHERE material_id = ?').run(req.params.id);
db.prepare('DELETE FROM materials WHERE id = ?').run(req.params.id);
```

- [ ] **Step 5: Run the API tests to verify they pass**

Run: `node --test tests/api/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 6: Run the broader backend suite**

Run: `node --test tests/api/vocab-drafts.test.js tests/api/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 7: Commit the backend implementation**

```bash
git add server.js tests/api/reading-annotations.test.js
git commit -m "feat: add reading annotation api"
```

## Task 3: Extract Frontend Reader Helpers Behind Tests

**Files:**
- Create: `tests/frontend/reading-annotations.test.js`
- Modify: `public/index.html`

- [ ] **Step 1: Add failing frontend tests for pure helpers**

Write tests around helper functions that should be exported on `globalThis.ReadingAnnotations` from `public/index.html`:

```js
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  buildAnnotationSegments,
  distributeAnnotationsAcrossRails,
  rangesOverlap,
} = require('../../public/reading-annotations.js');

test('buildAnnotationSegments wraps the annotated ranges and preserves plain text gaps', () => {
  const segments = buildAnnotationSegments('alpha beta gamma', [
    { id: 1, start_offset: 6, end_offset: 10, selected_text: 'beta', note: 'note' },
  ]);

  assert.deepEqual(segments.map((segment) => segment.text), ['alpha ', 'beta', ' gamma']);
  assert.equal(segments[1].annotation.id, 1);
});

test('distributeAnnotationsAcrossRails alternates annotations by start_offset order', () => {
  const rails = distributeAnnotationsAcrossRails([
    { id: 3, start_offset: 20 },
    { id: 1, start_offset: 2 },
    { id: 2, start_offset: 10 },
  ]);

  assert.deepEqual(rails.left.map((item) => item.id), [1, 3]);
  assert.deepEqual(rails.right.map((item) => item.id), [2]);
});

test('rangesOverlap detects conflicting intervals', () => {
  assert.equal(rangesOverlap({ start_offset: 2, end_offset: 5 }, { start_offset: 4, end_offset: 6 }), true);
  assert.equal(rangesOverlap({ start_offset: 2, end_offset: 5 }, { start_offset: 5, end_offset: 8 }), false);
});
```

If extracting to `public/reading-annotations.js` is cleaner than keeping everything inline, do it. If not, expose the tested helpers from the inline script in a way Node can require.

- [ ] **Step 2: Run the frontend helper tests to verify they fail**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: FAIL because the helper module/functions do not exist yet.

- [ ] **Step 3: Implement the helper module or export surface**

Create a focused helper unit with:

```js
function rangesOverlap(a, b) {
  return !(a.end_offset <= b.start_offset || a.start_offset >= b.end_offset);
}

function buildAnnotationSegments(content, annotations) {
  const ordered = [...annotations].sort((a, b) => a.start_offset - b.start_offset || a.id - b.id);
  const segments = [];
  let cursor = 0;

  for (const annotation of ordered) {
    if (cursor < annotation.start_offset) {
      segments.push({ text: content.slice(cursor, annotation.start_offset), annotation: null });
    }
    segments.push({
      text: content.slice(annotation.start_offset, annotation.end_offset),
      annotation,
    });
    cursor = annotation.end_offset;
  }

  if (cursor < content.length) {
    segments.push({ text: content.slice(cursor), annotation: null });
  }

  return segments;
}

function distributeAnnotationsAcrossRails(annotations) {
  const ordered = [...annotations].sort((a, b) => a.start_offset - b.start_offset || a.id - b.id);
  return ordered.reduce(
    (rails, annotation, index) => {
      rails[index % 2 === 0 ? 'left' : 'right'].push(annotation);
      return rails;
    },
    { left: [], right: [] }
  );
}
```

- [ ] **Step 4: Run the frontend helper tests to verify they pass**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 5: Commit the helper layer**

```bash
git add public/index.html public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: add reading annotation helpers"
```

## Task 4: Refactor the Reader Layout and Data Flow

**Files:**
- Modify: `public/index.html`
- Reference: `server.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Extend the reading markup**

Replace the simple reader card body with a layout that has:

- `#reading-left-rail`
- `#reading-center`
- `#reading-right-rail`
- `#reading-body`
- hidden/conditional popover and note card containers

Example structure:

```html
<div class="reading-workspace">
  <aside class="annotation-rail" id="reading-left-rail"></aside>
  <div class="reading-reader-card">
    <div class="reading-selection-popover" id="reading-selection-popover" style="display:none">
      <button class="btn btn-dark" type="button" id="reading-add-note-btn">Add note</button>
    </div>
    <div class="reading-note-card" id="reading-note-card" style="display:none"></div>
    <div class="reading-body" id="reading-body"></div>
  </div>
  <aside class="annotation-rail" id="reading-right-rail"></aside>
</div>
```

- [ ] **Step 2: Add reader state and DB methods**

Extend the `DB` object with:

```js
getAnnotations: async (materialId) => { /* GET /api/materials/:id/annotations */ },
addAnnotation: async (materialId, payload) => { /* POST */ },
updateAnnotation: async (id, payload) => { /* PUT */ },
deleteAnnotation: async (id) => { /* DELETE */ },
```

Add reader state near the reading functions:

```js
let activeMaterial = null;
let activeMaterialAnnotations = [];
let activeAnnotationDraft = null;
let activeAnnotationCardId = null;
```

- [ ] **Step 3: Rewrite `openMaterial` to load material + annotations together**

Flow:
- fetch material
- fetch annotations for that material
- set active state
- render title
- call `renderReadingMaterial()`
- switch to viewer

- [ ] **Step 4: Render the content from annotation segments**

Implement a `renderReadingMaterial()` function:

```js
function renderReadingMaterial() {
  const body = document.getElementById('reading-body');
  const segments = ReadingAnnotations.buildAnnotationSegments(
    activeMaterial.content || '',
    activeMaterialAnnotations
  );

  body.innerHTML = segments.map((segment) => {
    if (!segment.annotation) return escapeHtml(segment.text);
    return `<mark class="reading-highlight" data-annotation-id="${segment.annotation.id}">${escapeHtml(segment.text)}</mark>`;
  }).join('');

  renderAnnotationRails();
}
```

Keep `white-space: pre-wrap` semantics so line breaks remain visible.

- [ ] **Step 5: Restore click behavior from highlights and rails**

Bind events so both:
- clicking `<mark.reading-highlight>`
- clicking a `.annotation-rail-item`

call the same `openAnnotationCard(annotationId, anchorElement)` logic.

- [ ] **Step 6: Run the frontend helper tests again**

Run: `node --test tests/frontend/reading-annotations.test.js`

Expected: PASS

- [ ] **Step 7: Commit the reader refactor**

```bash
git add public/index.html public/reading-annotations.js tests/frontend/reading-annotations.test.js
git commit -m "feat: refactor reading viewer for annotations"
```

## Task 5: Implement Selection, Create/Edit/Delete Note Flows

**Files:**
- Modify: `public/index.html`
- Test: `tests/api/reading-annotations.test.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Add selection-to-offset logic**

Implement focused helpers:

```js
function getTextNodeOffset(root, node, offset) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let currentOffset = 0;
  while (walker.nextNode()) {
    const current = walker.currentNode;
    if (current === node) return currentOffset + offset;
    currentOffset += current.textContent.length;
  }
  return -1;
}

function getSelectionOffsets(root) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!root.contains(range.commonAncestorContainer)) return null;

  const start = getTextNodeOffset(root, range.startContainer, range.startOffset);
  const end = getTextNodeOffset(root, range.endContainer, range.endOffset);
  if (start < 0 || end <= start) return null;

  return {
    start_offset: start,
    end_offset: end,
    selected_text: activeMaterial.content.slice(start, end),
  };
}
```

- [ ] **Step 2: Show the `Add note` popover only for valid non-overlapping selections**

On `mouseup` and `selectionchange` inside the reader:
- hide the popover for empty or whitespace selections
- hide it if the selection overlaps an existing annotation
- otherwise position it near `range.getBoundingClientRect()`

- [ ] **Step 3: Add the minimal note form**

Use one shared note card container that supports:
- create mode: textarea + `Save` + `Cancel`
- view mode: note text + `Edit` + `Delete`
- edit mode: textarea + `Save` + `Cancel`

No selected-text preview in the card.

- [ ] **Step 4: Implement create flow**

On `Save` in create mode:
- call `DB.addAnnotation(activeMaterial.id, selectionPayload)`
- append returned annotation to `activeMaterialAnnotations`
- clear browser selection
- rerender highlights and rails
- reopen the saved annotation in view mode

- [ ] **Step 5: Implement edit flow**

On `Edit`:
- switch the card to textarea mode with the current note

On save:
- call `DB.updateAnnotation(annotationId, { note })`
- replace that annotation in `activeMaterialAnnotations`
- rerender rails/card without changing offsets

- [ ] **Step 6: Implement delete flow**

On `Delete`:
- ask `confirm('Delete this note?')`
- call `DB.deleteAnnotation(annotationId)`
- remove the annotation from local state
- rerender the reader and rails
- close the card

- [ ] **Step 7: Preserve vocabulary capture in a simpler way**

Because the reader is no longer word-wrapped, replace the old per-word click handler with a fallback strategy that does not interfere with selection. Recommended v1 behavior:
- keep annotation selection as the primary interaction
- leave vocabulary capture accessible elsewhere in the Vocabulary input panel

If reader word capture must remain, trigger it only on a modifier-assisted action such as double-click or explicit context action, not on every single word span.

- [ ] **Step 8: Manually verify the full reader flow**

Run:

```bash
npm test
npm start
```

Manual checks:
- upload/open a material
- select text and see `Add note`
- save a note and see highlight + rail entry
- click highlight and rail item to open the same note
- edit note
- delete note
- reopen the material and confirm restoration

- [ ] **Step 9: Commit the interactive flow**

```bash
git add public/index.html public/reading-annotations.js
git commit -m "feat: add reading annotation interactions"
```

## Task 6: Final Verification and Cleanup

**Files:**
- Modify: `public/index.html`
- Modify: `server.js`
- Test: `tests/api/reading-annotations.test.js`
- Test: `tests/frontend/reading-annotations.test.js`

- [ ] **Step 1: Run the full automated suite**

Run: `npm test`

Expected: PASS

- [ ] **Step 2: Review the responsive layout manually**

Check:
- desktop three-column layout
- narrower viewport collapse
- note rails remain readable
- note card does not cover the entire text column unnecessarily

- [ ] **Step 3: Update any copy that is now inaccurate**

Specifically review the Reading intro copy in `public/index.html` so it no longer promises only “Click any word to save it to your vocabulary” if that is no longer true after the reader refactor.

- [ ] **Step 4: Create the final feature commit**

```bash
git add server.js public/index.html public/reading-annotations.js tests/api/reading-annotations.test.js tests/frontend/reading-annotations.test.js
git commit -m "feat: add reading annotations"
```

## Notes for Execution

- Keep the first shipped version small.
- Do not introduce fuzzy anchor recovery.
- Do not allow overlapping ranges.
- Do not add a global note library in this implementation.
- If `public/reading-annotations.js` feels like unnecessary fragmentation, keep the helper surface minimal and explicit; just make sure it remains testable from Node.
