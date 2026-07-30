const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const Database = require('better-sqlite3');

const importerModule = require('../../scripts/import-ielts-vocabulary');
const {
  contentFingerprint,
  createVerifiedBackup,
  importVocabularyDatabase,
  main,
  planVocabularyImport,
  runCli,
  timestampedBackupPath,
} = importerModule;

const workbookArtifact = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../data/ielts-active-vocabulary.v1.json'), 'utf8'),
);
const retentionArtifact = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../data/vocabulary-retention.v1.json'), 'utf8'),
);
const IMPORTER_PATH = path.join(__dirname, '../../scripts/import-ielts-vocabulary.js');
const PRIMARY_STRIKE = {
  word: 'strike',
  part_of_speech: 'verb',
  chinese_meaning: '打；击；撞',
  english_definition: 'to hit or come into contact with something forcefully',
  example_sentence: 'The ball struck the window and broke it.',
  collocations: ['strike someone', 'strike a blow', 'strike the ground', 'strike hard'],
  synonyms: ['hit', 'beat', 'pound'],
  notes: 'Basic physical hitting action.',
};

function createDatabase() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-import-'));
  const databasePath = path.join(directory, 'fixture.db');
  const database = new Database(databasePath);
  database.exec(`
    CREATE TABLE words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      word TEXT NOT NULL,
      pos TEXT,
      hint TEXT,
      def TEXT,
      ex TEXT,
      tags TEXT DEFAULT '[]',
      added TEXT DEFAULT (datetime('now')),
      part_of_speech TEXT DEFAULT '',
      ielts_usage TEXT DEFAULT '',
      register TEXT DEFAULT '',
      chinese_meaning TEXT DEFAULT '',
      english_definition TEXT DEFAULT '',
      example_sentence TEXT DEFAULT '',
      collocations TEXT DEFAULT '[]',
      synonyms TEXT DEFAULT '[]',
      notes TEXT DEFAULT '',
      source TEXT DEFAULT '',
      pronunciation_id INTEGER,
      updated_at TEXT
    );
  `);
  database.close();
  return databasePath;
}

function openReadonly(databasePath) {
  return new Database(databasePath, { readonly: true, fileMustExist: true });
}

function enableWalMode(databasePath) {
  const database = new Database(databasePath);
  try {
    assert.equal(database.pragma('journal_mode = WAL', { simple: true }), 'wal');
  } finally {
    database.close();
  }
}

function insertLegacyWord(databasePath, values) {
  const database = new Database(databasePath);
  const defaults = {
    word: 'legacy',
    pos: 'legacy-pos',
    hint: 'legacy hint',
    def: 'legacy def',
    ex: 'legacy example',
    tags: ['mastered', 'pronunciation', 'meaning', 'memory', 'custom'],
    added: '2020-01-02 03:04:05',
    part_of_speech: 'legacy part of speech',
    ielts_usage: 'legacy IELTS usage',
    register: 'formal',
    chinese_meaning: 'legacy Chinese meaning',
    english_definition: 'legacy English definition',
    example_sentence: 'legacy rich example',
    collocations: ['legacy collocation'],
    synonyms: ['legacy synonym'],
    notes: 'legacy notes',
    source: 'legacy source',
    pronunciation_id: 42,
    updated_at: '2021-02-03 04:05:06',
    ...values,
  };
  database.prepare(`
    INSERT INTO words (
      word, pos, hint, def, ex, tags, added, part_of_speech, ielts_usage,
      register, chinese_meaning, english_definition, example_sentence,
      collocations, synonyms, notes, source, pronunciation_id, updated_at
    ) VALUES (
      @word, @pos, @hint, @def, @ex, @tags, @added, @part_of_speech, @ielts_usage,
      @register, @chinese_meaning, @english_definition, @example_sentence,
      @collocations, @synonyms, @notes, @source, @pronunciation_id, @updated_at
    )
  `).run({
    ...defaults,
    tags: JSON.stringify(defaults.tags),
    collocations: JSON.stringify(defaults.collocations),
    synonyms: JSON.stringify(defaults.synonyms),
  });
  database.close();
  return defaults;
}

function createApprovedCurrentDatabase() {
  const databasePath = createDatabase();
  const uniqueEntries = [
    retentionArtifact.entries.find((entry) => entry.word === 'eloquent'),
    workbookArtifact.entries.find((entry) => entry.word === 'mitigate'),
    retentionArtifact.entries.find((entry) => entry.word === 'pervasive'),
  ];
  for (const entry of uniqueEntries) {
    insertLegacyWord(databasePath, {
      word: entry.word,
      pos: entry.part_of_speech || 'verb',
      hint: entry.chinese_meaning,
      def: entry.english_definition || 'preserved definition',
      ex: entry.example_sentence || 'preserved example',
      part_of_speech: entry.part_of_speech || 'verb',
      chinese_meaning: entry.chinese_meaning,
      english_definition: entry.english_definition || 'preserved definition',
      example_sentence: entry.example_sentence || 'preserved example',
      collocations: entry.collocations,
      synonyms: entry.synonyms,
      tags: ['mastered', 'meaning'],
    });
  }
  for (const [index, entry] of [
    PRIMARY_STRIKE,
    ...retentionArtifact.entries.filter((item) => item.word === 'strike'),
  ].entries()) {
    insertLegacyWord(databasePath, {
      word: entry.word,
      pos: entry.part_of_speech,
      hint: entry.chinese_meaning,
      def: entry.english_definition,
      ex: entry.example_sentence,
      part_of_speech: entry.part_of_speech,
      chinese_meaning: entry.chinese_meaning,
      english_definition: entry.english_definition,
      example_sentence: entry.example_sentence,
      collocations: entry.collocations,
      synonyms: entry.synonyms,
      notes: entry.notes,
      pronunciation_id: 200 + index,
      tags: ['mastered', 'pronunciation', `strike-${index}`],
    });
  }
  return databasePath;
}

function snapshotVocabularyRows(databasePath) {
  const database = openReadonly(databasePath);
  try {
    return database.prepare('SELECT * FROM words ORDER BY id').all();
  } finally {
    database.close();
  }
}

function snapshotWordsSchema(databasePath) {
  const database = openReadonly(databasePath);
  try {
    return database.prepare('PRAGMA table_xinfo(words)').all();
  } finally {
    database.close();
  }
}

async function runSafeImport(options) {
  return importVocabularyDatabase({
    ...options,
    backupDirectory: options.backupDirectory
      || fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-safe-import-')),
  });
}

test('public importer API does not expose backup-bypassing mutation helpers', () => {
  assert.equal(Object.hasOwn(importerModule, 'applyVocabularyImport'), false);
  assert.equal(Object.hasOwn(importerModule, 'applyVocabularyImportToOpenDatabase'), false);
  assert.equal(Object.hasOwn(importerModule, 'ensureImporterSchema'), false);
});

test('schema migration conditionally adds importer columns and partial unique index', async () => {
  const databasePath = createDatabase();

  await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });

  const database = openReadonly(databasePath);
  const columns = new Map(
    database.prepare('PRAGMA table_info(words)').all().map((column) => [column.name, column.type]),
  );
  for (const column of ['level', 'topic', 'sentence_pattern', 'learning_action', 'source_key']) {
    assert.equal(columns.get(column), 'TEXT');
  }
  const index = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'words_source_key_unique'",
  ).get();
  assert.match(index.sql, /UNIQUE INDEX/i);
  assert.match(index.sql, /WHERE source_key IS NOT NULL/i);
  database.close();

  await assert.doesNotReject(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
  );
});

