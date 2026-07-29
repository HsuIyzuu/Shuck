#!/usr/bin/env node

const Database = require('better-sqlite3');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {
  stableStringifyArtifact,
  validateArtifact,
} = require('../lib/vocabulary-artifact');

const IMPORTER_COLUMNS = [
  ['level', 'TEXT'],
  ['topic', 'TEXT'],
  ['sentence_pattern', 'TEXT'],
  ['learning_action', 'TEXT'],
  ['source_key', 'TEXT'],
];
const RETENTION_FIELDS = new Set([
  'word',
  'level',
  'topic',
  'part_of_speech',
  'chinese_meaning',
  'english_definition',
  'example_sentence',
  'collocations',
  'synonyms',
  'sentence_pattern',
  'learning_action',
  'notes',
  'source',
  'source_key',
]);
const PRIMARY_STRIKE_FINGERPRINT_FIELDS = {
  word: 'strike',
  part_of_speech: 'verb',
  chinese_meaning: '打；击；撞',
  english_definition: 'to hit or come into contact with something forcefully',
  example_sentence: 'The ball struck the window and broke it.',
};
const DEFAULT_WORKBOOK_PATH = path.join(__dirname, '../data/ielts-active-vocabulary.v1.json');
const DEFAULT_RETENTION_PATH = path.join(__dirname, '../data/vocabulary-retention.v1.json');
const APPROVED_WORKBOOK_CONTENT_SHA256 = '4275413efcfb460a655c27ac88196268c307cea4843af571fcd561b23e91ba38';
const APPROVED_RETENTION_CONTENT_SHA256 = '37aedd2865b20e83cc5a29c9bbcdf46f506a85f9e75aa5acf69daaa4082cec28';
const CLI_VALUE_ARGUMENTS = new Set(['db', 'workbook', 'retention', 'backup-dir', 'report']);
const CLI_BOOLEAN_ARGUMENTS = new Set(['dry-run']);

function validateRetentionArtifact(artifact) {
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new Error('retention artifact must be an object');
  }
  if (artifact.schema_version !== 1 || !Array.isArray(artifact.entries)) {
    throw new Error('retention artifact must use schema version 1 and contain entries');
  }
  if (Object.keys(artifact).some((key) => !['schema_version', 'entries'].includes(key))) {
    throw new Error('retention artifact has unexpected top-level fields');
  }
  const sourceKeys = new Set();
  for (const entry of artifact.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('retention entries must be objects');
    }
    if (
      Object.keys(entry).length !== RETENTION_FIELDS.size
      || Object.keys(entry).some((key) => !RETENTION_FIELDS.has(key))
    ) {
      throw new Error('retention entry has unexpected fields');
    }
    for (const field of ['collocations', 'synonyms', 'sentence_pattern']) {
      if (!Array.isArray(entry[field]) || entry[field].some((item) => typeof item !== 'string')) {
        throw new Error(`retention entry ${field} must be an array of strings`);
      }
    }
    for (const field of [...RETENTION_FIELDS].filter(
      (name) => !['collocations', 'synonyms', 'sentence_pattern'].includes(name),
    )) {
      if (typeof entry[field] !== 'string') {
        throw new Error(`retention entry ${field} must be a string`);
      }
    }
    if (entry.level !== 'C') throw new Error('retention entry level must be C');
    if (!entry.word.trim()) throw new Error('retention entry word is required');
    if (!entry.source_key || sourceKeys.has(entry.source_key)) {
      throw new Error('retention source keys must be present and unique');
    }
    if (entry.source_key !== `local-vocabulary-retention:${contentFingerprint(entry)}`) {
      throw new Error('retention source_key does not match content fingerprint');
    }
    sourceKeys.add(entry.source_key);
  }
  const contentDigest = createHash('sha256')
    .update(stableStringifyArtifact(artifact))
    .digest('hex');
  if (contentDigest !== APPROVED_RETENTION_CONTENT_SHA256) {
    throw new Error('retention snapshot content digest does not match the approved artifact');
  }
  return artifact;
}

