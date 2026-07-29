#!/usr/bin/env node

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  normalizeWorkbookRows,
  stableStringifyArtifact,
} = require('../lib/vocabulary-artifact');

const WORKSHEET_NAME = 'Vocabulary Database';
const EXPECTED_ROW_COUNT = 3849;
const WORKBOOK_HEADERS = [
  'Word',
  'Level',
  'Topic',
  'Core Meaning',
  'Collocations',
  'Sentence Pattern',
  'IELTS Example',
  'Synonyms / Related Words',
  'Learning Action',
  'Notes',
];
const RETENTION_IDS = [1, 3, 18, 19, 20, 21, 22];
const APPROVED_RETENTION_WORDS = new Map([
  [1, 'eloquent'],
  [3, 'pervasive'],
  [18, 'strike'],
  [19, 'strike'],
  [20, 'strike'],
  [21, 'strike'],
  [22, 'strike'],
]);
const RETENTION_SOURCE = 'local-vocabulary-retention';
const EXPECTED_RETENTION_SOURCE_KEYS = new Set([
  'local-vocabulary-retention:0393508eb1799784c7c3837b56b1c6c121a93239e804ef2bd58f48994c9beb6b',
  'local-vocabulary-retention:03d30e134e4d0c1887c07cc125b21c76579022fb7ab4ddcd7b8ca467707bd3c8',
  'local-vocabulary-retention:66cea0367919249af4145533f0cb620c93cd8288884681b3f1d60336a6bcd35f',
  'local-vocabulary-retention:c287e0aa24eadaf6c8a43149be7ea03d78d2e1e38e47b9dc16a4a95c5f7c5bb0',
  'local-vocabulary-retention:6f7213b2cc1f4dbdbc056f8faf83c9e1ef6ed39bf3b349cb19eb1340af6202c0',
  'local-vocabulary-retention:db38ed51e093bc5cda3c3d2c2dcd083ce08821f2aee1cff1f1dcced9453a94f9',
  'local-vocabulary-retention:4fff3bdbf4eae32792fffa26d462a06d36db776693df5a628bc918579b0f910f',
]);
const EXPECTED_RETENTION_CONTENT_SHA256 = '37aedd2865b20e83cc5a29c9bbcdf46f506a85f9e75aa5acf69daaa4082cec28';
const RETENTION_ARTIFACT_FIELDS = new Set(['schema_version', 'entries']);
const RETENTION_ENTRY_FIELDS = new Set([
  'word', 'level', 'topic', 'part_of_speech', 'chinese_meaning',
  'english_definition', 'example_sentence', 'collocations', 'synonyms',
  'sentence_pattern', 'learning_action', 'notes', 'source', 'source_key',
]);
const RETENTION_STRING_FIELDS = [
  'word', 'level', 'topic', 'part_of_speech', 'chinese_meaning',
  'english_definition', 'example_sentence', 'learning_action', 'notes',
  'source', 'source_key',
];
const RETENTION_LIST_FIELDS = ['collocations', 'synonyms', 'sentence_pattern'];
const ALLOWED_ARGUMENTS = new Set(['input', 'output', 'retention-input', 'retention-output']);

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (!argument.startsWith('--')) throw new Error(`unexpected argument: ${argument}`);
    const key = argument.slice(2);
    if (!ALLOWED_ARGUMENTS.has(key)) throw new Error(`unknown argument: --${key}`);
    const value = argv[index + 1];
    if (!value || value.startsWith('--')) throw new Error(`missing value for --${key}`);
    if (Object.hasOwn(args, key)) throw new Error(`duplicate argument: --${key}`);
    args[key] = value;
    index += 1;
  }
  return args;
}

function normalizeText(value) {
  return String(value ?? '').trim();
}

function normalizeWord(value) {
  return normalizeText(value).replace(/\s+/g, ' ');
}

function parseList(value) {
  if (Array.isArray(value)) return value.map(normalizeText).filter(Boolean);
  const text = normalizeText(value);
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map(normalizeText).filter(Boolean);
  } catch {
    // Legacy rows may contain a semicolon-delimited list.
  }
  return text.split(';').map(normalizeText).filter(Boolean);
}