test('schema migration rejects a conflicting importer index definition', async () => {
  const databasePath = createDatabase();
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-incompatible-schema-backup-'),
  );
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN source_key TEXT;
    CREATE INDEX words_source_key_unique ON words(source_key);
  `);
  writable.close();

  await assert.rejects(
    runSafeImport({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
    }),
    /source key index.*definition/i,
  );
  assert.deepEqual(fs.readdirSync(backupDirectory), []);

  const database = openReadonly(databasePath);
  const index = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'words_source_key_unique'",
  ).get();
  assert.match(index.sql, /^CREATE INDEX /i);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'level'),
    false,
  );
  database.close();
});

test('schema migration rejects an importer index with an extra partial predicate', async () => {
  const databasePath = createDatabase();
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN source_key TEXT;
    CREATE UNIQUE INDEX words_source_key_unique
    ON words(source_key)
    WHERE source_key IS NOT NULL AND length(source_key) > 0;
  `);
  writable.close();

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source key index.*definition/i,
  );

  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'level'),
    false,
  );
  database.close();
});

test('dry-run rejects a conflicting importer index without mutation', () => {
  const databasePath = createDatabase();
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN source_key TEXT;
    CREATE INDEX words_source_key_unique ON words(source_key);
  `);
  writable.close();
  const before = fs.readFileSync(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source key index.*definition/i,
  );
  assert.deepEqual(fs.readFileSync(databasePath), before);
});

test('dry-run rejects an importer column with the wrong declared type', () => {
  const databasePath = createDatabase();
  const writable = new Database(databasePath);
  writable.exec('ALTER TABLE words ADD COLUMN source_key INTEGER');
  writable.close();
  const before = fs.readFileSync(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source_key.*declared type.*TEXT/i,
  );
  assert.deepEqual(fs.readFileSync(databasePath), before);
});

test('dry-run rejects generated or hidden importer columns', () => {
  const databasePath = createDatabase();
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words
    ADD COLUMN source_key TEXT GENERATED ALWAYS AS (lower(word)) VIRTUAL
  `);
  writable.close();
  const before = fs.readFileSync(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source_key.*ordinary.*non-generated/i,
  );
  assert.deepEqual(fs.readFileSync(databasePath), before);
});

test('dry-run rejects incompatible source-key nullability and default semantics', () => {
  const databasePath = createDatabase();
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words
    ADD COLUMN source_key TEXT NOT NULL DEFAULT ''
  `);
  writable.close();
  const before = fs.readFileSync(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source_key.*nullable.*NULL default/i,
  );
  assert.deepEqual(fs.readFileSync(databasePath), before);
});

test('clean import inserts the complete corpus with exact workbook and retention fields', async () => {
  const databasePath = createDatabase();

  const {
    backup_path: backupPath,
    restore_smoke_path: restoreSmokePath,
    ...report
  } = await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });
  assert.ok(fs.existsSync(backupPath));
  assert.ok(fs.existsSync(restoreSmokePath));

  assert.deepEqual(report, {
    existing_rows: 0,
    inserted_rows: 3856,
    updated_rows: 0,
    final_rows: 3856,
    levels: { A: 623, B: 626, C: 2607 },
    ambiguous: [],
  });

  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  assert.deepEqual(
    database.prepare('SELECT level, COUNT(*) AS count FROM words GROUP BY level ORDER BY level').all(),
    [
      { level: 'A', count: 623 },
      { level: 'B', count: 626 },
      { level: 'C', count: 2607 },
    ],
  );

  const imported = workbookArtifact.entries.find((entry) => (
    entry.chinese_meaning
    && entry.example_sentence
    && entry.collocations.length
    && entry.synonyms.length
    && entry.sentence_pattern.length
    && entry.learning_action
    && entry.notes
  ));
  assert.ok(imported, 'committed workbook must contain one representative rich entry');
  const workbookRow = database.prepare('SELECT * FROM words WHERE source_key = ?').get(imported.source_key);
  assert.equal(workbookRow.word, imported.word);
  assert.equal(workbookRow.pos, '');
  assert.equal(workbookRow.hint, imported.chinese_meaning);
  assert.equal(workbookRow.def, '');
  assert.equal(workbookRow.ex, imported.example_sentence);
  assert.deepEqual(JSON.parse(workbookRow.tags), []);
  assert.equal(workbookRow.part_of_speech, '');
  assert.equal(workbookRow.ielts_usage, '');
  assert.equal(workbookRow.register, '');
  assert.equal(workbookRow.chinese_meaning, imported.chinese_meaning);
  assert.equal(workbookRow.english_definition, '');
  assert.equal(workbookRow.example_sentence, imported.example_sentence);
  assert.deepEqual(JSON.parse(workbookRow.collocations), imported.collocations);
  assert.deepEqual(JSON.parse(workbookRow.synonyms), imported.synonyms);
  assert.equal(workbookRow.notes, imported.notes);
  assert.equal(workbookRow.source, imported.source);
  assert.equal(workbookRow.pronunciation_id, null);
  assert.equal(workbookRow.level, imported.level);
  assert.equal(workbookRow.topic, imported.topic);
  assert.deepEqual(JSON.parse(workbookRow.sentence_pattern), imported.sentence_pattern);
  assert.equal(workbookRow.learning_action, imported.learning_action);
  assert.equal(workbookRow.source_key, imported.source_key);
  assert.match(workbookRow.added, /^\d{4}-\d{2}-\d{2} /);

  const retained = retentionArtifact.entries[0];
  const retentionRow = database.prepare('SELECT * FROM words WHERE source_key = ?').get(retained.source_key);
  assert.equal(retentionRow.word, retained.word);
  assert.equal(retentionRow.pos, retained.part_of_speech);
  assert.equal(retentionRow.part_of_speech, retained.part_of_speech);
  assert.equal(retentionRow.hint, retained.chinese_meaning);
  assert.equal(retentionRow.chinese_meaning, retained.chinese_meaning);
  assert.equal(retentionRow.def, retained.english_definition);
  assert.equal(retentionRow.english_definition, retained.english_definition);
  assert.equal(retentionRow.ex, retained.example_sentence);
  assert.equal(retentionRow.example_sentence, retained.example_sentence);
  assert.deepEqual(JSON.parse(retentionRow.collocations), retained.collocations);
  assert.deepEqual(JSON.parse(retentionRow.synonyms), retained.synonyms);
  assert.deepEqual(JSON.parse(retentionRow.sentence_pattern), retained.sentence_pattern);
  assert.equal(retentionRow.notes, retained.notes);
  assert.equal(retentionRow.source, retained.source);
  assert.equal(retentionRow.pronunciation_id, null);
  database.close();
});

test('clean import materializes the approved primary strike fingerprint for re-import', async () => {
  const databasePath = createDatabase();

  await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });

  const database = openReadonly(databasePath);
  const row = database.prepare(
    "SELECT * FROM words WHERE source_key = 'ielts-active:strike'",
  ).get();
  assert.equal(contentFingerprint(row), contentFingerprint(PRIMARY_STRIKE));
  database.close();
});

test('normal merge adopts a trimmed case-insensitive match and preserves non-workbook fields', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => (
    entry.word !== 'strike'
    && entry.example_sentence
    && entry.collocations.length
    && entry.synonyms.length
    && entry.sentence_pattern.length
    && entry.learning_action
    && entry.notes
  ));
  const legacy = insertLegacyWord(databasePath, {
    word: `  ${imported.word.toUpperCase()}  `,
  });

  const report = await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });

  assert.equal(report.existing_rows, 1);
  assert.equal(report.inserted_rows, 3855);
  assert.equal(report.updated_rows, 1);
  assert.equal(report.final_rows, 3856);

  const database = openReadonly(databasePath);
  const row = database.prepare('SELECT * FROM words WHERE source_key = ?').get(imported.source_key);
  assert.equal(row.word, legacy.word);
  assert.equal(row.level, imported.level);
  assert.equal(row.source, imported.source);
  assert.equal(row.source_key, imported.source_key);
  assert.equal(row.topic, imported.topic);
  assert.equal(row.chinese_meaning, imported.chinese_meaning);
  assert.equal(row.hint, imported.chinese_meaning);
  assert.equal(row.example_sentence, imported.example_sentence);
  assert.equal(row.ex, imported.example_sentence);
  assert.deepEqual(JSON.parse(row.collocations), imported.collocations);
  assert.deepEqual(JSON.parse(row.synonyms), imported.synonyms);
  assert.deepEqual(JSON.parse(row.sentence_pattern), imported.sentence_pattern);
  assert.equal(row.learning_action, imported.learning_action);
  assert.equal(row.notes, imported.notes);

  assert.equal(row.pos, legacy.pos);
  assert.equal(row.part_of_speech, legacy.part_of_speech);
  assert.equal(row.def, legacy.def);
  assert.equal(row.english_definition, legacy.english_definition);
  assert.equal(row.ielts_usage, legacy.ielts_usage);
  assert.equal(row.register, legacy.register);
  assert.equal(row.pronunciation_id, legacy.pronunciation_id);
  assert.equal(row.added, legacy.added);
  assert.equal(row.updated_at, legacy.updated_at);
  assert.deepEqual(JSON.parse(row.tags), ['mastered', 'custom']);
  database.close();
});

test('blank workbook values preserve richer existing content, mastered, pronunciation, and timestamp', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => (
    entry.word !== 'strike'
    && !entry.example_sentence
    && !entry.collocations.length
    && !entry.synonyms.length
    && !entry.sentence_pattern.length
    && !entry.learning_action
    && !entry.notes
  ));
  const legacy = insertLegacyWord(databasePath, {
    word: imported.word,
    tags: ['mastered', 'memory', 'keep-me'],
  });
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN level TEXT;
    ALTER TABLE words ADD COLUMN topic TEXT;
    ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
    ALTER TABLE words ADD COLUMN learning_action TEXT;
    ALTER TABLE words ADD COLUMN source_key TEXT;
  `);
  writable.prepare(`
    UPDATE words
    SET topic = ?, sentence_pattern = ?, learning_action = ?
  `).run('legacy topic', JSON.stringify(['legacy sentence pattern']), 'legacy learning action');
  writable.close();

  await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });

  const database = openReadonly(databasePath);
  const row = database.prepare('SELECT * FROM words WHERE source_key = ?').get(imported.source_key);
  assert.equal(row.chinese_meaning, imported.chinese_meaning);
  assert.equal(row.hint, imported.chinese_meaning);
  assert.equal(row.topic, imported.topic);
  assert.equal(row.example_sentence, legacy.example_sentence);
  assert.equal(row.ex, legacy.ex);
  assert.deepEqual(JSON.parse(row.collocations), legacy.collocations);
  assert.deepEqual(JSON.parse(row.synonyms), legacy.synonyms);
  assert.deepEqual(JSON.parse(row.sentence_pattern), ['legacy sentence pattern']);
  assert.equal(row.learning_action, 'legacy learning action');
  assert.equal(row.notes, legacy.notes);
  assert.deepEqual(JSON.parse(row.tags), ['mastered', 'keep-me']);
  assert.equal(row.pronunciation_id, legacy.pronunciation_id);
  assert.equal(row.added, legacy.added);
  assert.equal(row.pos, legacy.pos);
  assert.equal(row.part_of_speech, legacy.part_of_speech);
  assert.equal(row.def, legacy.def);
  assert.equal(row.english_definition, legacy.english_definition);
  assert.equal(row.ielts_usage, legacy.ielts_usage);
  assert.equal(row.register, legacy.register);
  database.close();
});