function validateArtifacts(workbookArtifact, retentionArtifact) {
  validateArtifact(workbookArtifact);
  const workbookContentDigest = createHash('sha256')
    .update(stableStringifyArtifact(workbookArtifact))
    .digest('hex');
  if (workbookContentDigest !== APPROVED_WORKBOOK_CONTENT_SHA256) {
    throw new Error('workbook approved snapshot content digest does not match');
  }
  validateRetentionArtifact(retentionArtifact);
  const sourceKeys = new Set();
  for (const entry of [...workbookArtifact.entries, ...retentionArtifact.entries]) {
    if (sourceKeys.has(entry.source_key)) {
      throw new Error(`duplicate source key across artifacts: ${entry.source_key}`);
    }
    sourceKeys.add(entry.source_key);
  }
}

function ensureImporterSchema(database) {
  const columns = new Set(
    database.prepare('PRAGMA table_info(words)').all().map((column) => column.name),
  );
  if (columns.size === 0) throw new Error('words table is missing');
  for (const [name, type] of IMPORTER_COLUMNS) {
    if (!columns.has(name)) {
      database.exec(`ALTER TABLE words ADD COLUMN ${name} ${type}`);
    }
  }
  database.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS words_source_key_unique
    ON words(source_key) WHERE source_key IS NOT NULL
  `);
  const index = database.prepare('PRAGMA index_list(words)').all().find(
    (entry) => entry.name === 'words_source_key_unique',
  );
  const indexColumns = database.prepare('PRAGMA index_info(words_source_key_unique)').all();
  const indexSql = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'words_source_key_unique'",
  ).get()?.sql || '';
  const normalizedSql = indexSql
    .replace(/["'`\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  if (
    !index
    || index.unique !== 1
    || index.partial !== 1
    || indexColumns.length !== 1
    || indexColumns[0].name !== 'source_key'
    || normalizedSql
      !== 'create unique index words_source_key_unique on words(source_key) where source_key is not null'
  ) {
    throw new Error('source key index definition is not the required partial unique index');
  }
}

function insertEntry(statement, entry, includeLexicalDetails) {
  const partOfSpeech = includeLexicalDetails ? entry.part_of_speech : '';
  const englishDefinition = includeLexicalDetails ? entry.english_definition : '';
  statement.run({
    word: entry.word,
    pos: partOfSpeech,
    hint: entry.chinese_meaning,
    def: englishDefinition,
    ex: entry.example_sentence,
    tags: '[]',
    part_of_speech: partOfSpeech,
    ielts_usage: '',
    register: '',
    chinese_meaning: entry.chinese_meaning,
    english_definition: englishDefinition,
    example_sentence: entry.example_sentence,
    collocations: JSON.stringify(entry.collocations),
    synonyms: JSON.stringify(entry.synonyms),
    notes: entry.notes,
    source: entry.source,
    pronunciation_id: null,
    level: entry.level,
    topic: entry.topic,
    sentence_pattern: JSON.stringify(entry.sentence_pattern),
    learning_action: entry.learning_action,
    source_key: entry.source_key,
  });
}

function normalizedMatchWord(value) {
  return String(value ?? '').trim().toLowerCase();
}

