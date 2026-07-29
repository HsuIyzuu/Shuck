const LEVELS = new Set(['A', 'B', 'C']);
const SCHEMA_VERSION = 1;
const NORMALIZED_KEY_ALGORITHM_VERSION = 1;
const SOURCE = 'ielts-active-vocabulary-database';
const ENTRY_STRING_FIELDS = [
  'source_key',
  'word',
  'level',
  'topic',
  'chinese_meaning',
  'example_sentence',
  'learning_action',
  'notes',
  'source',
];
const ENTRY_LIST_FIELDS = ['collocations', 'sentence_pattern', 'synonyms'];
const ENTRY_FIELDS = new Set([...ENTRY_STRING_FIELDS, ...ENTRY_LIST_FIELDS]);
const NORMALIZED_TEXT_FIELDS = ['topic', 'chinese_meaning', 'example_sentence', 'learning_action', 'notes'];
const LEVEL_COUNT_KEYS = ['A', 'B', 'C'];
const FORBIDDEN_TIME_METADATA_KEYS = new Set(['generation_timestamp', 'generated_at']);
const ARTIFACT_FIELDS = new Set([
  'schema_version',
  'normalized_key_algorithm_version',
  'workbook_sha256',
  'worksheet_name',
  'row_count',
  'level_counts',
  'entries',
]);