test('six approved strike fingerprints reconcile one-to-one without a seventh sense', async () => {
  const databasePath = createDatabase();
  const workbookStrike = workbookArtifact.entries.find((entry) => entry.word === 'strike');
  const retentionStrikes = retentionArtifact.entries.filter((entry) => entry.word === 'strike');
  const strikeEntries = [
    {
      ...PRIMARY_STRIKE,
      expectedSourceKey: workbookStrike.source_key,
    },
    ...retentionStrikes.map((entry) => ({
      ...entry,
      expectedSourceKey: entry.source_key,
    })),
  ];
  const preserved = new Map();
  for (const [index, entry] of strikeEntries.entries()) {
    const values = insertLegacyWord(databasePath, {
      word: index % 2 ? ' STRIKE ' : 'strike',
      pos: entry.part_of_speech,
      hint: entry.chinese_meaning,
      def: entry.english_definition,
      ex: entry.example_sentence,
      tags: ['mastered', 'meaning', `sense-${index}`],
      added: `2020-01-0${index + 1} 03:04:05`,
      part_of_speech: entry.part_of_speech,
      chinese_meaning: entry.chinese_meaning,
      english_definition: entry.english_definition,
      example_sentence: entry.example_sentence,
      collocations: entry.collocations,
      synonyms: entry.synonyms,
      notes: entry.notes,
      pronunciation_id: 100 + index,
      updated_at: `2021-02-0${index + 1} 04:05:06`,
    });
    preserved.set(entry.expectedSourceKey, values);
  }

  const report = await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });

  assert.equal(report.existing_rows, 6);
  assert.equal(report.inserted_rows, 3850);
  assert.equal(report.updated_rows, 6);
  assert.equal(report.final_rows, 3856);
  const database = openReadonly(databasePath);
  const rows = database.prepare(
    "SELECT * FROM words WHERE lower(trim(word)) = 'strike' ORDER BY id",
  ).all();
  assert.equal(rows.length, 6);
  assert.deepEqual(
    new Set(rows.map((row) => row.source_key)),
    new Set(strikeEntries.map((entry) => entry.expectedSourceKey)),
  );
  for (const row of rows) {
    const original = preserved.get(row.source_key);
    assert.ok(original, `unexpected strike source key ${row.source_key}`);
    assert.equal(row.level, 'C');
    assert.equal(row.topic, workbookStrike.topic);
    assert.equal(row.source, workbookStrike.source);
    assert.equal(row.pos, original.pos);
    assert.equal(row.part_of_speech, original.part_of_speech);
    assert.equal(row.hint, original.hint);
    assert.equal(row.chinese_meaning, original.chinese_meaning);
    assert.equal(row.def, original.def);
    assert.equal(row.english_definition, original.english_definition);
    assert.equal(row.ex, original.ex);
    assert.equal(row.example_sentence, original.example_sentence);
    assert.deepEqual(JSON.parse(row.collocations), original.collocations);
    assert.deepEqual(JSON.parse(row.synonyms), original.synonyms);
    assert.equal(row.notes, original.notes);
    assert.equal(row.pronunciation_id, original.pronunciation_id);
    assert.equal(row.added, original.added);
    assert.equal(row.updated_at, original.updated_at);
    assert.deepEqual(
      JSON.parse(row.tags),
      ['mastered', `sense-${original.pronunciation_id - 100}`],
    );
  }
  database.close();
});

test('corrupted source-keyed strike fingerprint aborts dry-run and import without mutation', async () => {
  const databasePath = createApprovedCurrentDatabase();
  await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });
  const workbookStrike = workbookArtifact.entries.find((entry) => entry.word === 'strike');
  const writable = new Database(databasePath);
  writable.prepare(`
    UPDATE words
    SET english_definition = ?, def = ?, tags = ?
    WHERE source_key = ?
  `).run(
    'corrupted keyed strike definition',
    'corrupted keyed strike definition',
    JSON.stringify(['mastered', 'custom-corruption-marker']),
    workbookStrike.source_key,
  );
  writable.close();
  const before = snapshotVocabularyRows(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source-keyed strike.*fingerprint/i,
  );
  assert.deepEqual(snapshotVocabularyRows(databasePath), before);

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source-keyed strike.*fingerprint/i,
  );
  assert.deepEqual(snapshotVocabularyRows(databasePath), before);
});

