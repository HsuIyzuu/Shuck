const test = require('node:test');
const assert = require('node:assert/strict');

const {
  assignAnnotationNumbers,
  buildAnnotationSegments,
  distributeAnnotationsAcrossRails,
  distributeNumberedAnnotations,
  getReadingBodyText,
  getRailEmptyStateMessage,
  getReadingStateAfterMaterialDelete,
  hasAnnotationOverlap,
  placeRailNotes,
  shouldUseStackedRailLayout,
  shouldClearLoadedMaterial,
} = require('../../public/reading-annotations.js');

test('annotation segmentation preserves source text and line breaks around highlights', () => {
  const text = 'Alpha beta\nGamma delta';
  const annotations = [
    { id: 1, start_offset: 6, end_offset: 10, selected_text: 'beta', note: 'first' },
    { id: 2, start_offset: 17, end_offset: 22, selected_text: 'delta', note: 'second' },
  ];

  const segments = buildAnnotationSegments(text, annotations);

  assert.deepEqual(
    segments.map((segment) => ({
      text: segment.text,
      annotationId: segment.annotation ? segment.annotation.id : null,
    })),
    [
      { text: 'Alpha ', annotationId: null },
      { text: 'beta', annotationId: 1 },
      { text: '\nGamma ', annotationId: null },
      { text: 'delta', annotationId: 2 },
    ]
  );
  assert.equal(segments.map((segment) => segment.text).join(''), text);
});

test('assignAnnotationNumbers numbers annotations by source order', () => {
  const annotations = [
    { id: 9, start_offset: 20, end_offset: 24 },
    { id: 2, start_offset: 3, end_offset: 7 },
    { id: 4, start_offset: 11, end_offset: 16 },
  ];

  const numbered = assignAnnotationNumbers(annotations);

  assert.deepEqual(
    numbered.map((annotation) => [annotation.id, annotation.annotation_number]),
    [
      [2, 1],
      [4, 2],
      [9, 3],
    ]
  );
  assert.equal(annotations[0].annotation_number, undefined);
});

test('assignAnnotationNumbers preserves input order when start offsets tie', () => {
  const annotations = [
    { id: 30, start_offset: 5, end_offset: 8 },
    { id: 10, start_offset: 5, end_offset: 9 },
    { id: 20, start_offset: 12, end_offset: 15 },
  ];

  const numbered = assignAnnotationNumbers(annotations);

  assert.deepEqual(
    numbered.map((annotation) => [annotation.id, annotation.annotation_number]),
    [
      [30, 1],
      [10, 2],
      [20, 3],
    ]
  );
});

test('distributeNumberedAnnotations alternates left and right while preserving numbering', () => {
  const annotations = [
    { id: 1, start_offset: 30, end_offset: 35 },
    { id: 2, start_offset: 5, end_offset: 9 },
    { id: 3, start_offset: 18, end_offset: 22 },
    { id: 4, start_offset: 40, end_offset: 44 },
  ];

  const rails = distributeNumberedAnnotations(annotations);

  assert.deepEqual(
    rails.left.map((annotation) => [annotation.id, annotation.annotation_number]),
    [
      [2, 1],
      [1, 3],
    ]
  );
  assert.deepEqual(
    rails.right.map((annotation) => [annotation.id, annotation.annotation_number]),
    [
      [3, 2],
      [4, 4],
    ]
  );
});

test('distributeNumberedAnnotations keeps tied start offsets in input order across rails', () => {
  const annotations = [
    { id: 30, start_offset: 5, end_offset: 8 },
    { id: 10, start_offset: 5, end_offset: 9 },
    { id: 20, start_offset: 12, end_offset: 15 },
  ];

  const rails = distributeNumberedAnnotations(annotations);

  assert.deepEqual(rails.left.map((annotation) => annotation.id), [30, 20]);
  assert.deepEqual(rails.right.map((annotation) => annotation.id), [10]);
});

test('distributeAnnotationsAcrossRails matches numbered rail assignment for compatibility', () => {
  const annotations = [
    { id: 1, start_offset: 30, end_offset: 35 },
    { id: 2, start_offset: 5, end_offset: 9 },
    { id: 3, start_offset: 18, end_offset: 22 },
  ];

  const rails = distributeAnnotationsAcrossRails(annotations);

  assert.deepEqual(rails.left.map((annotation) => annotation.id), [2, 1]);
  assert.deepEqual(rails.right.map((annotation) => annotation.id), [3]);
});

