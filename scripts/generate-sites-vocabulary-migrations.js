#!/usr/bin/env node

const { createHash } = require("node:crypto");
const { readFile, readdir, mkdir, unlink, writeFile } = require("node:fs/promises");
const path = require("node:path");
const {
  stableStringifyArtifact,
  validateArtifact,
} = require("../lib/vocabulary-artifact");

const APPROVED_WORKBOOK_SHA256 =
  "4275413efcfb460a655c27ac88196268c307cea4843af571fcd561b23e91ba38";
const APPROVED_RETENTION_SHA256 =
  "37aedd2865b20e83cc5a29c9bbcdf46f506a85f9e75aa5acf69daaa4082cec28";
const RETENTION_FIELDS = new Set([
  "word",
  "level",
  "topic",
  "part_of_speech",
  "chinese_meaning",
  "english_definition",
  "example_sentence",
  "collocations",
  "synonyms",
  "sentence_pattern",
  "learning_action",
  "notes",
  "source",
  "source_key",
]);
const STAGING_COLUMNS = [
  "source_key",
  "word",
  "level",
  "topic",
  "part_of_speech",
  "chinese_meaning",
  "english_definition",
  "example_sentence",
  "collocations",
  "synonyms",
  "sentence_pattern",
  "learning_action",
  "notes",
  "source",
  "import_kind",
  "special_strike",
];

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function inventoryDigest(rows) {
  return sha256(JSON.stringify([...rows].sort((left, right) => left.id - right.id)));
}

function normalizeWord(value) {
  return String(value ?? "").trim().toLowerCase();
}

function validateRetentionArtifact(artifact) {
  if (
    !artifact
    || typeof artifact !== "object"
    || Array.isArray(artifact)
    || artifact.schema_version !== 1
    || !Array.isArray(artifact.entries)
  ) {
    throw new Error("retention artifact must use schema version 1 and contain entries");
  }
  if (Object.keys(artifact).some((key) => !["schema_version", "entries"].includes(key))) {
    throw new Error("retention artifact has unexpected top-level fields");
  }
  const keys = new Set();
  for (const entry of artifact.entries) {
    if (
      !entry
      || typeof entry !== "object"
      || Array.isArray(entry)
      || Object.keys(entry).length !== RETENTION_FIELDS.size
      || Object.keys(entry).some((key) => !RETENTION_FIELDS.has(key))
    ) {
      throw new Error("retention entry has unexpected fields");
    }
    for (const field of ["collocations", "synonyms", "sentence_pattern"]) {
      if (!Array.isArray(entry[field]) || entry[field].some((item) => typeof item !== "string")) {
        throw new Error(`retention entry ${field} must be an array of strings`);
      }
    }
    for (const field of [...RETENTION_FIELDS].filter(
      (name) => !["collocations", "synonyms", "sentence_pattern"].includes(name),
    )) {
      if (typeof entry[field] !== "string") {
        throw new Error(`retention entry ${field} must be a string`);
      }
    }
    if (entry.level !== "C" || !entry.word.trim() || !entry.source_key || keys.has(entry.source_key)) {
      throw new Error("retention entry identity or level is invalid");
    }
    keys.add(entry.source_key);
  }
  if (sha256(stableStringifyArtifact(artifact)) !== APPROVED_RETENTION_SHA256) {
    throw new Error("retention snapshot content digest does not match the approved artifact");
  }
}

function validateCorpus(workbook, retention) {
  validateArtifact(workbook);
  if (sha256(stableStringifyArtifact(workbook)) !== APPROVED_WORKBOOK_SHA256) {
    throw new Error("workbook approved snapshot content digest does not match");
  }
  validateRetentionArtifact(retention);
  const entries = [...workbook.entries, ...retention.entries];
  if (workbook.entries.length !== 3849 || retention.entries.length !== 7 || entries.length !== 3856) {
    throw new Error("approved corpus row count mismatch");
  }
  const keys = new Set();
  const levels = { A: 0, B: 0, C: 0 };
  for (const entry of entries) {
    if (keys.has(entry.source_key)) throw new Error(`duplicate source key: ${entry.source_key}`);
    keys.add(entry.source_key);
    levels[entry.level] += 1;
  }
  if (levels.A !== 623 || levels.B !== 626 || levels.C !== 2607) {
    throw new Error("approved corpus level counts mismatch");
  }
}