test('swapped source-keyed strike fingerprints abort dry-run and import without mutation', async () => {
  const databasePath = createApprovedCurrentDatabase();
  await runSafeImport({ databasePath, workbookArtifact, retentionArtifact });
  const workbookStrike = workbookArtifact.entries.find((entry) => entry.word === 'strike');
  const retentionStrike = retentionArtifact.entries.find((entry) => entry.word === 'strike');
  const writable = new Database(databasePath);
  writable.transaction(() => {
    writable.prepare('UPDATE words SET source_key = ? WHERE source_key = ?').run(
      'temporary:strike-source-key-swap',
      workbookStrike.source_key,
    );
    writable.prepare('UPDATE words SET source_key = ? WHERE source_key = ?').run(
      workbookStrike.source_key,
      retentionStrike.source_key,
    );
    writable.prepare('UPDATE words SET source_key = ? WHERE source_key = ?').run(
      retentionStrike.source_key,
      'temporary:strike-source-key-swap',
    );
  }).immediate();
  writable.close();
  const before = snapshotVocabularyRows(databasePath);

  assert.throws(
    () => planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source-keyed strike.*fingerprint/i,
  );
  assert.deepEqual(snapshotVocabularyRows(databasePath), before);

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source-keyed strike.*fingerprint/i,
  );
  assert.deepEqual(snapshotVocabularyRows(databasePath), before);
});

test('ambiguous non-strike reconciliation aborts before schema or content mutation', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => entry.word !== 'strike');
  insertLegacyWord(databasePath, { word: imported.word, hint: 'first' });
  insertLegacyWord(databasePath, { word: imported.word.toUpperCase(), hint: 'second' });

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /ambiguous.*reconciliation/i,
  );

  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 2);
  assert.deepEqual(
    database.prepare('SELECT hint, tags FROM words ORDER BY id').all(),
    [
      { hint: 'first', tags: '["mastered","pronunciation","meaning","memory","custom"]' },
      { hint: 'second', tags: '["mastered","pronunciation","meaning","memory","custom"]' },
    ],
  );
  const columns = database.prepare('PRAGMA table_info(words)').all().map((column) => column.name);
  assert.equal(columns.includes('source_key'), false);
  database.close();
});

test('ambiguous non-strike reconciliation aborts when one duplicate is already source-keyed', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => entry.word !== 'strike');
  insertLegacyWord(databasePath, { word: imported.word, hint: 'source-keyed' });
  insertLegacyWord(databasePath, { word: imported.word.toUpperCase(), hint: 'unresolved' });
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN level TEXT;
    ALTER TABLE words ADD COLUMN topic TEXT;
    ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
    ALTER TABLE words ADD COLUMN learning_action TEXT;
    ALTER TABLE words ADD COLUMN source_key TEXT;
  `);
  writable.prepare('UPDATE words SET source_key = ? WHERE hint = ?').run(
    imported.source_key,
    'source-keyed',
  );
  writable.close();

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /ambiguous.*reconciliation/i,
  );

  const database = openReadonly(databasePath);
  assert.deepEqual(
    database.prepare('SELECT hint, source_key, tags FROM words ORDER BY id').all(),
    [
      {
        hint: 'source-keyed',
        source_key: imported.source_key,
        tags: '["mastered","pronunciation","meaning","memory","custom"]',
      },
      {
        hint: 'unresolved',
        source_key: null,
        tags: '["mastered","pronunciation","meaning","memory","custom"]',
      },
    ],
  );
  database.close();
});

test('source-keyed row with the wrong normalized word aborts before mutation', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => entry.word !== 'strike');
  insertLegacyWord(databasePath, {
    word: 'wrong keyed identity',
    tags: ['mastered', 'meaning', 'custom'],
  });
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN level TEXT;
    ALTER TABLE words ADD COLUMN topic TEXT;
    ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
    ALTER TABLE words ADD COLUMN learning_action TEXT;
    ALTER TABLE words ADD COLUMN source_key TEXT;
  `);
  writable.prepare('UPDATE words SET source_key = ?').run(imported.source_key);
  writable.close();

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /source_key.*word identity/i,
  );

  const database = openReadonly(databasePath);
  assert.deepEqual(
    database.prepare('SELECT word, source_key, tags FROM words').get(),
    {
      word: 'wrong keyed identity',
      source_key: imported.source_key,
      tags: '["mastered","meaning","custom"]',
    },
  );
  database.close();
});

test('backup aborts before writing when the WAL checkpoint is busy or fails', async () => {
  let backupCalled = false;
  const busyDatabase = {
    pragma() {
      return [{ busy: 1, log: 3, checkpointed: 2 }];
    },
    async backup() {
      backupCalled = true;
    },
  };
  await assert.rejects(
    createVerifiedBackup(busyDatabase, '/not-used/source.db', '/not-used/backup.db'),
    /checkpoint.*busy/i,
  );
  assert.equal(backupCalled, false);

  const incompleteDatabase = {
    pragma() {
      return [{ busy: 0, log: 3, checkpointed: 2 }];
    },
    async backup() {
      backupCalled = true;
    },
  };
  await assert.rejects(
    createVerifiedBackup(incompleteDatabase, '/not-used/source.db', '/not-used/backup.db'),
    /checkpoint.*incomplete/i,
  );
  assert.equal(backupCalled, false);

  const failedDatabase = {
    pragma() {
      throw new Error('checkpoint exploded');
    },
    async backup() {
      backupCalled = true;
    },
  };
  await assert.rejects(
    createVerifiedBackup(failedDatabase, '/not-used/source.db', '/not-used/backup.db'),
    /checkpoint exploded/i,
  );
  assert.equal(backupCalled, false);
});

test('verified backup restores through SQLite backup and passes integrity and representative counts', async () => {
  const databasePath = createDatabase();
  insertLegacyWord(databasePath, { word: 'backup sentinel' });
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-backup-'));
  const backupPath = path.join(directory, 'snapshot.db');
  const database = new Database(databasePath);
  database.pragma('journal_mode = WAL');
  database.prepare('UPDATE words SET hint = ? WHERE word = ?').run('in WAL', 'backup sentinel');

  const result = await createVerifiedBackup(database, databasePath, backupPath);

  database.close();
  assert.equal(result.backupPath, backupPath);
  assert.equal(result.restorePath, `${backupPath}.restore-smoke.db`);
  assert.equal(result.integrity_check, 'ok');
  assert.equal(result.representative_counts.words, 1);
  const restored = openReadonly(result.restorePath);
  assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
  assert.deepEqual(
    restored.prepare('SELECT word, hint FROM words').get(),
    { word: 'backup sentinel', hint: 'in WAL' },
  );
  restored.close();
});

test('invalid artifact rollback leaves schema and content unchanged', async () => {
  const databasePath = createDatabase();
  insertLegacyWord(databasePath, { word: 'rollback sentinel', hint: 'unchanged' });
  const invalidWorkbook = {
    ...workbookArtifact,
    row_count: workbookArtifact.row_count + 1,
  };

  await assert.rejects(
    runSafeImport({
      databasePath,
      workbookArtifact: invalidWorkbook,
      retentionArtifact,
    }),
    /row_count/i,
  );

  const database = openReadonly(databasePath);
  assert.deepEqual(
    database.prepare('SELECT word, hint FROM words').get(),
    { word: 'rollback sentinel', hint: 'unchanged' },
  );
  const columns = database.prepare('PRAGMA table_info(words)').all().map((column) => column.name);
  assert.equal(columns.includes('source_key'), false);
  database.close();
});

