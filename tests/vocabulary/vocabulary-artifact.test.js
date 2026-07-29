const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');

const {
  normalizeWorkbookRows,
  validateArtifact,
  stableStringifyArtifact,
} = require('../../lib/vocabulary-artifact');

const fixturePath = path.join(__dirname, '../fixtures/ielts-vocabulary-rows.json');
const expectedPath = path.join(__dirname, '../fixtures/ielts-vocabulary-artifact.expected.json');
const EXPECTED_WORKBOOK_SHA256 = 'c822f7c1412342e69d0294e706b3bdeaf37e6a01818abfe387940bf9f64ee16f';
const APPROVED_RETENTION_ENTRIES = JSON.parse(fs.readFileSync(path.join(__dirname, '../../data/vocabulary-retention.v1.json'), 'utf8')).entries;
const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
const rows = fixture.valid_rows;
const metadata = {
  workbook_sha256: 'a'.repeat(64),
  worksheet_name: 'IELTS Active Vocabulary',
};
const ROOT_NODE_MODULES = path.join(__dirname, '../../node_modules');
const GENERATOR_PATH = path.join(__dirname, '../../scripts/build-ielts-vocabulary-artifact.mjs');

function stageGeneratorThroughSymlink(t, nodeModules = ROOT_NODE_MODULES) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ielts-vocab-cli-'));
  const realStage = path.join(root, 'real-stage');
  const linkedStage = path.join(root, 'linked-stage');
  fs.mkdirSync(path.join(realStage, 'scripts'), { recursive: true });
  fs.mkdirSync(path.join(realStage, 'lib'), { recursive: true });
  fs.copyFileSync(GENERATOR_PATH, path.join(realStage, 'scripts/build-ielts-vocabulary-artifact.mjs'));
  fs.copyFileSync(path.join(__dirname, '../../lib/vocabulary-artifact.js'), path.join(realStage, 'lib/vocabulary-artifact.js'));
  fs.symlinkSync(nodeModules, path.join(realStage, 'node_modules'), 'dir');
  fs.symlinkSync(realStage, linkedStage, 'dir');
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return { root, linkedStage, scriptPath: path.join(linkedStage, 'scripts/build-ielts-vocabulary-artifact.mjs') };
}

function createRetentionFixtureDatabase(databasePath) {
  const ids = [1, 3, 18, 19, 20, 21, 22];
  const database = new Database(databasePath);
  database.exec('CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT, pos TEXT, hint TEXT, def TEXT, ex TEXT, part_of_speech TEXT, chinese_meaning TEXT, english_definition TEXT, example_sentence TEXT, collocations TEXT, synonyms TEXT, notes TEXT);');
  const insert = database.prepare('INSERT INTO words (id, word, pos, hint, def, ex, collocations, synonyms, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [index, id] of ids.entries()) {
    const entry = APPROVED_RETENTION_ENTRIES[index];
    insert.run(
      id, entry.word, entry.part_of_speech, entry.chinese_meaning,
      entry.english_definition, entry.example_sentence,
      JSON.stringify(entry.collocations), JSON.stringify(entry.synonyms), entry.notes,
    );
  }
  database.close();
}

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

test('symlinked staged generator executes its CLI and reports invalid workbook input', (t) => {
  const { root, scriptPath } = stageGeneratorThroughSymlink(t);
  const databasePath = path.join(root, 'retention.db');
  const retentionOutputPath = path.join(root, 'retention.json');
  createRetentionFixtureDatabase(databasePath);

  const retentionRun = spawnSync(process.execPath, [
    scriptPath,
    '--retention-input', databasePath,
    '--retention-output', retentionOutputPath,
  ], { encoding: 'utf8' });
  assert.equal(retentionRun.status, 0, retentionRun.stderr);
  assert.ok(fs.existsSync(retentionOutputPath));
  assert.equal(JSON.parse(fs.readFileSync(retentionOutputPath, 'utf8')).entries.length, 7);

  const invalidWorkbookRun = spawnSync(process.execPath, [
    scriptPath,
    '--input', path.join(root, 'missing.xlsx'),
    '--output', path.join(root, 'missing-output.json'),
  ], { encoding: 'utf8' });
  assert.notEqual(invalidWorkbookRun.status, 0);
  assert.match(invalidWorkbookRun.stderr, /--input path is missing/i);
});