function validateReconciliationManifest(manifest, targetEntries) {
  if (!manifest) throw new Error("reconciliation manifest is required");
  if (
    typeof manifest !== "object"
    || Array.isArray(manifest)
    || Object.keys(manifest).sort().join(",")
      !== "inventory_count,inventory_sha256,rows,schema_version"
  ) {
    throw new Error("reconciliation manifest has malformed top-level fields");
  }
  if (manifest.schema_version !== 1) {
    throw new Error("reconciliation manifest schema version must be 1");
  }
  if (!Number.isSafeInteger(manifest.inventory_count) || manifest.inventory_count < 0) {
    throw new Error("reconciliation inventory count must be a non-negative integer");
  }
  if (!Array.isArray(manifest.rows) || manifest.inventory_count !== manifest.rows.length) {
    throw new Error("reconciliation inventory count does not match rows");
  }
  const targetByKey = new Map(targetEntries.map((entry) => [entry.source_key, entry]));
  const ids = new Set();
  const keys = new Set();
  for (const row of manifest.rows) {
    if (
      !row
      || typeof row !== "object"
      || Array.isArray(row)
      || Object.keys(row).sort().join(",") !== "id,normalized_word,source_key"
    ) {
      throw new Error("reconciliation rows must contain exactly id, normalized_word, and source_key");
    }
    if (
      !Number.isSafeInteger(row.id)
      || row.id <= 0
      || typeof row.normalized_word !== "string"
      || row.normalized_word !== normalizeWord(row.normalized_word)
      || !row.normalized_word
      || typeof row.source_key !== "string"
      || !row.source_key
    ) {
      throw new Error("reconciliation row shape is invalid");
    }
    const target = targetByKey.get(row.source_key);
    if (!target || normalizeWord(target.word) !== row.normalized_word) {
      throw new Error("reconciliation row does not match the target corpus");
    }
    if (ids.has(row.id) || keys.has(row.source_key)) {
      throw new Error("reconciliation rows must have unique ids and source keys");
    }
    ids.add(row.id);
    keys.add(row.source_key);
  }
  if (
    typeof manifest.inventory_sha256 !== "string"
    || !/^[0-9a-f]{64}$/.test(manifest.inventory_sha256)
    || manifest.inventory_sha256 !== inventoryDigest(manifest.rows)
  ) {
    throw new Error("reconciliation inventory SHA-256 does not match rows");
  }
}

function sqlString(value) {
  return `'${String(value ?? "").replaceAll("'", "''")}'`;
}

function stagingRow(entry, importKind, specialStrike) {
  return {
    source_key: entry.source_key,
    word: entry.word,
    level: entry.level,
    topic: entry.topic,
    part_of_speech: entry.part_of_speech || "",
    chinese_meaning: entry.chinese_meaning,
    english_definition: entry.english_definition || "",
    example_sentence: entry.example_sentence,
    collocations: JSON.stringify(entry.collocations),
    synonyms: JSON.stringify(entry.synonyms),
    sentence_pattern: JSON.stringify(entry.sentence_pattern),
    learning_action: entry.learning_action,
    notes: entry.notes,
    source: entry.source,
    import_kind: importKind,
    special_strike: specialStrike ? 1 : 0,
  };
}