test('internally consistent but unapproved workbook artifact is rejected before mutation', async () => {
  const databasePath = createDatabase();
  const entry = workbookArtifact.entries[0];
  const unapprovedWorkbook = {
    ...workbookArtifact,
    entries: [entry],
    row_count: 1,
    level_counts: {
      A: entry.level === 'A' ? 1 : 0,
      B: entry.level === 'B' ? 1 : 0,
      C: entry.level === 'C' ? 1 : 0,
    },
  };

  await assert.rejects(
    runSafeImport({
      databasePath,
      workbookArtifact: unapprovedWorkbook,
      retentionArtifact,
    }),
    /workbook.*approved.*(?:snapshot|content digest)/i,
  );

  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('invalid retention artifact content rollback leaves schema and content unchanged', async () => {
  const databasePath = createDatabase();
  insertLegacyWord(databasePath, { word: 'retention rollback sentinel', hint: 'unchanged' });
  const invalidRetention = {
    ...retentionArtifact,
    entries: retentionArtifact.entries.map((entry, index) => (
      index === 0 ? { ...entry, notes: 'unapproved snapshot change' } : entry
    )),
  };

  await assert.rejects(
    runSafeImport({
      databasePath,
      workbookArtifact,
      retentionArtifact: invalidRetention,
    }),
    /retention.*(?:snapshot|content digest)/i,
  );

  const database = openReadonly(databasePath);
  assert.deepEqual(
    database.prepare('SELECT word, hint FROM words').get(),
    { word: 'retention rollback sentinel', hint: 'unchanged' },
  );
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('unmatched existing row aborts rather than creating a divergent final corpus', async () => {
  const databasePath = createDatabase();
  insertLegacyWord(databasePath, {
    word: 'private unmatched card',
    tags: ['mastered', 'custom'],
  });

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /unmatched existing vocabulary rows/i,
  );

  const database = openReadonly(databasePath);
  assert.deepEqual(
    database.prepare('SELECT word, tags FROM words').get(),
    { word: 'private unmatched card', tags: '["mastered","custom"]' },
  );
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('exact postcondition rolls back an AFTER INSERT trigger that rewrites an approved source key', async () => {
  const databasePath = createDatabase();
  const rewritten = workbookArtifact.entries.find((entry) => entry.word !== 'strike');
  const writable = new Database(databasePath);
  writable.exec(`
    ALTER TABLE words ADD COLUMN level TEXT;
    ALTER TABLE words ADD COLUMN topic TEXT;
    ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
    ALTER TABLE words ADD COLUMN learning_action TEXT;
    ALTER TABLE words ADD COLUMN source_key TEXT;
    CREATE UNIQUE INDEX words_source_key_unique
    ON words(source_key) WHERE source_key IS NOT NULL;
    CREATE TRIGGER rewrite_imported_source_key
    AFTER INSERT ON words
    WHEN NEW.source_key = '${rewritten.source_key.replaceAll("'", "''")}'
    BEGIN
      UPDATE words
      SET source_key = 'adversarial:replacement-key'
      WHERE id = NEW.id;
    END;
  `);
  writable.close();
  const rowsBefore = snapshotVocabularyRows(databasePath);
  const schemaBefore = snapshotWordsSchema(databasePath);

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /approved source key.*mapping|post-import.*mapping/i,
  );

  assert.deepEqual(snapshotVocabularyRows(databasePath), rowsBefore);
  assert.deepEqual(snapshotWordsSchema(databasePath), schemaBefore);
});

test('exact postcondition rolls back an AFTER UPDATE trigger that rewrites an approved word', async () => {
  const databasePath = createApprovedCurrentDatabase();
  const writable = new Database(databasePath);
  writable.exec(`
    CREATE TRIGGER rewrite_updated_word
    AFTER UPDATE OF source ON words
    WHEN lower(trim(NEW.word)) = 'mitigate'
    BEGIN
      UPDATE words
      SET word = 'adversarial rewritten word'
      WHERE id = NEW.id;
    END;
  `);
  writable.close();
  const rowsBefore = snapshotVocabularyRows(databasePath);
  const schemaBefore = snapshotWordsSchema(databasePath);

  await assert.rejects(
    runSafeImport({ databasePath, workbookArtifact, retentionArtifact }),
    /approved source key.*mapping|post-import.*mapping/i,
  );

  assert.deepEqual(snapshotVocabularyRows(databasePath), rowsBefore);
  assert.deepEqual(snapshotWordsSchema(databasePath), schemaBefore);
});

test('permanent mid-import trigger failure rolls back partial rows and schema migration', async () => {
  const databasePath = createDatabase();
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-mid-import-'));
  const triggerEntry = workbookArtifact.entries[100];
  const writable = new Database(databasePath);
  writable.exec(`
    CREATE TRIGGER fail_mid_import
    AFTER INSERT ON words
    WHEN NEW.word = '${triggerEntry.word.replaceAll("'", "''")}'
    BEGIN
      SELECT RAISE(ABORT, 'forced permanent mid-import failure');
    END;
  `);
  writable.close();
  const rowsBefore = snapshotVocabularyRows(databasePath);
  const schemaBefore = snapshotWordsSchema(databasePath);

  await assert.rejects(
    runSafeImport({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
    }),
    /forced permanent mid-import failure/i,
  );

  assert.deepEqual(snapshotVocabularyRows(databasePath), rowsBefore);
  assert.deepEqual(snapshotWordsSchema(databasePath), schemaBefore);
  assert.equal(
    fs.readdirSync(backupDirectory).filter((name) => name.endsWith('.backup.db')).length,
    1,
  );
});

test('backup publish race leaves a colliding symlink and its sentinel target untouched', async () => {
  const databasePath = createDatabase();
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-backup-race-'));
  const sentinelPath = path.join(backupDirectory, 'sentinel.txt');
  fs.writeFileSync(sentinelPath, 'do not overwrite');
  const rowsBefore = snapshotVocabularyRows(databasePath);
  const schemaBefore = snapshotWordsSchema(databasePath);
  let racedBackupPath;

  await assert.rejects(
    importVocabularyDatabase({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
      beforeBackupPublish({ backupPath }) {
        racedBackupPath = backupPath;
        fs.symlinkSync(sentinelPath, backupPath);
      },
    }),
    /backup publish failed.*already exists/i,
  );

  assert.equal(fs.lstatSync(racedBackupPath).isSymbolicLink(), true);
  assert.equal(fs.readFileSync(sentinelPath, 'utf8'), 'do not overwrite');
  assert.deepEqual(snapshotVocabularyRows(databasePath), rowsBefore);
  assert.deepEqual(snapshotWordsSchema(databasePath), schemaBefore);
  assert.equal(
    fs.readdirSync(backupDirectory).some((name) => name.startsWith('.shuck-vocabulary-backup-')),
    false,
  );
});

test('restore-smoke publish race removes its published backup without touching the sentinel', async () => {
  const databasePath = createDatabase();
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-restore-publish-race-'),
  );
  const rowsBefore = snapshotVocabularyRows(databasePath);
  const schemaBefore = snapshotWordsSchema(databasePath);
  let racedBackupPath;
  let racedRestorePath;

  await assert.rejects(
    importVocabularyDatabase({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
      beforeBackupPublish({ backupPath, restorePath }) {
        racedBackupPath = backupPath;
        racedRestorePath = restorePath;
        fs.writeFileSync(restorePath, 'restore sentinel');
      },
    }),
    /restore-smoke publish failed.*already exists/i,
  );

  assert.equal(fs.existsSync(racedBackupPath), false);
  assert.equal(fs.readFileSync(racedRestorePath, 'utf8'), 'restore sentinel');
  assert.deepEqual(snapshotVocabularyRows(databasePath), rowsBefore);
  assert.deepEqual(snapshotWordsSchema(databasePath), schemaBefore);
  assert.equal(
    fs.readdirSync(backupDirectory).some((name) => name.startsWith('.shuck-vocabulary-backup-')),
    false,
  );
});

test('real import creates a verified backup before mutation and is idempotent on re-import', async () => {
  const databasePath = createDatabase();
  const imported = workbookArtifact.entries.find((entry) => (
    entry.word !== 'strike' && entry.example_sentence && entry.notes
  ));
  const legacy = insertLegacyWord(databasePath, {
    word: imported.word.toUpperCase(),
    tags: ['mastered', 'pronunciation', 'custom'],
  });
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-real-backup-'));

  const first = await importVocabularyDatabase({
    databasePath,
    workbookArtifact,
    retentionArtifact,
    backupDirectory,
  });
  const databaseAfterFirst = openReadonly(databasePath);
  const firstRow = databaseAfterFirst.prepare('SELECT * FROM words WHERE source_key = ?').get(imported.source_key);
  databaseAfterFirst.close();

  assert.equal(first.inserted_rows, 3855);
  assert.equal(first.updated_rows, 1);
  assert.ok(fs.existsSync(first.backup_path));
  assert.ok(fs.existsSync(first.restore_smoke_path));
  const firstBackup = openReadonly(first.backup_path);
  assert.equal(firstBackup.prepare('SELECT COUNT(*) AS count FROM words').get().count, 1);
  assert.equal(
    firstBackup.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get('words', 'source_key'),
    undefined,
  );
  firstBackup.close();

  const second = await importVocabularyDatabase({
    databasePath,
    workbookArtifact,
    retentionArtifact,
    backupDirectory,
  });
  assert.equal(second.existing_rows, 3856);
  assert.equal(second.inserted_rows, 0);
  assert.equal(second.updated_rows, 3856);
  assert.equal(second.final_rows, 3856);

  const databaseAfterSecond = openReadonly(databasePath);
  const secondRow = databaseAfterSecond.prepare('SELECT * FROM words WHERE source_key = ?').get(imported.source_key);
  assert.equal(databaseAfterSecond.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  assert.equal(secondRow.added, legacy.added);
  assert.equal(secondRow.pronunciation_id, legacy.pronunciation_id);
  assert.deepEqual(JSON.parse(secondRow.tags), ['mastered', 'custom']);
  assert.deepEqual(secondRow, firstRow);
  databaseAfterSecond.close();
});

test('real import holds a write lock continuously from verified backup through mutation', async () => {
  const databasePath = createApprovedCurrentDatabase();
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-lock-backup-'));
  let hookCalled = false;

  const report = await importVocabularyDatabase({
    databasePath,
    workbookArtifact,
    retentionArtifact,
    backupDirectory,
    beforeMutation() {
      hookCalled = true;
      const concurrent = new Database(databasePath, { timeout: 0 });
      concurrent.pragma('busy_timeout = 0');
      assert.throws(
        () => concurrent.prepare(
          "UPDATE words SET notes = 'concurrent write' WHERE word = 'mitigate'",
        ).run(),
        (error) => error.code === 'SQLITE_BUSY',
      );
      concurrent.close();
    },
  });

  assert.equal(hookCalled, true);
  assert.equal(report.final_rows, 3856);
});

test('dry-run plans the approved current database without backup or mutation', () => {
  const databasePath = createApprovedCurrentDatabase();
  const backupDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-dry-backup-'));
  const before = fs.readFileSync(databasePath);

  const report = planVocabularyImport({
    databasePath,
    workbookArtifact,
    retentionArtifact,
  });

  assert.deepEqual(report, {
    existing_rows: 9,
    inserted_rows: 3847,
    updated_rows: 9,
    final_rows: 3856,
    levels: { A: 623, B: 626, C: 2607 },
    ambiguous: [],
  });
  assert.deepEqual(fs.readdirSync(backupDirectory), []);
  assert.deepEqual(fs.readFileSync(databasePath), before);
  const database = openReadonly(databasePath);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('CLI dry-run uses committed artifacts, writes an optional JSON report, and never backs up', () => {
  const databasePath = createApprovedCurrentDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-cli-dry-'));
  const reportPath = path.join(directory, 'dry-report.json');
  const before = fs.readFileSync(databasePath);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', directory,
    '--report', reportPath,
    '--dry-run',
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report, JSON.parse(fs.readFileSync(reportPath, 'utf8')));
  assert.deepEqual(report, {
    existing_rows: 9,
    inserted_rows: 3847,
    updated_rows: 9,
    final_rows: 3856,
    levels: { A: 623, B: 626, C: 2607 },
    ambiguous: [],
  });
  assert.deepEqual(
    fs.readdirSync(directory).sort(),
    ['dry-report.json'],
  );
  assert.deepEqual(fs.readFileSync(databasePath), before);
});

test('CLI validates required, unknown, duplicate, missing-value, and path arguments strictly', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-cli-invalid-'));
  const missingPath = path.join(directory, 'missing.json');
  for (const [args, message] of [
    [[], /--db is required/i],
    [['--db'], /missing value.*--db/i],
    [['--db', databasePath, '--unknown', 'x'], /unknown argument/i],
    [['--db', databasePath, '--db', databasePath], /duplicate argument/i],
    [['--db', databasePath, '--workbook', missingPath, '--dry-run'], /workbook.*missing/i],
    [['--db', missingPath, '--dry-run'], /database.*missing/i],
    [['--db', databasePath, '--backup-dir', missingPath], /backup directory.*missing/i],
  ]) {
    const result = spawnSync(process.execPath, [IMPORTER_PATH, ...args], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, `${args.join(' ')} unexpectedly succeeded`);
    assert.match(result.stderr, message);
  }
});

test('CLI report rejects direct, symlink, and hardlink aliases of the database', () => {
  const databasePath = createApprovedCurrentDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-report-alias-'));
  const symlinkPath = path.join(directory, 'database-symlink.db');
  const hardlinkPath = path.join(directory, 'database-hardlink.db');
  fs.symlinkSync(databasePath, symlinkPath);
  fs.linkSync(databasePath, hardlinkPath);
  const before = fs.readFileSync(databasePath);

  for (const reportPath of [databasePath, symlinkPath, hardlinkPath]) {
    const result = spawnSync(process.execPath, [
      IMPORTER_PATH,
      '--db', databasePath,
      '--report', reportPath,
      '--dry-run',
    ], { encoding: 'utf8' });
    assert.notEqual(result.status, 0, `${reportPath} unexpectedly succeeded`);
    assert.match(result.stderr, /report.*same file.*database/i);
    assert.deepEqual(fs.readFileSync(databasePath), before);
  }
  const database = openReadonly(databasePath);
  assert.equal(database.pragma('integrity_check', { simple: true }), 'ok');
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 9);
  database.close();
});

test('CLI rejects a directory report destination before backup or database mutation', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-report-directory-'));
  const reportDirectory = path.join(directory, 'report-target');
  const backupDirectory = path.join(directory, 'backups');
  fs.mkdirSync(reportDirectory);
  fs.mkdirSync(backupDirectory);
  const before = fs.readFileSync(databasePath);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', backupDirectory,
    '--report', reportDirectory,
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /report.*regular file/i);
  assert.deepEqual(fs.readFileSync(databasePath), before);
  assert.deepEqual(fs.readdirSync(backupDirectory), []);
  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('CLI rejects a dangling report symlink as an occupied unsafe destination', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-report-dangling-'));
  const reportPath = path.join(directory, 'report.json');
  fs.symlinkSync(path.join(directory, 'missing-target.json'), reportPath);
  const before = fs.readFileSync(databasePath);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--report', reportPath,
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /report.*dangling symbolic link/i);
  assert.deepEqual(fs.readFileSync(databasePath), before);
  assert.equal(fs.lstatSync(reportPath).isSymbolicLink(), true);
});

test('CLI rejects a special-file report destination before backup or database mutation', (context) => {
  if (process.platform === 'win32') {
    context.skip('special-file path is POSIX-specific');
    return;
  }
  const databasePath = createDatabase();
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-special-report-backup-'),
  );
  const before = fs.readFileSync(databasePath);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', backupDirectory,
    '--report', '/dev/null',
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /report.*regular file/i);
  assert.deepEqual(fs.readFileSync(databasePath), before);
  assert.deepEqual(fs.readdirSync(backupDirectory), []);
});