function normalizeWord(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function normalizeText(value) {
  return String(value ?? '').trim();
}

function splitSemicolonList(value) {
  return String(value ?? '')
    .split(';')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeWorkbookRows(rows, metadata) {
  if (!Array.isArray(rows)) {
    throw new TypeError('rows must be an array');
  }

  const entries = rows.map((row, index) => normalizeRow(row, index));
  const artifact = {
    schema_version: SCHEMA_VERSION,
    normalized_key_algorithm_version: NORMALIZED_KEY_ALGORITHM_VERSION,
    workbook_sha256: metadata?.workbook_sha256,
    worksheet_name: metadata?.worksheet_name,
    row_count: entries.length,
    level_counts: countLevels(entries),
    entries,
  };

  validateArtifact(artifact);
  return artifact;
}

function normalizeRow(row, index) {
  const word = normalizeWord(row?.Word);
  if (!word) {
    throw new Error(`Word is required at row ${index + 1}`);
  }

  const level = normalizeText(row?.Level).toUpperCase();
  if (!LEVELS.has(level)) {
    throw new Error(`Level must be A, B, or C at row ${index + 1}`);
  }

  return {
    source_key: `ielts-active:${word.toLowerCase()}`,
    word,
    level,
    topic: normalizeText(row?.Topic),
    chinese_meaning: normalizeText(row?.['Core Meaning']),
    collocations: splitSemicolonList(row?.Collocations),
    sentence_pattern: splitSemicolonList(row?.['Sentence Pattern']),
    example_sentence: normalizeText(row?.['IELTS Example']),
    synonyms: splitSemicolonList(row?.['Synonyms / Related Words']),
    learning_action: normalizeText(row?.['Learning Action']),
    notes: normalizeText(row?.Notes),
    source: SOURCE,
  };
}

function countLevels(entries) {
  return entries.reduce((counts, entry) => {
    counts[entry.level] += 1;
    return counts;
  }, { A: 0, B: 0, C: 0 });
}

function validateArtifact(artifact) {
  if (!artifact || typeof artifact !== 'object' || Array.isArray(artifact)) {
    throw new TypeError('artifact must be an object');
  }
  for (const key of Object.keys(artifact)) {
    if (!ARTIFACT_FIELDS.has(key)) {
      throw new Error(`unexpected top-level artifact key: ${key}`);
    }
  }
  const forbiddenTimeMetadataKey = findForbiddenTimeMetadataKey(artifact);
  if (forbiddenTimeMetadataKey) {
    throw new Error(`${forbiddenTimeMetadataKey} is forbidden in deterministic artifacts`);
  }
  if (artifact.schema_version !== SCHEMA_VERSION) {
    throw new Error(`schema_version must be ${SCHEMA_VERSION}`);
  }
  if (artifact.normalized_key_algorithm_version !== NORMALIZED_KEY_ALGORITHM_VERSION) {
    throw new Error(`normalized_key_algorithm_version must be ${NORMALIZED_KEY_ALGORITHM_VERSION}`);
  }
  if (typeof artifact.workbook_sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(artifact.workbook_sha256)) {
    throw new Error('workbook_sha256 must be a SHA-256 hex digest');
  }
  if (typeof artifact.worksheet_name !== 'string' || !artifact.worksheet_name.trim()) {
    throw new Error('worksheet_name is required');
  }
  if (!Array.isArray(artifact.entries)) {
    throw new Error('entries must be an array');
  }
  if (!Number.isInteger(artifact.row_count) || artifact.row_count !== artifact.entries.length) {
    throw new Error('row_count must equal entries length');
  }

  const sourceKeys = new Set();
  for (const entry of artifact.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new Error('entries must contain objects');
    }
    for (const key of Object.keys(entry)) {
      if (!ENTRY_FIELDS.has(key)) {
        throw new Error(`unexpected entry key: ${key}`);
      }
    }
    for (const field of ENTRY_STRING_FIELDS) {
      if (!Object.hasOwn(entry, field) || typeof entry[field] !== 'string') {
        throw new Error(`entry ${field} must be a string`);
      }
    }
    for (const field of ENTRY_LIST_FIELDS) {
      if (!Array.isArray(entry[field])) {
        throw new Error(`entry ${field} must be an array`);
      }
      if (entry[field].some((value) => typeof value !== 'string')) {
        throw new Error(`entry ${field} must contain only strings`);
      }
      if (entry[field].some((value) => !value || value !== value.trim())) {
        throw new Error(`entry ${field} must contain nonempty trimmed strings`);
      }
    }
    for (const field of NORMALIZED_TEXT_FIELDS) {
      if (entry[field] !== entry[field].trim()) {
        throw new Error(`entry ${field} must be a trimmed string`);
      }
    }
    if (!normalizeWord(entry.word)) {
      throw new Error('entry word is required');
    }
    if (entry.word !== normalizeWord(entry.word)) {
      throw new Error('entry word must have normalized whitespace');
    }
    if (!LEVELS.has(entry.level)) {
      throw new Error('entry level must be A, B, or C');
    }
    const expectedSourceKey = `ielts-active:${normalizeWord(entry.word).toLowerCase()}`;
    if (entry.source_key !== expectedSourceKey) {
      throw new Error('entry source_key does not match word');
    }
    if (entry.source !== SOURCE) {
      throw new Error(`entry source must be ${SOURCE}`);
    }
    if (sourceKeys.has(entry.source_key)) {
      throw new Error(`duplicate normalized word: ${entry.word}`);
    }
    sourceKeys.add(entry.source_key);
  }

  if (!artifact.level_counts || typeof artifact.level_counts !== 'object' || Array.isArray(artifact.level_counts)) {
    throw new Error('level_counts must be an object');
  }
  const levelCountKeys = Object.keys(artifact.level_counts);
  if (levelCountKeys.length !== LEVEL_COUNT_KEYS.length || levelCountKeys.some((key) => !LEVEL_COUNT_KEYS.includes(key))) {
    throw new Error('level_counts must contain exactly A, B, and C');
  }
  if (LEVEL_COUNT_KEYS.some((level) => !Number.isInteger(artifact.level_counts[level]) || artifact.level_counts[level] < 0)) {
    throw new Error('level_counts values must be nonnegative integers');
  }

  const expectedLevelCounts = countLevels(artifact.entries);
  if (LEVEL_COUNT_KEYS.some((level) => artifact.level_counts[level] !== expectedLevelCounts[level])) {
    throw new Error('level_counts must match entries');
  }
  return artifact;
}

function findForbiddenTimeMetadataKey(value) {
  if (Array.isArray(value)) {
    for (const item of value) {
      const key = findForbiddenTimeMetadataKey(item);
      if (key) return key;
    }
    return null;
  }
  if (!value || typeof value !== 'object') return null;

  for (const [key, nestedValue] of Object.entries(value)) {
    if (FORBIDDEN_TIME_METADATA_KEYS.has(key)) return key;
    const nestedKey = findForbiddenTimeMetadataKey(nestedValue);
    if (nestedKey) return nestedKey;
  }
  return null;
}

function sortRecursively(value) {
  if (Array.isArray(value)) {
    return value.map(sortRecursively);
  }
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((sorted, key) => {
      sorted[key] = sortRecursively(value[key]);
      return sorted;
    }, {});
  }
  return value;
}

function stableStringifyArtifact(artifact) {
  return `${JSON.stringify(sortRecursively(artifact), null, 2)}\n`;
}

module.exports = {
  LEVELS,
  NORMALIZED_KEY_ALGORITHM_VERSION,
  SCHEMA_VERSION,
  normalizeWord,
  splitSemicolonList,
  normalizeWorkbookRows,
  validateArtifact,
  stableStringifyArtifact,
};