function stagingTableSql() {
  return `CREATE TABLE IF NOT EXISTS vocabulary_import_staging (
  source_key TEXT PRIMARY KEY,
  word TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('A', 'B', 'C')),
  topic TEXT NOT NULL,
  part_of_speech TEXT NOT NULL,
  chinese_meaning TEXT NOT NULL,
  english_definition TEXT NOT NULL,
  example_sentence TEXT NOT NULL,
  collocations TEXT NOT NULL,
  synonyms TEXT NOT NULL,
  sentence_pattern TEXT NOT NULL,
  learning_action TEXT NOT NULL,
  notes TEXT NOT NULL,
  source TEXT NOT NULL,
  import_kind TEXT NOT NULL CHECK (import_kind IN ('workbook', 'retention')),
  special_strike INTEGER NOT NULL CHECK (special_strike IN (0, 1))
);
`;
}

function schemaSql() {
  return `ALTER TABLE words ADD COLUMN level TEXT;
ALTER TABLE words ADD COLUMN topic TEXT;
ALTER TABLE words ADD COLUMN sentence_pattern TEXT;
ALTER TABLE words ADD COLUMN learning_action TEXT;
ALTER TABLE words ADD COLUMN source_key TEXT;
CREATE UNIQUE INDEX words_source_key_unique ON words(source_key) WHERE source_key IS NOT NULL;

${stagingTableSql()}`;
}

function stagingSql(rows, firstBatch) {
  const tuples = rows.map((row) => (
    `(${STAGING_COLUMNS.map((column) => (
      column === "special_strike" ? row[column] : sqlString(row[column])
    )).join(", ")})`
  ));
  const updates = STAGING_COLUMNS
    .filter((column) => column !== "source_key")
    .map((column) => `${column} = excluded.${column}`)
    .join(",\n  ");
  return `${firstBatch ? `${stagingTableSql()}DELETE FROM vocabulary_import_staging;\n` : ""}INSERT INTO vocabulary_import_staging (${STAGING_COLUMNS.join(", ")})
VALUES
${tuples.join(",\n")}
ON CONFLICT(source_key) DO UPDATE SET
  ${updates};
`;
}

function manifestValues(rows) {
  if (rows.length === 0) return "";
  return `INSERT INTO vocabulary_apply_0018_reconciliation_manifest (id, normalized_word, source_key)
VALUES
${rows.map((row) => (
    `(${row.id}, ${sqlString(row.normalized_word)}, ${sqlString(row.source_key)})`
  )).join(",\n")};
`;
}

function strikeFingerprintGuardSql(strikeTargets) {
  return strikeTargets.map((target) => `NOT EXISTS (
    SELECT 1
    FROM vocabulary_apply_0018_reconciliation_manifest AS strike_manifest
    JOIN words AS strike_live ON strike_live.id = strike_manifest.id
    WHERE strike_manifest.source_key = ${sqlString(target.source_key)}
      AND NOT (
        lower(trim(COALESCE(
          NULLIF(trim(strike_live.part_of_speech), ''),
          NULLIF(trim(strike_live.pos), ''),
          ''
        ))) = ${sqlString(target.part_of_speech.toLowerCase())}
        AND trim(COALESCE(
          NULLIF(trim(strike_live.chinese_meaning), ''),
          NULLIF(trim(strike_live.hint), ''),
          ''
        )) = ${sqlString(target.chinese_meaning)}
        AND trim(COALESCE(
          NULLIF(trim(strike_live.english_definition), ''),
          NULLIF(trim(strike_live.def), ''),
          ''
        )) = ${sqlString(target.english_definition)}
        AND trim(COALESCE(
          NULLIF(trim(strike_live.example_sentence), ''),
          NULLIF(trim(strike_live.ex), ''),
          ''
        )) = ${sqlString(target.example_sentence)}
      )
  )`).join("\n  AND ");
}