test('CLI rejects an existing regular report before backup or database mutation', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-existing-report-'));
  const backupDirectory = path.join(directory, 'backups');
  const reportPath = path.join(directory, 'report.json');
  fs.mkdirSync(backupDirectory);
  fs.writeFileSync(reportPath, 'preserve me');
  const before = fs.readFileSync(databasePath);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', backupDirectory,
    '--report', reportPath,
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /report.*must not already exist/i);
  assert.deepEqual(fs.readFileSync(databasePath), before);
  assert.equal(fs.readFileSync(reportPath, 'utf8'), 'preserve me');
  assert.deepEqual(fs.readdirSync(backupDirectory), []);
});

test('timestamped backup path excludes reserved report and restore-smoke paths', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-reserved-backup-'));
  const timestamp = new Date('2026-07-29T03:04:05.000Z');
  const firstCandidate = path.join(
    directory,
    `${path.basename(databasePath)}.20260729T030405.backup.db`,
  );

  assert.equal(
    timestampedBackupPath(databasePath, directory, [firstCandidate], timestamp),
    path.join(directory, `${path.basename(databasePath)}.20260729T030405-1.backup.db`),
  );
  assert.equal(
    timestampedBackupPath(
      databasePath,
      directory,
      [`${firstCandidate}.restore-smoke.db`],
      timestamp,
    ),
    path.join(directory, `${path.basename(databasePath)}.20260729T030405-1.backup.db`),
  );
});