function sha256(value) {
  return createHash('sha256').update(value).digest('hex');
}

function retentionSourceKey(entry) {
  return `${RETENTION_SOURCE}:${sha256([
    normalizeWord(entry.word).toLowerCase(),
    normalizeText(entry.part_of_speech).toLowerCase(),
    normalizeText(entry.chinese_meaning),
    normalizeText(entry.english_definition),
    normalizeText(entry.example_sentence),
  ].join('\u001f'))}`;
}

export async function buildWorkbookArtifact(inputPath) {
  await assertReadableFile(inputPath, '--input');
  const workbookBytes = await fs.readFile(inputPath);
  const { FileBlob, SpreadsheetFile } = await loadArtifactTool();
  const input = await FileBlob.load(inputPath);
  const workbook = await SpreadsheetFile.importXlsx(input);
  const sheet = selectVocabularyWorksheet(workbook);

  const usedRange = sheet.getUsedRange(true);
  const values = usedRange.values;
  const headerRowIndex = values.findIndex((row) => normalizeText(row?.[0]) === 'Word');
  if (headerRowIndex === -1) throw new Error('could not locate header row whose first cell is Word');
  const headerRow = values[headerRowIndex].slice(0, WORKBOOK_HEADERS.length).map(normalizeText);
  if (JSON.stringify(headerRow) !== JSON.stringify(WORKBOOK_HEADERS)) {
    throw new Error(`first ten workbook headers must be exactly: ${WORKBOOK_HEADERS.join(', ')}`);
  }

  const rows = values.slice(headerRowIndex + 1)
    .filter((row) => normalizeText(row?.[0]))
    .map((row) => Object.fromEntries(WORKBOOK_HEADERS.map((header, index) => [header, row[index] ?? ''])));
  if (rows.length !== EXPECTED_ROW_COUNT) {
    throw new Error(`expected ${EXPECTED_ROW_COUNT} populated Word rows, found ${rows.length}`);
  }

  return normalizeWorkbookRows(rows, {
    workbook_sha256: sha256(workbookBytes),
    worksheet_name: WORKSHEET_NAME,
  });
}

async function loadArtifactTool() {
  try {
    return await import('@oai/artifact-tool');
  } catch (error) {
    if (error?.code === 'ERR_MODULE_NOT_FOUND') {
      throw new Error('Workbook generation requires @oai/artifact-tool. Run the staged workspace-dependency workflow with the bundled Node runtime and node_modules symlink.');
    }
    throw error;
  }
}

export function selectVocabularyWorksheet(workbook) {
  try {
    return workbook.worksheets.getItem(WORKSHEET_NAME);
  } catch {
    throw new Error(`required worksheet is missing: ${WORKSHEET_NAME}`);
  }
}

function queryRetentionRows(databasePath) {
  const query = `
    SELECT id, word,
      COALESCE(NULLIF(part_of_speech, ''), pos, '') AS part_of_speech,
      COALESCE(NULLIF(chinese_meaning, ''), hint, '') AS chinese_meaning,
      COALESCE(NULLIF(english_definition, ''), def, '') AS english_definition,
      COALESCE(NULLIF(example_sentence, ''), ex, '') AS example_sentence,
      collocations, synonyms, notes
    FROM words
    WHERE id IN (${RETENTION_IDS.join(', ')})
    ORDER BY CASE id ${RETENTION_IDS.map((id, index) => `WHEN ${id} THEN ${index}`).join(' ')} END
  `;
  if (process.env.VOCAB_RETENTION_NODE) {
    return queryRetentionRowsWithNode(databasePath, query);
  }
  const Database = loadRetentionDatabaseDriver();
  let database;
  try {
    database = new Database(databasePath, { readonly: true, fileMustExist: true });
    return database.prepare(query).all();
  } catch (error) {
    throw new Error(`failed to read retention source database: ${error.message}`);
  } finally {
    database?.close();
  }
}