function normalizedFingerprintWord(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function preferredText(primary, compatibility) {
  const primaryText = String(primary ?? '').trim();
  return primaryText || String(compatibility ?? '').trim();
}

function contentFingerprint(value) {
  const fields = [
    normalizedFingerprintWord(value.word),
    preferredText(value.part_of_speech, value.pos).toLowerCase(),
    preferredText(value.chinese_meaning, value.hint),
    preferredText(value.english_definition, value.def),
    preferredText(value.example_sentence, value.ex),
  ];
  return createHash('sha256').update(fields.join('\u001f')).digest('hex');
}

function cleanTags(value) {
  let tags;
  try {
    tags = value ? JSON.parse(value) : [];
  } catch {
    throw new Error('matched row tags must be a JSON array');
  }
  if (!Array.isArray(tags)) throw new Error('matched row tags must be a JSON array');
  return tags.filter((tag) => !['pronunciation', 'meaning', 'memory'].includes(tag));
}

function buildReconciliationPlan(database, workbookArtifact, retentionArtifact) {
  const rows = database.prepare('SELECT * FROM words ORDER BY id').all();
  const bySourceKey = new Map();
  const byWord = new Map();
  for (const row of rows) {
    if (row.source_key) bySourceKey.set(row.source_key, row);
    const key = normalizedMatchWord(row.word);
    const candidates = byWord.get(key) || [];
    candidates.push(row);
    byWord.set(key, candidates);
  }

  const targets = [
    ...workbookArtifact.entries.map((entry) => ({ entry, retention: false })),
    ...retentionArtifact.entries.map((entry) => ({ entry, retention: true })),
  ];
  const targetWordCounts = new Map();
  for (const { entry } of targets) {
    const key = normalizedMatchWord(entry.word);
    targetWordCounts.set(key, (targetWordCounts.get(key) || 0) + 1);
  }
  const workbookStrike = workbookArtifact.entries.find(
    (entry) => normalizedMatchWord(entry.word) === 'strike',
  );
  const strikeTargets = targets.filter(
    ({ entry }) => normalizedMatchWord(entry.word) === 'strike',
  );
  if (workbookStrike && strikeTargets.length === 6) {
    for (const target of strikeTargets) {
      target.specialStrike = true;
      target.sourceOverride = workbookStrike.source;
      target.topicOverride = workbookStrike.topic;
      target.expectedFingerprint = target.retention
        ? contentFingerprint(target.entry)
        : contentFingerprint(PRIMARY_STRIKE_FINGERPRINT_FIELDS);
    }
  }

  const claimedIds = new Set();
  const inserts = [];
  const updates = [];
  const ambiguous = [...byWord.entries()]
    .filter(([word, candidates]) => word !== 'strike' && candidates.length > 1)
    .map(([word, candidates]) => ({
      word,
      candidate_ids: candidates.map((row) => row.id),
    }));
  for (const target of targets) {
    const exact = bySourceKey.get(target.entry.source_key);
    if (exact) {
      if (normalizedMatchWord(exact.word) !== normalizedMatchWord(target.entry.word)) {
        throw new Error(`source_key word identity mismatch for row ${exact.id}`);
      }
      if (
        target.specialStrike
        && contentFingerprint(exact) !== target.expectedFingerprint
      ) {
        throw new Error(`source-keyed strike fingerprint mismatch for row ${exact.id}`);
      }
      if (claimedIds.has(exact.id)) throw new Error(`row ${exact.id} matched multiple target entries`);
      claimedIds.add(exact.id);
      updates.push({ ...target, row: exact });
      continue;
    }

    const wordKey = normalizedMatchWord(target.entry.word);
    const candidates = (byWord.get(wordKey) || []).filter((row) => !claimedIds.has(row.id));
    if (target.specialStrike && (byWord.get(wordKey) || []).length > 0) {
      const fingerprintMatches = candidates.filter(
        (row) => contentFingerprint(row) === target.expectedFingerprint,
      );
      if (fingerprintMatches.length === 1) {
        claimedIds.add(fingerprintMatches[0].id);
        updates.push({ ...target, row: fingerprintMatches[0] });
        continue;
      }
      ambiguous.push({
        word: target.entry.word,
        candidate_ids: candidates.map((row) => row.id),
      });
      continue;
    }
    if (targetWordCounts.get(wordKey) === 1 && candidates.length === 1) {
      claimedIds.add(candidates[0].id);
      updates.push({ ...target, row: candidates[0] });
      continue;
    }
    if (candidates.length > 0) {
      ambiguous.push({
        word: target.entry.word,
        candidate_ids: candidates.map((row) => row.id),
      });
      continue;
    }
    inserts.push(target);
  }
  const originalStrikeCandidates = byWord.get('strike') || [];
  if (
    strikeTargets.length === 6
    && originalStrikeCandidates.length > 0
    && originalStrikeCandidates.some((row) => !claimedIds.has(row.id))
  ) {
    ambiguous.push({
      word: 'strike',
      candidate_ids: originalStrikeCandidates
        .filter((row) => !claimedIds.has(row.id))
        .map((row) => row.id),
    });
  }
  if (ambiguous.length) {
    const error = new Error(`ambiguous vocabulary reconciliation: ${ambiguous.map((item) => item.word).join(', ')}`);
    error.ambiguous = ambiguous;
    throw error;
  }
  const unmatchedRows = rows.filter((row) => !claimedIds.has(row.id));
  if (unmatchedRows.length) {
    throw new Error(
      `unmatched existing vocabulary rows: ${unmatchedRows.map((row) => `${row.id}:${row.word}`).join(', ')}`,
    );
  }
  return {
    existingRows: rows.length,
    inserts,
    updates,
    unmatchedRows,
    ambiguous: [],
  };
}

function updateMatchedEntry(database, target) {
  const { entry, retention, row } = target;
  const assignments = [
    'level = @level',
    'source = @source',
    'source_key = @source_key',
    'tags = @tags',
  ];
  const values = {
    id: row.id,
    level: entry.level,
    source: target.sourceOverride || entry.source,
    source_key: entry.source_key,
    tags: JSON.stringify(cleanTags(row.tags)),
  };
  if (target.topicOverride) {
    assignments.push('topic = @topic');
    values.topic = target.topicOverride;
  }
  if (!retention && !target.specialStrike) {
    if (entry.topic && !target.topicOverride) {
      assignments.push('topic = @topic');
      values.topic = entry.topic;
    }
    if (entry.chinese_meaning) {
      assignments.push('chinese_meaning = @chinese_meaning', 'hint = @hint');
      values.chinese_meaning = entry.chinese_meaning;
      values.hint = entry.chinese_meaning;
    }
    if (entry.example_sentence) {
      assignments.push('example_sentence = @example_sentence', 'ex = @ex');
      values.example_sentence = entry.example_sentence;
      values.ex = entry.example_sentence;
    }
    if (entry.collocations.length) {
      assignments.push('collocations = @collocations');
      values.collocations = JSON.stringify(entry.collocations);
    }
    if (entry.synonyms.length) {
      assignments.push('synonyms = @synonyms');
      values.synonyms = JSON.stringify(entry.synonyms);
    }
    if (entry.sentence_pattern.length) {
      assignments.push('sentence_pattern = @sentence_pattern');
      values.sentence_pattern = JSON.stringify(entry.sentence_pattern);
    }
    if (entry.learning_action) {
      assignments.push('learning_action = @learning_action');
      values.learning_action = entry.learning_action;
    }
    if (entry.notes) {
      assignments.push('notes = @notes');
      values.notes = entry.notes;
    }
  }
  database.prepare(`UPDATE words SET ${assignments.join(', ')} WHERE id = @id`).run(values);
}

function applyVocabularyImportToOpenDatabase(database, workbookArtifact, retentionArtifact) {
  const existingRows = database.prepare('SELECT COUNT(*) AS count FROM words').get().count;
  let insertedRows = 0;
  let updatedRows = 0;
  ensureImporterSchema(database);
  const plan = buildReconciliationPlan(database, workbookArtifact, retentionArtifact);
  const insert = database.prepare(`
    INSERT INTO words (
      word, pos, hint, def, ex, tags, part_of_speech, ielts_usage, register,
      chinese_meaning, english_definition, example_sentence, collocations,
      synonyms, notes, source, pronunciation_id, level, topic,
      sentence_pattern, learning_action, source_key
    ) VALUES (
      @word, @pos, @hint, @def, @ex, @tags, @part_of_speech, @ielts_usage, @register,
      @chinese_meaning, @english_definition, @example_sentence, @collocations,
      @synonyms, @notes, @source, @pronunciation_id, @level, @topic,
      @sentence_pattern, @learning_action, @source_key
    )
  `);
  for (const target of plan.updates) {
    updateMatchedEntry(database, target);
    updatedRows += 1;
  }
  for (const target of plan.inserts) {
    const { entry, retention } = target;
    const insertedEntry = target.specialStrike && !retention
      ? { ...entry, ...PRIMARY_STRIKE_FINGERPRINT_FIELDS }
      : entry;
    insertEntry(insert, insertedEntry, retention || target.specialStrike);
    insertedRows += 1;
  }

  const finalRows = database.prepare('SELECT COUNT(*) AS count FROM words').get().count;
  const levels = { A: 0, B: 0, C: 0 };
  for (const row of database.prepare(
    "SELECT level, COUNT(*) AS count FROM words WHERE level IN ('A', 'B', 'C') GROUP BY level",
  ).all()) {
    levels[row.level] = row.count;
  }
  const keyedRows = database.prepare(
    'SELECT COUNT(*) AS count FROM words WHERE source_key IS NOT NULL',
  ).get().count;
  if (
    finalRows !== 3856
    || keyedRows !== 3856
    || levels.A !== 623
    || levels.B !== 626
    || levels.C !== 2607
  ) {
    throw new Error('post-import corpus counts do not match the approved 3,856-card snapshot');
  }
  return {
    existing_rows: existingRows,
    inserted_rows: insertedRows,
    updated_rows: updatedRows,
    final_rows: finalRows,
    levels,
    ambiguous: [],
  };
}

function applyVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }) {
  validateArtifacts(workbookArtifact, retentionArtifact);
  const database = new Database(databasePath, { fileMustExist: true });
  try {
    return database.transaction(
      () => applyVocabularyImportToOpenDatabase(database, workbookArtifact, retentionArtifact),
    ).immediate();
  } finally {
    database.close();
  }
}