test('timestamped backup path treats a dangling symlink as occupied', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-dangling-backup-'));
  const timestamp = new Date('2026-07-29T03:04:05.000Z');
  const firstCandidate = path.join(
    directory,
    `${path.basename(databasePath)}.20260729T030405.backup.db`,
  );
  fs.symlinkSync(path.join(directory, 'missing-backup-target.db'), firstCandidate);

  assert.equal(
    timestampedBackupPath(databasePath, directory, [], timestamp),
    path.join(directory, `${path.basename(databasePath)}.20260729T030405-1.backup.db`),
  );
});

test('timestamped backup path protects case aliases on case-insensitive filesystems', (context) => {
  const databasePath = createDatabase();
  const rootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-case-alias-'));
  const directory = path.join(rootDirectory, '12345');
  fs.mkdirSync(directory);
  const probePath = path.join(rootDirectory, 'CaseProbe');
  const probeAlias = path.join(rootDirectory, 'caseprobe');
  fs.writeFileSync(probePath, 'probe');
  let caseInsensitive = false;
  try {
    const original = fs.statSync(probePath);
    const alias = fs.statSync(probeAlias);
    caseInsensitive = original.dev === alias.dev && original.ino === alias.ino;
  } catch {
    // This filesystem is case-sensitive.
  }
  fs.unlinkSync(probePath);
  if (!caseInsensitive) {
    context.skip('filesystem is case-sensitive');
    return;
  }

  const timestamp = new Date('2026-07-29T03:04:05.000Z');
  const firstCandidate = path.join(
    directory,
    `${path.basename(databasePath)}.20260729T030405.backup.db`,
  );
  const reportAlias = path.join(directory, path.basename(firstCandidate).toUpperCase());

  assert.equal(
    timestampedBackupPath(databasePath, directory, [reportAlias], timestamp),
    path.join(directory, `${path.basename(databasePath)}.20260729T030405-1.backup.db`),
  );
});

test('CLI real import writes backup and restore paths into its JSON report', () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-cli-real-'));
  const reportPath = path.join(directory, 'real-report.json');

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', directory,
    '--report', reportPath,
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  assert.deepEqual(report, JSON.parse(result.stdout));
  assert.equal(report.inserted_rows, 3856);
  assert.equal(report.updated_rows, 0);
  assert.equal(report.final_rows, 3856);
  assert.deepEqual(report.levels, { A: 623, B: 626, C: 2607 });
  assert.ok(fs.existsSync(report.backup_path));
  assert.ok(fs.existsSync(report.restore_smoke_path));
  const restored = openReadonly(report.restore_smoke_path);
  assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
  assert.equal(restored.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  restored.close();
});