function finalApplySql(manifest, strikeTargets) {
  const strikeGuard = strikeFingerprintGuardSql(strikeTargets);
  return `CREATE TABLE vocabulary_apply_0018_reconciliation_manifest (
  id INTEGER PRIMARY KEY,
  normalized_word TEXT NOT NULL,
  source_key TEXT NOT NULL UNIQUE
);
${manifestValues(manifest.rows)}
CREATE TABLE vocabulary_apply_0018_guard (
  ok INTEGER NOT NULL CHECK (ok = 1)
);

INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN (
  (
    (SELECT COUNT(*) FROM words) = ${manifest.inventory_count}
    AND (
      SELECT COUNT(*)
      FROM words AS live
      JOIN vocabulary_apply_0018_reconciliation_manifest AS manifest
        ON manifest.id = live.id
       AND lower(trim(live.word)) = manifest.normalized_word
       AND (live.source_key IS NULL OR live.source_key = manifest.source_key)
    ) = ${manifest.inventory_count}
  )
  OR (
    (SELECT COUNT(*) FROM words) = 3856
    AND (SELECT COUNT(*) FROM words WHERE source_key IS NOT NULL) = 3856
    AND (SELECT COUNT(*) FROM words WHERE level = 'A') = 623
    AND (SELECT COUNT(*) FROM words WHERE level = 'B') = 626
    AND (SELECT COUNT(*) FROM words WHERE level = 'C') = 2607
    AND (
      SELECT COUNT(*)
      FROM vocabulary_import_staging AS staged
      JOIN words AS live
        ON live.source_key = staged.source_key
       AND lower(trim(live.word)) = lower(trim(staged.word))
       AND live.level = staged.level
    ) = 3856
  )
)
  AND ${strikeGuard}
THEN 1 ELSE 0 END;

UPDATE words
SET source_key = (
  SELECT manifest.source_key
  FROM vocabulary_apply_0018_reconciliation_manifest AS manifest
  WHERE manifest.id = words.id
)
WHERE source_key IS NULL
  AND id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest);

DELETE FROM vocabulary_apply_0018_guard;
INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN (
  SELECT COUNT(*)
  FROM words AS live
  JOIN vocabulary_apply_0018_reconciliation_manifest AS manifest
    ON manifest.id = live.id
   AND live.source_key = manifest.source_key
) = ${manifest.inventory_count} THEN 1 ELSE 0 END;

UPDATE words
SET tags = (
  SELECT COALESCE(json_group_array(value), '[]')
  FROM json_each(
    CASE
      WHEN json_valid(words.tags) AND json_type(words.tags) = 'array' THEN words.tags
      ELSE '[]'
    END
  )
  WHERE value NOT IN ('pronunciation', 'meaning', 'memory')
);

INSERT INTO words (
  word, pos, hint, def, ex, tags, part_of_speech, ielts_usage, register,
  chinese_meaning, english_definition, example_sentence, collocations,
  synonyms, notes, source, pronunciation_id, level, topic,
  sentence_pattern, learning_action, source_key
)
SELECT
  staged.word,
  CASE
    WHEN staged.import_kind = 'retention' OR staged.special_strike = 1
      THEN CASE WHEN staged.source_key = 'ielts-active:strike' THEN 'verb' ELSE staged.part_of_speech END
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN '打；击；撞'
    ELSE staged.chinese_meaning
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'to hit or come into contact with something forcefully'
    WHEN staged.import_kind = 'retention' THEN staged.english_definition
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'The ball struck the window and broke it.'
    ELSE staged.example_sentence
  END,
  '[]',
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN 'verb'
    WHEN staged.import_kind = 'retention' THEN staged.part_of_speech
    ELSE ''
  END,
  '',
  '',
  CASE
    WHEN staged.source_key = 'ielts-active:strike' THEN '打；击；撞'
    ELSE staged.chinese_meaning
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'to hit or come into contact with something forcefully'
    WHEN staged.import_kind = 'retention' THEN staged.english_definition
    ELSE ''
  END,
  CASE
    WHEN staged.source_key = 'ielts-active:strike'
      THEN 'The ball struck the window and broke it.'
    ELSE staged.example_sentence
  END,
  staged.collocations,
  staged.synonyms,
  staged.notes,
  staged.source,
  NULL,
  staged.level,
  staged.topic,
  staged.sentence_pattern,
  staged.learning_action,
  staged.source_key
FROM vocabulary_import_staging AS staged
WHERE 1
ON CONFLICT(source_key) WHERE source_key IS NOT NULL DO UPDATE SET
  level = excluded.level,
  source = CASE
    WHEN lower(trim(excluded.word)) = 'strike'
      AND words.id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest)
      THEN 'ielts-active-vocabulary-database'
    WHEN lower(trim(excluded.word)) = 'strike' THEN words.source
    ELSE excluded.source
  END,
  topic = CASE
    WHEN lower(trim(excluded.word)) = 'strike'
      AND words.id IN (SELECT id FROM vocabulary_apply_0018_reconciliation_manifest)
      THEN 'General Recognition'
    WHEN lower(trim(excluded.word)) = 'strike' THEN words.topic
    WHEN excluded.source = 'ielts-active-vocabulary-database' AND excluded.topic <> ''
      THEN excluded.topic
    ELSE words.topic
  END,
  chinese_meaning = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.chinese_meaning <> ''
      THEN excluded.chinese_meaning
    ELSE words.chinese_meaning
  END,
  hint = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.chinese_meaning <> ''
      THEN excluded.chinese_meaning
    ELSE words.hint
  END,
  example_sentence = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.example_sentence <> ''
      THEN excluded.example_sentence
    ELSE words.example_sentence
  END,
  ex = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.example_sentence <> ''
      THEN excluded.example_sentence
    ELSE words.ex
  END,
  collocations = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.collocations <> '[]'
      THEN excluded.collocations
    ELSE words.collocations
  END,
  synonyms = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.synonyms <> '[]'
      THEN excluded.synonyms
    ELSE words.synonyms
  END,
  sentence_pattern = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.sentence_pattern <> '[]'
      THEN excluded.sentence_pattern
    ELSE words.sentence_pattern
  END,
  learning_action = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.learning_action <> ''
      THEN excluded.learning_action
    ELSE words.learning_action
  END,
  notes = CASE
    WHEN lower(trim(excluded.word)) <> 'strike'
      AND excluded.source = 'ielts-active-vocabulary-database'
      AND excluded.notes <> ''
      THEN excluded.notes
    ELSE words.notes
  END;

DELETE FROM vocabulary_apply_0018_guard;
INSERT OR ROLLBACK INTO vocabulary_apply_0018_guard (ok)
SELECT CASE WHEN
  (SELECT COUNT(*) FROM vocabulary_import_staging) = 3856
  AND (SELECT COUNT(*) FROM words) = 3856
  AND (SELECT COUNT(*) FROM words WHERE source_key IS NOT NULL) = 3856
  AND (SELECT COUNT(*) FROM words WHERE level = 'A') = 623
  AND (SELECT COUNT(*) FROM words WHERE level = 'B') = 626
  AND (SELECT COUNT(*) FROM words WHERE level = 'C') = 2607
  AND (
    SELECT COUNT(*)
    FROM vocabulary_import_staging AS staged
    JOIN words AS live
      ON live.source_key = staged.source_key
     AND lower(trim(live.word)) = lower(trim(staged.word))
     AND live.level = staged.level
  ) = 3856
THEN 1 ELSE 0 END;

DROP TABLE vocabulary_apply_0018_guard;
DROP TABLE vocabulary_apply_0018_reconciliation_manifest;
DROP TABLE IF EXISTS vocabulary_import_staging;
`;
}