function representativeCounts(database) {
  return {
    words: database.prepare('SELECT COUNT(*) AS count FROM words').get().count,
    schema_objects: database.prepare(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'",
    ).get().count,
  };
}

function verifyWalCheckpoint(database) {
  const checkpointRows = database.pragma('wal_checkpoint(FULL)');
  if (
    !Array.isArray(checkpointRows)
    || checkpointRows.length !== 1
    || !Number.isInteger(checkpointRows[0].busy)
    || !Number.isInteger(checkpointRows[0].log)
    || !Number.isInteger(checkpointRows[0].checkpointed)
  ) {
    throw new Error('WAL checkpoint returned an invalid result');
  }
  if (checkpointRows[0].busy !== 0) {
    throw new Error('WAL checkpoint is busy');
  }
  const { log, checkpointed } = checkpointRows[0];
  if (
    (log === -1 || checkpointed === -1)
      ? log !== checkpointed
      : checkpointed !== log
  ) {
    throw new Error('WAL checkpoint is incomplete');
  }
  return checkpointRows[0];
}

async function createVerifiedBackup(database, sourcePath, backupPath, options = {}) {
  if (!options.checkpointVerified) verifyWalCheckpoint(database);
  const sourceCounts = representativeCounts(database);
  await database.backup(backupPath);

  const restorePath = `${backupPath}.restore-smoke.db`;
  let backup;
  try {
    backup = new Database(backupPath, { readonly: true, fileMustExist: true });
    const backupIntegrity = backup.pragma('integrity_check', { simple: true });
    if (backupIntegrity !== 'ok') throw new Error('Backup integrity check failed');
    if (JSON.stringify(representativeCounts(backup)) !== JSON.stringify(sourceCounts)) {
      throw new Error('Backup representative counts do not match source database');
    }
    await backup.backup(restorePath);
  } finally {
    backup?.close();
  }

  let restored;
  try {
    restored = new Database(restorePath, { readonly: true, fileMustExist: true });
    const integrity = restored.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error('Restored backup integrity check failed');
    const restoredCounts = representativeCounts(restored);
    if (JSON.stringify(restoredCounts) !== JSON.stringify(sourceCounts)) {
      throw new Error('Restored backup representative counts do not match source database');
    }
    return {
      sourcePath,
      backupPath,
      restorePath,
      integrity_check: integrity,
      representative_counts: restoredCounts,
    };
  } finally {
    restored?.close();
  }
}

