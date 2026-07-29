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
