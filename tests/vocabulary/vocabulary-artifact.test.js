const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const {
  normalizeWorkbookRows,
  validateArtifact,
  stableStringifyArtifact,
} = require('../../lib/vocabulary-artifact');

const fixturePath = path.join(__dirname, '../fixtures/ielts-vocabulary-rows.json');
const expectedPath = path.join(__dirname, '../fixtures/ielts-vocabulary-artifact.expected.json');
const EXPECTED_WORKBOOK_SHA256 = 'c822f7c1412342e69d0294e706b3bdeaf37e6a01818abfe387940bf9f64ee16f';
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const rows = fixture.valid_rows;
const metadata = {
  workbook_sha256: 'a'.repeat(64),
  worksheet_name: 'IELTS Active Vocabulary',
};

test('normalizeWorkbookRows produces the deterministic representative artifact', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);

  assert.equal(
    stableStringifyArtifact(artifact),
    fs.readFileSync(expectedPath, 'utf8'),
  );
  assert.doesNotMatch(stableStringifyArtifact(artifact), /generated_at|timestamp/i);
});

test('normalizeWorkbookRows trims words, normalizes levels, and removes empty semicolon segments', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);
  const [rich, partial, sparse] = artifact.entries;

  assert.equal(rich.word, 'carbon footprint');
  assert.equal(rich.source_key, 'ielts-active:carbon footprint');
  assert.equal(rich.level, 'A');
  assert.deepEqual(rich.collocations, ['reduce emissions', 'carbon neutral', 'measure impact']);
  assert.deepEqual(rich.sentence_pattern, ['reduce a/the carbon footprint', 'have a small footprint']);
  assert.deepEqual(rich.synonyms, ['emissions', 'ecological impact']);
  assert.deepEqual(partial.collocations, ['set a benchmark', 'industry benchmark']);
  assert.deepEqual(partial.sentence_pattern, []);
  assert.equal(sparse.level, 'C');
  assert.deepEqual(sparse.synonyms, []);
});

test('normalizeWorkbookRows rejects missing words, invalid levels, and duplicate normalized words', () => {
  assert.throws(
    () => normalizeWorkbookRows([{ ...rows[0], Word: '   ' }], metadata),
    /word.*required/i,
  );
  assert.throws(
    () => normalizeWorkbookRows([fixture.invalid_level_row], metadata),
    /level.*A.*B.*C/i,
  );
  assert.throws(
    () => normalizeWorkbookRows([rows[0], fixture.duplicate_normalized_word_row], metadata),
    /duplicate.*carbon footprint/i,
  );
});

test('validateArtifact enforces artifact versions and source summary fields', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);
  assert.doesNotThrow(() => validateArtifact(artifact));

  for (const [field, value] of [
    ['schema_version', 2],
    ['normalized_key_algorithm_version', 2],
    ['workbook_sha256', 'not-a-sha256'],
    ['worksheet_name', ''],
    ['row_count', 99],
  ]) {
    assert.throws(() => validateArtifact({ ...artifact, [field]: value }), new RegExp(field));
  }

  assert.throws(
    () => validateArtifact({ ...artifact, level_counts: { A: 2, B: 1, C: 1 } }),
    /level_counts/i,
  );
});

test('validateArtifact enforces every entry field and its required type', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);
  const entry = artifact.entries[0];
  const withFirstEntry = (firstEntry) => ({
    ...artifact,
    entries: [firstEntry, ...artifact.entries.slice(1)],
  });
  const entryWithoutTopic = { ...entry };
  delete entryWithoutTopic.topic;

  assert.throws(
    () => validateArtifact(withFirstEntry(entryWithoutTopic)),
    /topic/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, collocations: 'not an array' })),
    /collocations.*array/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, synonyms: [123] })),
    /synonyms.*string/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, chinese_meaning: [] })),
    /chinese_meaning.*string/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, source: 'another-source' })),
    /source/i,
  );
});

test('validateArtifact enforces canonical entry keys, words, and semicolon-list items', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);
  const entry = artifact.entries[0];
  const withFirstEntry = (firstEntry) => ({
    ...artifact,
    entries: [firstEntry, ...artifact.entries.slice(1)],
  });

  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, extra: true })),
    /extra/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, word: ' carbon footprint' })),
    /word/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, word: 'carbon  footprint' })),
    /word/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, collocations: [''] })),
    /collocations/i,
  );
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, synonyms: [' emissions'] })),
    /synonyms/i,
  );
});

test('validateArtifact requires canonical ordinary text fields while allowing empty strings', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);
  const entry = artifact.entries[0];
  const withFirstEntry = (firstEntry) => ({
    ...artifact,
    entries: [firstEntry, ...artifact.entries.slice(1)],
  });

  for (const [field, value] of [
    ['topic', ' Environment '],
    ['chinese_meaning', '   '],
    ['example_sentence', ' Example sentence. '],
    ['learning_action', '   '],
    ['notes', ' Important note '],
  ]) {
    assert.throws(
      () => validateArtifact(withFirstEntry({ ...entry, [field]: value })),
      new RegExp(field),
    );
  }
  assert.throws(
    () => validateArtifact(withFirstEntry({ ...entry, sentence_pattern: [' a pattern '] })),
    /sentence_pattern/i,
  );
});