function canonicalPotentialPath(filePath) {
  const resolved = path.resolve(filePath);
  return path.join(fs.realpathSync(path.dirname(resolved)), path.basename(resolved));
}

function timestampedBackupPath(
  databasePath,
  backupDirectory,
  reservedPaths = [],
  now = new Date(),
) {
  const timestamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+/, '');
  const basename = path.basename(databasePath);
  const directory = backupDirectory || path.dirname(databasePath);
  const reserved = new Set(reservedPaths.map(canonicalPotentialPath));
  let suffix = 0;
  let candidate;
  do {
    const disambiguator = suffix === 0 ? '' : `-${suffix}`;
    candidate = path.join(directory, `${basename}.${timestamp}${disambiguator}.backup.db`);
    suffix += 1;
  } while (
    fs.existsSync(candidate)
    || fs.existsSync(`${candidate}.restore-smoke.db`)
    || reserved.has(canonicalPotentialPath(candidate))
    || reserved.has(canonicalPotentialPath(`${candidate}.restore-smoke.db`))
  );
  return candidate;
}

function reportFromPlan(plan, workbookArtifact, retentionArtifact) {
  const levels = { A: 0, B: 0, C: 0 };
  for (const entry of [...workbookArtifact.entries, ...retentionArtifact.entries]) {
    levels[entry.level] += 1;
  }
  for (const row of plan.unmatchedRows) {
    if (Object.hasOwn(levels, row.level)) levels[row.level] += 1;
  }
  return {
    existing_rows: plan.existingRows,
    inserted_rows: plan.inserts.length,
    updated_rows: plan.updates.length,
    final_rows: plan.existingRows + plan.inserts.length,
    levels,
    ambiguous: plan.ambiguous,
  };
}

