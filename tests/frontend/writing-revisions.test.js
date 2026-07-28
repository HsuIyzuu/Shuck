const test = require('node:test');
const assert = require('node:assert/strict');

const {
  assignWritingCommentNumbers,
  assignWritingNoteNumbers,
  buildWritingRevisionSegments,
  distributeWritingCommentsAcrossRails,
  distributeWritingRevisionNotesAcrossRails,
  hasTextChangingRevisionOverlap,
  sortWritingRevisions,
} = require('../../public/writing-revisions.js');

test('sortWritingRevisions orders by source position and preserves ties by input order', () => {
  const revisions = [
    { id: 4, revision_type: 'comment', start_offset: 12, end_offset: 18 },
    { id: 1, revision_type: 'replace', start_offset: 3, end_offset: 7 },
    { id: 2, revision_type: 'comment', start_offset: 3, end_offset: 9 },
  ];

  assert.deepEqual(
    sortWritingRevisions(revisions).map((revision) => revision.id),
    [1, 2, 4]
  );
});

test('replace renders original deletion followed by insertion', () => {
  const segments = buildWritingRevisionSegments('It show growth.', [
    { id: 1, revision_type: 'replace', selected_text: 'show', replacement_text: 'shows', start_offset: 3, end_offset: 7 },
  ]);

  assert.deepEqual(
    segments.map((segment) => [segment.type, segment.text]),
    [
      ['text', 'It '],
      ['delete', 'show'],
      ['insert', 'shows'],
      ['text', ' growth.'],
    ]
  );
});

test('delete renders selected source text as deletion only', () => {
  const segments = buildWritingRevisionSegments('This is very very clear.', [
    { id: 1, revision_type: 'delete', selected_text: 'very ', start_offset: 8, end_offset: 13 },
  ]);

  assert.deepEqual(
    segments.map((segment) => [segment.type, segment.text]),
    [
      ['text', 'This is '],
      ['delete', 'very '],
      ['text', 'very clear.'],
    ]
  );
});

test('insert renders inserted text at a zero-width offset', () => {
  const segments = buildWritingRevisionSegments('Sales rose.', [
    { id: 1, revision_type: 'insert', replacement_text: 'quickly ', start_offset: 6, end_offset: 6 },
  ]);

  assert.deepEqual(
    segments.map((segment) => [segment.type, segment.text]),
    [
      ['text', 'Sales '],
      ['insert', 'quickly '],
      ['text', 'rose.'],
    ]
  );
});

test('comment adds marker while preserving original essay text', () => {
  const segments = buildWritingRevisionSegments('Sales rose quickly.', [
    { id: 1, revision_type: 'comment', selected_text: 'rose', note: 'Use a stronger verb.', start_offset: 6, end_offset: 10 },
  ]);

  assert.deepEqual(
    segments.map((segment) => [segment.type, segment.text, segment.revision?.annotation_number || null]),
    [
      ['text', 'Sales ', null],
      ['comment', 'rose', 1],
      ['text', ' quickly.', null],
    ]
  );
  assert.equal(segments.map((segment) => segment.text).join(''), 'Sales rose quickly.');
});

test('comment range can cover text around an existing correction', () => {
  const segments = buildWritingRevisionSegments('It show growth.', [
    { id: 1, revision_type: 'replace', selected_text: 'show', replacement_text: 'shows', start_offset: 3, end_offset: 7 },
    { id: 2, revision_type: 'comment', selected_text: 'It show growth.', note: 'Improve the whole sentence.', start_offset: 0, end_offset: 15 },
  ]);

  assert.deepEqual(
    segments.map((segment) => [
      segment.type,
      segment.text,
      segment.revision?.id || null,
      segment.commentRevision?.id || (segment.type === 'comment' ? segment.revision?.id : null),
      Boolean(segment.endsComment),
    ]),
    [
      ['comment', 'It ', 2, 2, false],
      ['delete', 'show', 1, 2, false],
      ['insert', 'shows', 1, 2, false],
      ['comment', ' growth.', 2, 2, true],
    ]
  );
});

test('assignWritingCommentNumbers numbers comments by source order only', () => {
  const numbered = assignWritingCommentNumbers([
    { id: 9, revision_type: 'replace', start_offset: 0, end_offset: 3 },
    { id: 4, revision_type: 'comment', start_offset: 20, end_offset: 24 },
    { id: 2, revision_type: 'comment', start_offset: 3, end_offset: 7 },
  ]);

  assert.deepEqual(
    numbered.map((revision) => [revision.id, revision.annotation_number]),
    [
      [2, 1],
      [4, 2],
    ]
  );
});

test('assignWritingNoteNumbers includes comments and text-changing revisions with notes', () => {
  const numbered = assignWritingNoteNumbers([
    { id: 9, revision_type: 'replace', note: 'Better verb agreement.', start_offset: 10, end_offset: 14 },
    { id: 4, revision_type: 'delete', note: '', start_offset: 20, end_offset: 24 },
    { id: 2, revision_type: 'comment', note: 'Explain the trend.', start_offset: 3, end_offset: 7 },
  ]);

  assert.deepEqual(
    numbered.map((revision) => [revision.id, revision.annotation_number]),
    [
      [2, 1],
      [9, 2],
    ]
  );
});

test('distributeWritingCommentsAcrossRails alternates comments left and right', () => {
  const rails = distributeWritingCommentsAcrossRails([
    { id: 1, revision_type: 'comment', start_offset: 30, end_offset: 35 },
    { id: 2, revision_type: 'comment', start_offset: 5, end_offset: 9 },
    { id: 3, revision_type: 'comment', start_offset: 18, end_offset: 22 },
  ]);

  assert.deepEqual(
    rails.left.map((revision) => [revision.id, revision.annotation_number]),
    [
      [2, 1],
      [1, 3],
    ]
  );
  assert.deepEqual(
    rails.right.map((revision) => [revision.id, revision.annotation_number]),
    [
      [3, 2],
    ]
  );
});

test('distributeWritingRevisionNotesAcrossRails alternates all note-bearing revisions', () => {
  const rails = distributeWritingRevisionNotesAcrossRails([
    { id: 1, revision_type: 'replace', note: 'Agreement', start_offset: 30, end_offset: 35 },
    { id: 2, revision_type: 'comment', note: 'Phrase', start_offset: 5, end_offset: 9 },
    { id: 3, revision_type: 'insert', note: 'Add precision', start_offset: 18, end_offset: 18 },
  ]);

  assert.deepEqual(
    rails.left.map((revision) => [revision.id, revision.annotation_number]),
    [
      [2, 1],
      [1, 3],
    ]
  );
  assert.deepEqual(
    rails.right.map((revision) => [revision.id, revision.annotation_number]),
    [
      [3, 2],
    ]
  );
});

test('hasTextChangingRevisionOverlap rejects overlapping replace/delete ranges', () => {
  const revisions = [
    { id: 1, revision_type: 'replace', start_offset: 4, end_offset: 9 },
    { id: 2, revision_type: 'comment', start_offset: 6, end_offset: 12 },
  ];

  assert.equal(
    hasTextChangingRevisionOverlap(revisions, { revision_type: 'delete', start_offset: 8, end_offset: 11 }),
    true
  );
  assert.equal(
    hasTextChangingRevisionOverlap(revisions, { revision_type: 'replace', start_offset: 10, end_offset: 14 }),
    false
  );
  assert.equal(
    hasTextChangingRevisionOverlap(revisions, { revision_type: 'comment', start_offset: 8, end_offset: 11 }),
    false
  );
});