async function readJson(filePath, label) {
  let text;
  try {
    text = await readFile(filePath, "utf8");
  } catch (error) {
    throw new Error(`${label} is required: ${error.message}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label} must be valid JSON`);
  }
}

async function removeGeneratedMigrations(outputDirectory) {
  let names = [];
  try {
    names = await readdir(outputDirectory);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  await Promise.all(names
    .filter((name) => /^\d{4}_ielts_vocabulary_(?:schema|stage_\d{3}|apply)\.sql$/.test(name))
    .map((name) => unlink(path.join(outputDirectory, name))));
}

async function generateVocabularyMigrations({
  workbookPath,
  retentionPath,
  reconciliationPath,
  reconciliation,
  outputDirectory,
}) {
  if (!workbookPath || !retentionPath || !outputDirectory) {
    throw new Error("workbook, retention, and output paths are required");
  }
  const [workbook, retention] = await Promise.all([
    readJson(workbookPath, "workbook artifact"),
    readJson(retentionPath, "retention artifact"),
  ]);
  validateCorpus(workbook, retention);
  const manifest = reconciliation
    || (reconciliationPath
      ? await readJson(reconciliationPath, "reconciliation manifest")
      : null);
  const allEntries = [...workbook.entries, ...retention.entries];
  validateReconciliationManifest(manifest, allEntries);

  const strikeCount = allEntries.filter((entry) => normalizeWord(entry.word) === "strike").length;
  if (strikeCount !== 6) throw new Error("approved corpus must contain exactly six strike senses");
  const workbookStrike = workbook.entries.find((entry) => normalizeWord(entry.word) === "strike");
  const strikeTargets = [
    {
      source_key: workbookStrike.source_key,
      part_of_speech: "verb",
      chinese_meaning: "打；击；撞",
      english_definition: "to hit or come into contact with something forcefully",
      example_sentence: "The ball struck the window and broke it.",
    },
    ...retention.entries.filter((entry) => normalizeWord(entry.word) === "strike"),
  ];
  const stagedRows = [
    ...workbook.entries.map((entry) => (
      stagingRow(entry, "workbook", normalizeWord(entry.word) === "strike")
    )),
    ...retention.entries.map((entry) => (
      stagingRow(entry, "retention", normalizeWord(entry.word) === "strike")
    )),
  ].sort((left, right) => left.source_key.localeCompare(right.source_key, "en"));

  await mkdir(outputDirectory, { recursive: true });
  await removeGeneratedMigrations(outputDirectory);
  await writeFile(
    path.join(outputDirectory, "0001_ielts_vocabulary_schema.sql"),
    schemaSql(),
    "utf8",
  );
  for (let offset = 0; offset < stagedRows.length; offset += 250) {
    const batch = stagedRows.slice(offset, offset + 250);
    const batchNumber = Math.floor(offset / 250) + 1;
    const name = `${String(batchNumber + 1).padStart(4, "0")}_ielts_vocabulary_stage_${String(batchNumber).padStart(3, "0")}.sql`;
    await writeFile(
      path.join(outputDirectory, name),
      stagingSql(batch, offset === 0),
      "utf8",
    );
  }
  const finalNumber = Math.ceil(stagedRows.length / 250) + 2;
  await writeFile(
    path.join(
      outputDirectory,
      `${String(finalNumber).padStart(4, "0")}_ielts_vocabulary_apply.sql`,
    ),
    finalApplySql(manifest, strikeTargets),
    "utf8",
  );
  return { records: stagedRows.length, batches: Math.ceil(stagedRows.length / 250) };
}

function parseArguments(argv) {
  const values = {};
  for (let index = 0; index < argv.length; index += 2) {
    const name = argv[index];
    const value = argv[index + 1];
    if (!name?.startsWith("--") || !value) throw new Error("invalid CLI arguments");
    values[name.slice(2)] = value;
  }
  return values;
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  const result = await generateVocabularyMigrations({
    workbookPath: args.workbook,
    retentionPath: args.retention,
    reconciliationPath: args.reconciliation,
    outputDirectory: args.output,
  });
  process.stdout.write(`${JSON.stringify(result)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  generateVocabularyMigrations,
  inventoryDigest,
  normalizeWord,
  validateReconciliationManifest,
};