function planVocabularyImport({ databasePath, workbookArtifact, retentionArtifact }) {
  validateArtifacts(workbookArtifact, retentionArtifact);
  const database = new Database(databasePath, {
    readonly: true,
    fileMustExist: true,
  });
  try {
    return reportFromPlan(
      buildReconciliationPlan(database, workbookArtifact, retentionArtifact),
      workbookArtifact,
      retentionArtifact,
    );
  } finally {
    database.close();
  }
}

async function importVocabularyDatabase({
  databasePath,
  workbookArtifact,
  retentionArtifact,
  backupDirectory,
  beforeMutation,
  reservedOutputPaths = [],
}) {
  validateArtifacts(workbookArtifact, retentionArtifact);
  let database;
  let backupSource;
  let backup;
  let report;
  let transactionOpen = false;
  try {
    database = new Database(databasePath, { fileMustExist: true });
    buildReconciliationPlan(database, workbookArtifact, retentionArtifact);
    verifyWalCheckpoint(database);
    database.exec('BEGIN IMMEDIATE');
    transactionOpen = true;
    buildReconciliationPlan(database, workbookArtifact, retentionArtifact);
    const backupPath = timestampedBackupPath(
      databasePath,
      backupDirectory,
      reservedOutputPaths,
    );
    backupSource = new Database(databasePath, {
      readonly: true,
      fileMustExist: true,
    });
    backup = await createVerifiedBackup(
      backupSource,
      databasePath,
      backupPath,
      { checkpointVerified: true },
    );
    backupSource.close();
    backupSource = null;
    if (beforeMutation) await beforeMutation();
    report = applyVocabularyImportToOpenDatabase(database, workbookArtifact, retentionArtifact);
    database.exec('COMMIT');
    transactionOpen = false;
  } catch (error) {
    if (transactionOpen) {
      try {
        database.exec('ROLLBACK');
      } catch {
        // Preserve the original backup/import failure.
      }
    }
    throw error;
  } finally {
    backupSource?.close();
    database?.close();
  }
  return {
    ...report,
    backup_path: backup.backupPath,
    restore_smoke_path: backup.restorePath,
  };
}

function parseCliArguments(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith('--')) throw new Error(`unexpected argument: ${argument}`);
    const key = argument.slice(2);
    if (!CLI_VALUE_ARGUMENTS.has(key) && !CLI_BOOLEAN_ARGUMENTS.has(key)) {
      throw new Error(`unknown argument: --${key}`);
    }
    if (Object.hasOwn(args, key)) throw new Error(`duplicate argument: --${key}`);
    if (CLI_BOOLEAN_ARGUMENTS.has(key)) {
      args[key] = true;
      continue;
    }
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    args[key] = value;
    index += 1;
  }
  if (!args.db) throw new Error('--db is required');
  return args;
}