test('CLI real import succeeds after committing a WAL-mode database and cleans SQLite staging sidecars', () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-cli-wal-'));
  const backupDirectory = path.join(directory, 'backups');
  const reportPath = path.join(directory, 'real-report.json');
  fs.mkdirSync(backupDirectory);

  const result = spawnSync(process.execPath, [
    IMPORTER_PATH,
    '--db', databasePath,
    '--backup-dir', backupDirectory,
    '--report', reportPath,
  ], { encoding: 'utf8' });

  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.deepEqual(report, JSON.parse(fs.readFileSync(reportPath, 'utf8')));
  assert.deepEqual(
    {
      inserted_rows: report.inserted_rows,
      updated_rows: report.updated_rows,
      final_rows: report.final_rows,
      levels: report.levels,
    },
    {
      inserted_rows: 3856,
      updated_rows: 0,
      final_rows: 3856,
      levels: { A: 623, B: 626, C: 2607 },
    },
  );
  assert.equal(
    fs.readdirSync(backupDirectory)
      .some((name) => name.startsWith('.shuck-vocabulary-backup-')),
    false,
  );
  const imported = openReadonly(databasePath);
  assert.equal(imported.pragma('integrity_check', { simple: true }), 'ok');
  assert.equal(imported.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  imported.close();
  for (const backupPath of [report.backup_path, report.restore_smoke_path]) {
    const backup = openReadonly(backupPath);
    assert.equal(backup.pragma('integrity_check', { simple: true }), 'ok');
    assert.equal(backup.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
    backup.close();
  }
});

test('WAL staging cleanup still blocks an unrelated private entry', async () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-wal-unexpected-entry-'),
  );
  let privateDirectory;
  let failure;

  try {
    await importVocabularyDatabase({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
      beforeBackupPublish() {
        const privateNames = fs.readdirSync(backupDirectory)
          .filter((name) => name.startsWith('.shuck-vocabulary-backup-'));
        assert.equal(privateNames.length, 1);
        privateDirectory = path.join(backupDirectory, privateNames[0]);
        fs.writeFileSync(path.join(privateDirectory, 'unrelated.txt'), 'do not remove');
      },
    });
  } catch (error) {
    failure = error;
  }

  assert.equal(failure?.name, 'ImportPostCommitCleanupError');
  assert.equal(failure?.code, 'IMPORT_COMMITTED_CLEANUP_FAILED');
  assert.equal(failure?.committed, true);
  assert.match(failure?.message || '', /import committed.*cleanup failed/i);
  assert.match(failure?.message || '', /unexpected private staging entry.*unrelated\.txt/i);
  assert.equal(failure?.backupPath && fs.existsSync(failure.backupPath), true);
  assert.equal(failure?.restoreSmokePath && fs.existsSync(failure.restoreSmokePath), true);
  assert.equal(failure?.stagingDirectory, privateDirectory);
  assert.match(failure?.message || '', new RegExp(privateDirectory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const imported = openReadonly(databasePath);
  assert.equal(imported.pragma('integrity_check', { simple: true }), 'ok');
  assert.equal(imported.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  imported.close();
  assert.equal(
    fs.readFileSync(path.join(privateDirectory, 'unrelated.txt'), 'utf8'),
    'do not remove',
  );
});

test('CLI reports a committed import distinctly when backup staging cleanup fails', async () => {
  assert.equal(typeof runCli, 'function');
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-cli-post-commit-cleanup-'),
  );
  let stderr = '';

  const exitCode = await runCli([
    '--db', databasePath,
    '--backup-dir', backupDirectory,
  ], {
    beforeBackupPublish() {
      const privateName = fs.readdirSync(backupDirectory)
        .find((name) => name.startsWith('.shuck-vocabulary-backup-'));
      fs.writeFileSync(path.join(backupDirectory, privateName, 'unrelated.txt'), 'preserve');
    },
    stderr: {
      write(chunk) {
        stderr += chunk;
      },
    },
  });

  assert.equal(exitCode, 1);
  assert.match(stderr, /import committed.*cleanup failed/i);
  assert.match(stderr, /backup path: .*\.backup\.db/i);
  assert.doesNotMatch(stderr, /roll(?:ed)?back/i);
  const imported = openReadonly(databasePath);
  assert.equal(imported.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  imported.close();
});

test('a primary import failure remains primary when private staging cleanup also fails', async () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const backupDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-primary-and-cleanup-failure-'),
  );
  const primaryFailure = new Error('primary backup publication hook failed');
  let privateDirectory;
  let failure;

  try {
    await importVocabularyDatabase({
      databasePath,
      workbookArtifact,
      retentionArtifact,
      backupDirectory,
      beforeBackupPublish() {
        const privateName = fs.readdirSync(backupDirectory)
          .find((name) => name.startsWith('.shuck-vocabulary-backup-'));
        privateDirectory = path.join(backupDirectory, privateName);
        fs.writeFileSync(path.join(privateDirectory, 'unrelated.txt'), 'preserve');
        throw primaryFailure;
      },
    });
  } catch (error) {
    failure = error;
  }

  assert.equal(failure, primaryFailure);
  assert.match(failure.message, /primary backup publication hook failed/i);
  assert.match(
    failure.cleanupError?.message || '',
    /unexpected private staging entry blocks cleanup: unrelated\.txt/i,
  );
  assert.equal(
    fs.readFileSync(path.join(privateDirectory, 'unrelated.txt'), 'utf8'),
    'preserve',
  );
  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('report staging cleanup failure after publication reports the committed recovery paths', async () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-report-post-commit-cleanup-'),
  );
  const reportPath = path.join(directory, 'report.json');
  let reportStagingDirectory;
  let failure;

  try {
    await main([
      '--db', databasePath,
      '--backup-dir', directory,
      '--report', reportPath,
    ], {
      beforeReportPublish({ stagedPath }) {
        reportStagingDirectory = path.dirname(stagedPath);
        fs.writeFileSync(
          path.join(reportStagingDirectory, 'unrelated.txt'),
          'preserve report sibling',
        );
      },
    });
  } catch (error) {
    failure = error;
  }

  assert.equal(failure?.name, 'ImportPostCommitCleanupError');
  assert.equal(failure?.code, 'IMPORT_COMMITTED_CLEANUP_FAILED');
  assert.equal(failure?.committed, true);
  assert.equal(failure?.reportPath, reportPath);
  assert.equal(failure?.reportStagingDirectory, reportStagingDirectory);
  assert.equal(failure?.backupPath && fs.existsSync(failure.backupPath), true);
  assert.equal(failure?.restoreSmokePath && fs.existsSync(failure.restoreSmokePath), true);
  assert.equal(fs.existsSync(reportPath), true);
  assert.match(failure?.message || '', /import committed.*cleanup failed/i);
  assert.match(failure?.message || '', /report path: .*report\.json/i);
  assert.match(failure?.message || '', /unexpected private staging entry.*unrelated\.txt/i);
  assert.equal(
    fs.readFileSync(path.join(reportStagingDirectory, 'unrelated.txt'), 'utf8'),
    'preserve report sibling',
  );
  const imported = openReadonly(databasePath);
  assert.equal(imported.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  imported.close();
});

test('CLI reports committed report cleanup failure without claiming rollback', async () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-cli-report-cleanup-'),
  );
  const reportPath = path.join(directory, 'report.json');
  let stderr = '';

  const exitCode = await runCli([
    '--db', databasePath,
    '--backup-dir', directory,
    '--report', reportPath,
  ], {
    beforeReportPublish({ stagedPath }) {
      fs.writeFileSync(path.join(path.dirname(stagedPath), 'unrelated.txt'), 'preserve');
    },
    stderr: {
      write(chunk) {
        stderr += chunk;
      },
    },
  });

  assert.equal(exitCode, 1);
  assert.match(stderr, /import committed.*cleanup failed/i);
  assert.match(stderr, /backup path: .*\.backup\.db/i);
  assert.match(stderr, /restore-smoke path: .*\.restore-smoke\.db/i);
  assert.match(stderr, /report path: .*report\.json/i);
  assert.doesNotMatch(stderr, /roll(?:ed)?back/i);
  assert.equal(fs.existsSync(reportPath), true);
  const imported = openReadonly(databasePath);
  assert.equal(imported.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  imported.close();
});

test('a primary import failure remains primary when report staging cleanup also fails', async () => {
  const databasePath = createDatabase();
  enableWalMode(databasePath);
  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'shuck-vocabulary-primary-report-cleanup-'),
  );
  const reportPath = path.join(directory, 'report.json');
  const primaryFailure = new Error('primary report-backed import failed');
  let reportStagingDirectory;
  let failure;

  try {
    await main([
      '--db', databasePath,
      '--backup-dir', directory,
      '--report', reportPath,
    ], {
      beforeBackupPublish() {
        const privateName = fs.readdirSync(directory)
          .find((name) => name.startsWith('.shuck-vocabulary-report-'));
        reportStagingDirectory = path.join(directory, privateName);
        fs.writeFileSync(
          path.join(reportStagingDirectory, 'unrelated.txt'),
          'preserve report sibling',
        );
        throw primaryFailure;
      },
    });
  } catch (error) {
    failure = error;
  }

  assert.equal(failure, primaryFailure);
  assert.match(failure.message, /primary report-backed import failed/i);
  assert.match(
    failure.cleanupError?.message || '',
    /unexpected private staging entry blocks cleanup: unrelated\.txt/i,
  );
  assert.equal(fs.existsSync(reportPath), false);
  assert.equal(
    fs.readFileSync(path.join(reportStagingDirectory, 'unrelated.txt'), 'utf8'),
    'preserve report sibling',
  );
  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
  assert.equal(
    database.prepare('PRAGMA table_info(words)').all().some((column) => column.name === 'source_key'),
    false,
  );
  database.close();
});

test('report publish race reports committed state without touching a symlink sentinel target', async () => {
  const databasePath = createDatabase();
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'shuck-vocabulary-report-failure-'));
  const reportPath = path.join(directory, 'report.json');
  const sentinelPath = path.join(directory, 'sentinel.txt');
  fs.writeFileSync(sentinelPath, 'do not overwrite');
  await assert.rejects(
    main([
      '--db', databasePath,
      '--backup-dir', directory,
      '--report', reportPath,
    ], {
      beforeReportPublish({ finalPath }) {
        assert.equal(finalPath, reportPath);
        fs.symlinkSync(sentinelPath, finalPath);
      },
    }),
    /import committed but report publish failed.*backup path: .*\.backup\.db.*already exists/i,
  );

  const database = openReadonly(databasePath);
  assert.equal(database.prepare('SELECT COUNT(*) AS count FROM words').get().count, 3856);
  database.close();
  assert.equal(fs.lstatSync(reportPath).isSymbolicLink(), true);
  assert.equal(fs.readFileSync(sentinelPath, 'utf8'), 'do not overwrite');
  assert.equal(
    fs.readdirSync(directory).filter((name) => name.endsWith('.backup.db')).length,
    1,
  );
  assert.equal(
    fs.readdirSync(directory).some((name) => name.startsWith('.shuck-vocabulary-report-')),
    false,
  );
});

test('package scripts expose argument-forwarding vocabulary import commands', () => {
  const packageJson = JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'));
  assert.equal(
    packageJson.scripts['vocab:import:dry'],
    'node scripts/import-ielts-vocabulary.js --dry-run',
  );
  assert.equal(
    packageJson.scripts['vocab:import'],
    'node scripts/import-ielts-vocabulary.js',
  );
});