function queryRetentionRowsWithNode(databasePath, query) {
  const dependencyRoot = process.env.VOCAB_RETENTION_DEPENDENCY_ROOT;
  if (!dependencyRoot) {
    throw new Error('VOCAB_RETENTION_DEPENDENCY_ROOT is required when VOCAB_RETENTION_NODE is set');
  }
  const program = [
    "const { createRequire } = require('node:module');",
    "const path = require('node:path');",
    "const Database = createRequire(path.resolve(process.argv[2], 'package.json'))('better-sqlite3');",
    "const database = new Database(process.argv[1], { readonly: true, fileMustExist: true });",
    "try { process.stdout.write(JSON.stringify(database.prepare(Buffer.from(process.argv[3], 'base64').toString('utf8')).all())); } finally { database.close(); }",
  ].join('');
  try {
    const output = execFileSync(process.env.VOCAB_RETENTION_NODE, [
      '--eval',
      program,
      databasePath,
      dependencyRoot,
      Buffer.from(query).toString('base64'),
    ], { encoding: 'utf8' });
    return JSON.parse(output);
  } catch (error) {
    throw new Error(`failed to read retention source database: ${error.message}`);
  }
}

function loadRetentionDatabaseDriver() {
  try {
    return require('better-sqlite3');
  } catch (error) {
    const dependencyRoot = process.env.VOCAB_RETENTION_DEPENDENCY_ROOT;
    if (dependencyRoot) {
      return createRequire(path.resolve(dependencyRoot, 'package.json'))('better-sqlite3');
    }
    throw new Error(`retention generation requires the existing better-sqlite3 dependency: ${error.message}`);
  }
}

export async function buildRetentionArtifact(databasePath) {
  await assertReadableFile(databasePath, '--retention-input');
  const rows = queryRetentionRows(databasePath);
  if (rows.length !== RETENTION_IDS.length || rows.some((row, index) => row.id !== RETENTION_IDS[index])) {
    throw new Error('retention database does not contain exactly the approved local rows');
  }
  for (const row of rows) {
    if (normalizeWord(row.word) !== APPROVED_RETENTION_WORDS.get(row.id)) {
      throw new Error(`approved retention snapshot mismatch for id ${row.id}`);
    }
  }

  const entries = rows.map((row) => {
    const entry = {
      word: normalizeWord(row.word),
      level: 'C',
      topic: '',
      part_of_speech: normalizeText(row.part_of_speech),
      chinese_meaning: normalizeText(row.chinese_meaning),
      english_definition: normalizeText(row.english_definition),
      example_sentence: normalizeText(row.example_sentence),
      collocations: parseList(row.collocations),
      synonyms: parseList(row.synonyms),
      sentence_pattern: [],
      learning_action: '',
      notes: normalizeText(row.notes),
      source: RETENTION_SOURCE,
    };
    return { ...entry, source_key: retentionSourceKey(entry) };
  });
  return validateRetentionArtifact({ schema_version: 1, entries });
}