function assertFile(filePath, label) {
  let status;
  try {
    status = fs.statSync(filePath);
  } catch {
    throw new Error(`${label} path is missing or not a file: ${filePath}`);
  }
  if (!status.isFile()) throw new Error(`${label} path is missing or not a file: ${filePath}`);
}

function assertDirectory(directoryPath, label) {
  let status;
  try {
    status = fs.statSync(directoryPath);
  } catch {
    throw new Error(`${label} is missing or not a directory: ${directoryPath}`);
  }
  if (!status.isDirectory()) throw new Error(`${label} is missing or not a directory: ${directoryPath}`);
}

function readJsonArtifact(filePath, label) {
  assertFile(filePath, label);
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (error) {
    throw new Error(`${label} is not valid JSON: ${error.message}`);
  }
}

function assertDistinctReportPath(reportPath, inputs) {
  if (!reportPath) return;
  const resolvedReport = path.resolve(reportPath);
  const reportParent = fs.realpathSync(path.dirname(resolvedReport));
  const canonicalReport = path.join(reportParent, path.basename(resolvedReport));
  let reportStatus = null;
  try {
    reportStatus = fs.statSync(resolvedReport);
  } catch {
    try {
      if (fs.lstatSync(resolvedReport).isSymbolicLink()) {
        throw new Error('report path must not be a dangling symbolic link');
      }
    } catch (error) {
      if (error.message === 'report path must not be a dangling symbolic link') throw error;
    }
  }

  for (const { filePath, label } of inputs) {
    const canonicalInput = fs.realpathSync(filePath);
    const inputStatus = fs.statSync(filePath);
    if (
      canonicalReport === canonicalInput
      || (
        reportStatus
        && reportStatus.dev === inputStatus.dev
        && reportStatus.ino === inputStatus.ino
      )
    ) {
      throw new Error(`report path resolves to the same file as ${label}`);
    }
  }
}

function validateCliPaths(args) {
  assertFile(args.db, 'database');
  const workbookPath = args.workbook || DEFAULT_WORKBOOK_PATH;
  const retentionPath = args.retention || DEFAULT_RETENTION_PATH;
  assertFile(workbookPath, 'workbook artifact');
  assertFile(retentionPath, 'retention artifact');
  if (args['backup-dir']) assertDirectory(args['backup-dir'], 'backup directory');
  if (args.report) {
    assertDirectory(path.dirname(path.resolve(args.report)), 'report directory');
    assertDistinctReportPath(args.report, [
      { filePath: args.db, label: 'database' },
      { filePath: workbookPath, label: 'workbook artifact' },
      { filePath: retentionPath, label: 'retention artifact' },
    ]);
  }
  const workbookArtifact = readJsonArtifact(workbookPath, 'workbook artifact');
  const retentionArtifact = readJsonArtifact(retentionPath, 'retention artifact');
  return { workbookArtifact, retentionArtifact };
}

function writeJsonReport(reportPath, report) {
  if (reportPath) fs.writeFileSync(reportPath, stableStringifyArtifact(report), 'utf8');
  process.stdout.write(stableStringifyArtifact(report));
}

async function main(argv = process.argv.slice(2)) {
  const args = parseCliArguments(argv);
  const { workbookArtifact, retentionArtifact } = validateCliPaths(args);
  const options = {
    databasePath: args.db,
    workbookArtifact,
    retentionArtifact,
  };
  const report = args['dry-run']
    ? planVocabularyImport(options)
    : await importVocabularyDatabase({
      ...options,
      backupDirectory: args['backup-dir'],
      reservedOutputPaths: args.report ? [args.report] : [],
    });
  writeJsonReport(args.report, report);
  return report;
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  applyVocabularyImport,
  applyVocabularyImportToOpenDatabase,
  buildReconciliationPlan,
  contentFingerprint,
  createVerifiedBackup,
  ensureImporterSchema,
  importVocabularyDatabase,
  main,
  normalizedMatchWord,
  parseCliArguments,
  planVocabularyImport,
  reportFromPlan,
  assertDistinctReportPath,
  timestampedBackupPath,
  validateArtifacts,
  validateRetentionArtifact,
  verifyWalCheckpoint,
};