test('selectVocabularyWorksheet chooses the exact worksheet name regardless of tab order', (t) => {
  const { scriptPath } = stageGeneratorThroughSymlink(t);
  const moduleUrl = pathToFileURL(scriptPath).href;
  const probe = `
    import { selectVocabularyWorksheet } from ${JSON.stringify(moduleUrl)};
    const requested = { name: 'Vocabulary Database' };
    const workbook = { worksheets: {
      getItem(name) { if (name === 'Vocabulary Database') return requested; throw new Error('missing'); },
      getItemAt() { return { name: 'Not the target' }; },
    }};
    if (selectVocabularyWorksheet(workbook) !== requested) throw new Error('did not select exact worksheet');
    try { selectVocabularyWorksheet({ worksheets: { getItem() { throw new Error('missing'); } } }); }
    catch (error) { if (/Vocabulary Database/.test(error.message)) process.exit(0); }
    process.exit(1);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', probe], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('retention export rejects an approved ID whose word is not the approved snapshot word', (t) => {
  const { root, scriptPath } = stageGeneratorThroughSymlink(t);
  const databasePath = path.join(root, 'private-retention.db');
  const outputPath = path.join(root, 'private-retention.json');
  createRetentionFixtureDatabase(databasePath);
  const database = new Database(databasePath);
  database.prepare('UPDATE words SET word = ? WHERE id = 18').run('private-card');
  database.close();

  const result = spawnSync(process.execPath, [
    scriptPath,
    '--retention-input', databasePath,
    '--retention-output', outputPath,
  ], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /approved retention snapshot/i);
  assert.equal(fs.existsSync(outputPath), false);
});

test('retention validator locks the approved source keys and full content digest', (t) => {
  const { scriptPath } = stageGeneratorThroughSymlink(t);
  const artifactUrl = pathToFileURL(path.join(__dirname, '../../data/vocabulary-retention.v1.json')).href;
  const moduleUrl = pathToFileURL(scriptPath).href;
  const probe = `
    import fs from 'node:fs';
    import { validateRetentionArtifact } from ${JSON.stringify(moduleUrl)};
    const artifact = JSON.parse(fs.readFileSync(new URL(${JSON.stringify(artifactUrl)}), 'utf8'));
    artifact.entries[0].notes = 'unexpected change';
    try { validateRetentionArtifact(artifact); } catch (error) {
      if (/approved retention snapshot/i.test(error.message)) process.exit(0);
    }
    process.exit(1);
  `;
  const result = spawnSync(process.execPath, ['--input-type=module', '--eval', probe], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
});

test('retention-only CLI is dependency-light and rejects ambiguous or invalid flag combinations', (t) => {
  const { root, scriptPath } = stageGeneratorThroughSymlink(t);
  const databasePath = path.join(root, 'retention.db');
  createRetentionFixtureDatabase(databasePath);

  const retentionOnly = spawnSync(process.execPath, [scriptPath, '--retention-input', databasePath], { encoding: 'utf8' });
  assert.equal(retentionOnly.status, 0, retentionOnly.stderr);
  assert.match(retentionOnly.stdout, /local-vocabulary-retention/);

  for (const [args, message] of [
    [['--unknown', 'value'], /unknown argument/i],
    [['--output', 'out.json'], /--output requires --input/i],
    [['--input', 'file.xlsx', '--output', 'out.json', '--retention-input', databasePath], /both artifacts require explicit output paths/i],
    [['--input', 'file.xlsx', '--retention-input', databasePath], /both artifacts require explicit output paths/i],
  ]) {
    const result = spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, message);
  }
});

test('workbook mode without the workspace dependency reports the staged-runtime instruction', (t) => {
  const { root, scriptPath } = stageGeneratorThroughSymlink(t);
  const inputPath = path.join(root, 'input.xlsx');
  fs.writeFileSync(inputPath, 'not a workbook');

  const result = spawnSync(process.execPath, [
    scriptPath,
    '--input', inputPath,
    '--output', path.join(root, 'output.json'),
  ], { encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /requires @oai\/artifact-tool.*staged workspace-dependency workflow/i);
});

test('real workbook generation is opt-in through workspace dependency environment variables', {
  skip: !(process.env.VOCAB_ARTIFACT_NODE && process.env.VOCAB_ARTIFACT_NODE_MODULES && process.env.VOCAB_ARTIFACT_INPUT),
}, (t) => {
  const { root, scriptPath } = stageGeneratorThroughSymlink(t, process.env.VOCAB_ARTIFACT_NODE_MODULES);
  const outputPath = path.join(root, 'workbook.json');
  const result = spawnSync(process.env.VOCAB_ARTIFACT_NODE, [
    scriptPath,
    '--input', process.env.VOCAB_ARTIFACT_INPUT,
    '--output', outputPath,
  ], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(fs.readFileSync(outputPath, 'utf8')).row_count, 3849);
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