test('validateArtifact requires a closed level_counts object of nonnegative integers', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);

  for (const levelCounts of [
    { A: 1, B: 1 },
    { A: 1, B: 1, C: 1, D: 0 },
    { A: 1.5, B: 1, C: 1 },
    { A: -1, B: 1, C: 1 },
  ]) {
    assert.throws(
      () => validateArtifact({ ...artifact, level_counts: levelCounts }),
      /level_counts/i,
    );
  }
});

test('validateArtifact rejects generation-time metadata', () => {
  const artifact = normalizeWorkbookRows(rows, metadata);

  for (const key of ['generation_timestamp', 'generated_at', 'timestamp', 'unexpected_metadata']) {
    assert.throws(
      () => validateArtifact({ ...artifact, [key]: '2026-07-29T00:00:00.000Z' }),
      new RegExp(key),
    );
  }
});

test('stableStringifyArtifact recursively sorts object keys and has deterministic bytes', () => {
  assert.equal(
    stableStringifyArtifact({ zebra: [{ b: 2, a: 1 }], alpha: { d: 4, c: 3 } }),
    '{\n  "alpha": {\n    "c": 3,\n    "d": 4\n  },\n  "zebra": [\n    {\n      "a": 1,\n      "b": 2\n    }\n  ]\n}\n',
  );
});

test('committed IELTS workbook artifact has the complete validated corpus', () => {
  const artifactPath = path.join(__dirname, '../../data/ielts-active-vocabulary.v1.json');
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));

  assert.doesNotThrow(() => validateArtifact(artifact));
  assert.equal(artifact.schema_version, 1);
  assert.equal(artifact.normalized_key_algorithm_version, 1);
  assert.equal(artifact.worksheet_name, 'Vocabulary Database');
  assert.equal(artifact.workbook_sha256, EXPECTED_WORKBOOK_SHA256);
  assert.equal(artifact.row_count, 3849);
  assert.deepEqual(artifact.level_counts, { A: 623, B: 626, C: 2600 });
  assert.equal(artifact.entries.length, 3849);
  assert.equal(new Set(artifact.entries.map((entry) => entry.source_key)).size, 3849);
  assert.equal(new Set(artifact.entries.map((entry) => entry.word.toLowerCase())).size, 3849);
});

test('committed local retention artifact is an immutable seven-card clean-start contract', () => {
  const artifactPath = path.join(__dirname, '../../data/vocabulary-retention.v1.json');
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  const entries = artifact.entries;
  const retentionEntryFields = new Set([
    'word', 'level', 'topic', 'part_of_speech', 'chinese_meaning',
    'english_definition', 'example_sentence', 'collocations', 'synonyms',
    'sentence_pattern', 'learning_action', 'notes', 'source', 'source_key',
  ]);
  const prohibitedFields = new Set([
    'id', 'local_id', 'tags', 'mastered', 'pronunciation_id', 'pronunciation_data',
    'created_at', 'updated_at', 'last_reviewed_at', 'review_count', 'next_review_at',
  ]);

  assert.deepEqual(new Set(Object.keys(artifact)), new Set(['schema_version', 'entries']));
  assert.equal(artifact.schema_version, 1);
  assert.ok(Array.isArray(entries));
  assert.equal(entries.length, 7);
  assert.deepEqual(entries.map((entry) => entry.word).sort(), [
    'eloquent', 'pervasive', 'strike', 'strike', 'strike', 'strike', 'strike',
  ]);
  for (const entry of entries) {
    assert.deepEqual(new Set(Object.keys(entry)), retentionEntryFields);
    assert.equal(entry.level, 'C');
    assert.equal(entry.source, 'local-vocabulary-retention');
    assert.match(entry.source_key, /^local-vocabulary-retention:[a-f0-9]{64}$/);
    assert.ok(Object.hasOwn(entry, 'part_of_speech'));
    assert.ok(Object.hasOwn(entry, 'chinese_meaning'));
    assert.ok(Object.hasOwn(entry, 'english_definition'));
    assert.ok(Object.hasOwn(entry, 'example_sentence'));
    assert.ok(Object.hasOwn(entry, 'collocations'));
    assert.ok(Object.hasOwn(entry, 'synonyms'));
    assert.ok(Object.hasOwn(entry, 'sentence_pattern'));
    assert.ok(Object.hasOwn(entry, 'learning_action'));
    assert.ok(Object.hasOwn(entry, 'notes'));
    for (const field of prohibitedFields) assert.equal(Object.hasOwn(entry, field), false, `${field} must be omitted`);
  }
  assert.equal(entries.some((entry) => entry.word === 'strike' && entry.chinese_meaning === '打；击；撞'), false);
  assert.equal(new Set(entries.map((entry) => entry.source_key)).size, 7);
});

test('committed corpus source keys are unique across workbook and local retention artifacts', () => {
  const workbook = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/ielts-active-vocabulary.v1.json'), 'utf8'));
  const retention = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/vocabulary-retention.v1.json'), 'utf8'));
  const sourceKeys = [...workbook.entries, ...retention.entries].map((entry) => entry.source_key);

  assert.equal(sourceKeys.length, 3856);
  assert.equal(new Set(sourceKeys).size, 3856);
});