test('placeRailNotes keeps notes near source positions and pushes later notes downward', () => {
  const placed = placeRailNotes([
    { id: 1, annotation_number: 1, anchor_top: 40, height: 88 },
    { id: 2, annotation_number: 2, anchor_top: 65, height: 88 },
    { id: 3, annotation_number: 3, anchor_top: 220, height: 88 },
  ], { gap: 12 });

  assert.deepEqual(
    placed.map((item) => [item.id, item.top]),
    [
      [1, 40],
      [2, 140],
      [3, 240],
    ]
  );
});

test('shouldUseStackedRailLayout falls back when metrics are missing or untrusted', () => {
  assert.equal(shouldUseStackedRailLayout(null, 1280), true);
  assert.equal(
    shouldUseStackedRailLayout(
      {
        noteCount: 2,
        measuredCount: 1,
        positions: [{ anchor_top: 20, height: 80 }],
      },
      1280
    ),
    true
  );
  assert.equal(
    shouldUseStackedRailLayout(
      {
        noteCount: 2,
        measuredCount: 2,
        positions: [
          { anchor_top: 20, height: 80 },
          { anchor_top: Number.NaN, height: 80 },
        ],
      },
      1280
    ),
    true
  );
  assert.equal(
    shouldUseStackedRailLayout(
      {
        noteCount: 2,
        measuredCount: 2,
        positions: [
          { anchor_top: 20, height: 80 },
          { anchor_top: 60, height: 70 },
        ],
      },
      1280
    ),
    true
  );
});

test('shouldUseStackedRailLayout allows positioned rails only with valid desktop metrics', () => {
  assert.equal(
    shouldUseStackedRailLayout(
      {
        noteCount: 2,
        measuredCount: 2,
        positions: [
          { anchor_top: 20, height: 80 },
          { anchor_top: 180, height: 92 },
        ],
      },
      1280
    ),
    false
  );
  assert.equal(
    shouldUseStackedRailLayout(
      {
        noteCount: 1,
        measuredCount: 1,
        positions: [{ anchor_top: 20, height: 80 }],
      },
      720
    ),
    true
  );
});

test('overlap detection catches intersecting ranges but allows adjacent ones and self-updates', () => {
  const annotations = [
    { id: 11, start_offset: 4, end_offset: 10 },
    { id: 12, start_offset: 16, end_offset: 24 },
  ];

  assert.equal(
    hasAnnotationOverlap(annotations, { start_offset: 8, end_offset: 12 }),
    true
  );
  assert.equal(
    hasAnnotationOverlap(annotations, { start_offset: 10, end_offset: 16 }),
    false
  );
  assert.equal(
    hasAnnotationOverlap(annotations, { id: 12, start_offset: 16, end_offset: 24 }, 12),
    false
  );
});

test('rail empty-state copy handles the reachable empty-rail states', () => {
  assert.equal(
    getRailEmptyStateMessage(0, false),
    'Open a saved material to view and annotate it.'
  );
  assert.equal(
    getRailEmptyStateMessage(0, true),
    'Select text in the reader to add your first note for this material.'
  );
  assert.equal(
    getRailEmptyStateMessage(1, true),
    'The only note for this material is showing in the opposite rail.'
  );
});

test('loaded reader state clears only when deleting the currently open material', () => {
  assert.equal(shouldClearLoadedMaterial({ id: 7 }, 7), true);
  assert.equal(shouldClearLoadedMaterial({ id: 7 }, '7'), true);
  assert.equal(shouldClearLoadedMaterial({ id: 7 }, 9), false);
  assert.equal(shouldClearLoadedMaterial(null, 7), false);
});

test('reading body text uses a placeholder before a material is loaded', () => {
  assert.equal(getReadingBodyText(null), 'Choose a material to start reading.');
  assert.equal(getReadingBodyText({ content: 'Marked up text' }), 'Marked up text');
});

test('deleting the loaded material returns a cleared reader state', () => {
  const currentState = {
    material: { id: 7, name: 'Article' },
    annotations: [{ id: 2 }],
    activeAnnotationId: 2,
    editingAnnotationId: 2,
    pendingSelection: { start_offset: 1, end_offset: 3 },
    noteDraft: 'draft',
    popoverMode: 'create',
    popoverX: 100,
    popoverY: 120,
  };

  assert.deepEqual(getReadingStateAfterMaterialDelete(currentState, 7), {
    material: null,
    annotations: [],
    activeAnnotationId: null,
    editingAnnotationId: null,
    pendingSelection: null,
    noteDraft: '',
    popoverMode: null,
    popoverX: 100,
    popoverY: 120,
  });
  assert.equal(getReadingStateAfterMaterialDelete(currentState, 9), currentState);
});