export function validateRetentionArtifact(artifact) {
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new TypeError('retention artifact must be an object');
  }
  const artifactKeys = Object.keys(artifact);
  if (artifactKeys.length !== RETENTION_ARTIFACT_FIELDS.size || artifactKeys.some((key) => !RETENTION_ARTIFACT_FIELDS.has(key))) {
    throw new Error('retention artifact has unexpected top-level keys');
  }
  if (artifact.schema_version !== 1) throw new Error('retention schema_version must be 1');
  if (!Array.isArray(artifact.entries) || artifact.entries.length !== RETENTION_IDS.length) {
    throw new Error(`retention artifact must contain exactly ${RETENTION_IDS.length} entries`);
  }

  const sourceKeys = new Set();
  for (const entry of artifact.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('retention entries must be objects');
    const entryKeys = Object.keys(entry);
    if (entryKeys.length !== RETENTION_ENTRY_FIELDS.size || entryKeys.some((key) => !RETENTION_ENTRY_FIELDS.has(key))) {
      throw new Error('retention entry has unexpected fields');
    }
    for (const field of RETENTION_STRING_FIELDS) {
      if (typeof entry[field] !== 'string' || entry[field] !== entry[field].trim()) {
        throw new Error(`retention entry ${field} must be a trimmed string`);
      }
    }
    for (const field of RETENTION_LIST_FIELDS) {
      if (!Array.isArray(entry[field]) || entry[field].some((value) => typeof value !== 'string' || !value || value !== value.trim())) {
        throw new Error(`retention entry ${field} must be a list of nonempty trimmed strings`);
      }
    }
    if (!normalizeWord(entry.word) || entry.word !== normalizeWord(entry.word)) throw new Error('retention entry word must be normalized');
    if (entry.level !== 'C') throw new Error('retention entry level must be C');
    if (entry.source !== RETENTION_SOURCE) throw new Error(`retention entry source must be ${RETENTION_SOURCE}`);
    if (entry.source_key !== retentionSourceKey(entry)) throw new Error('retention source_key does not match card content');
    if (sourceKeys.has(entry.source_key)) throw new Error('retention entries have duplicate deterministic source keys');
    sourceKeys.add(entry.source_key);
  }
  if (artifact.entries.some((entry) => entry.word === 'strike' && entry.chinese_meaning === '打；击；撞')) {
    throw new Error('primary strike sense must not be retained');
  }
  const expectedWords = [...APPROVED_RETENTION_WORDS.values()].sort();
  const actualWords = artifact.entries.map((entry) => entry.word).sort();
  if (JSON.stringify(actualWords) !== JSON.stringify(expectedWords)) {
    throw new Error('approved retention snapshot word multiset does not match');
  }
  if (sourceKeys.size !== EXPECTED_RETENTION_SOURCE_KEYS.size || [...sourceKeys].some((key) => !EXPECTED_RETENTION_SOURCE_KEYS.has(key))) {
    throw new Error('approved retention snapshot source keys do not match');
  }
  if (sha256(stableStringifyArtifact(artifact)) !== EXPECTED_RETENTION_CONTENT_SHA256) {
    throw new Error('approved retention snapshot content digest does not match');
  }
  return artifact;
}

async function assertReadableFile(filePath, argumentName) {
  if (!filePath) throw new Error(`${argumentName} is required`);
  try {
    const status = await fs.stat(filePath);
    if (!status.isFile()) throw new Error('not a file');
  } catch {
    throw new Error(`${argumentName} path is missing or not a file: ${filePath}`);
  }
}

async function writeArtifact(outputPath, artifact) {
  if (!outputPath) return;
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(outputPath, stableStringifyArtifact(artifact), 'utf8');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const hasWorkbookInput = Object.hasOwn(args, 'input');
  const hasWorkbookOutput = Object.hasOwn(args, 'output');
  const hasRetentionInput = Object.hasOwn(args, 'retention-input');
  const hasRetentionOutput = Object.hasOwn(args, 'retention-output');
  if (hasWorkbookOutput && !hasWorkbookInput) throw new Error('--output requires --input');
  if (hasRetentionOutput && !hasRetentionInput) throw new Error('--retention-output requires --retention-input');
  if (!hasWorkbookInput && !hasRetentionInput) {
    throw new Error('provide --input [--output] and/or --retention-input [--retention-output]');
  }
  if (hasWorkbookInput && hasRetentionInput && (!hasWorkbookOutput || !hasRetentionOutput)) {
    throw new Error('both artifacts require explicit output paths to avoid ambiguous stdout');
  }
  if (hasWorkbookInput) {
    const artifact = await buildWorkbookArtifact(args.input);
    await writeArtifact(args.output, artifact);
    if (!args.output) process.stdout.write(stableStringifyArtifact(artifact));
  }
  if (hasRetentionInput) {
    const artifact = await buildRetentionArtifact(args['retention-input']);
    await writeArtifact(args['retention-output'], artifact);
    if (!args['retention-output']) process.stdout.write(stableStringifyArtifact(artifact));
  }
}

function isDirectEntrypoint(argvPath) {
  if (!argvPath) return false;
  try {
    return realpathSync(argvPath) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isDirectEntrypoint(process.argv[1])) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}
