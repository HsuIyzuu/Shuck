import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { constants as sqliteConstants, DatabaseSync } from "node:sqlite";
import test from "node:test";

import {
  generateVocabularyMigrations,
} from "../../scripts/generate-sites-vocabulary-migrations.js";

const repositoryRoot = resolve(import.meta.dirname, "../..");
const workbookPath = join(repositoryRoot, "data/ielts-active-vocabulary.v1.json");
const retentionPath = join(repositoryRoot, "data/vocabulary-retention.v1.json");
const workbook = JSON.parse(await readFile(workbookPath, "utf8"));
const retention = JSON.parse(await readFile(retentionPath, "utf8"));
const primaryStrike = {
  word: "strike",
  part_of_speech: "verb",
  chinese_meaning: "打；击；撞",
  english_definition: "to hit or come into contact with something forcefully",
  example_sentence: "The ball struck the window and broke it.",
};

function inventoryDigest(rows) {
  return createHash("sha256")
    .update(JSON.stringify([...rows].sort((left, right) => left.id - right.id)))
    .digest("hex");
}

function fixtureManifest(rows = []) {
  return {
    schema_version: 1,
    inventory_count: rows.length,
    inventory_sha256: inventoryDigest(rows),
    rows,
  };
}

async function generate(manifest = fixtureManifest()) {
  const outputDirectory = await mkdtemp(join(tmpdir(), "shuck-vocab-migrations-"));
  await generateVocabularyMigrations({
    workbookPath,
    retentionPath,
    reconciliation: manifest,
    outputDirectory,
  });
  return outputDirectory;
}

function createLegacyDatabase() {
  const database = new DatabaseSync(":memory:");
  database.exec(`
    CREATE TABLE words (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      word TEXT NOT NULL,
      pos TEXT,
      hint TEXT,
      def TEXT,
      ex TEXT,
      tags TEXT DEFAULT '[]',
      added TEXT DEFAULT (CURRENT_TIMESTAMP),
      part_of_speech TEXT,
      ielts_usage TEXT,
      register TEXT,
      chinese_meaning TEXT,
      english_definition TEXT,
      example_sentence TEXT,
      collocations TEXT,
      synonyms TEXT,
      notes TEXT,
      source TEXT,
      pronunciation_id INTEGER,
      updated_at TEXT
    );
  `);
  return database;
}

function insertLegacy(database, values) {
  const row = {
    word: values.word,
    pos: values.pos ?? "legacy pos",
    hint: values.hint ?? "legacy hint",
    def: values.def ?? "legacy def",
    ex: values.ex ?? "legacy example",
    tags: JSON.stringify(values.tags ?? ["mastered", "memory", "custom"]),
    added: values.added ?? "2020-01-02 03:04:05",
    part_of_speech: values.part_of_speech ?? "legacy part of speech",
    ielts_usage: values.ielts_usage ?? "legacy IELTS usage",
    register: values.register ?? "legacy register",
    chinese_meaning: values.chinese_meaning ?? "legacy Chinese meaning",
    english_definition: values.english_definition ?? "legacy English definition",
    example_sentence: values.example_sentence ?? "legacy rich example",
    collocations: JSON.stringify(values.collocations ?? ["legacy collocation"]),
    synonyms: JSON.stringify(values.synonyms ?? ["legacy synonym"]),
    notes: values.notes ?? "legacy notes",
    source: values.source ?? "legacy source",
    pronunciation_id: values.pronunciation_id ?? 42,
    updated_at: values.updated_at ?? "2021-02-03 04:05:06",
  };
  database.prepare(`
    INSERT INTO words (
      word, pos, hint, def, ex, tags, added, part_of_speech, ielts_usage,
      register, chinese_meaning, english_definition, example_sentence,
      collocations, synonyms, notes, source, pronunciation_id, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
    )
  `).run(...Object.values(row));
  return {
    id: Number(database.prepare("SELECT last_insert_rowid() AS id").get().id),
    ...row,
    tags: JSON.parse(row.tags),
    collocations: JSON.parse(row.collocations),
    synonyms: JSON.parse(row.synonyms),
  };
}

async function loadGeneratedSql(manifest) {
  const outputDirectory = await generate(manifest);
  const names = (await readdir(outputDirectory)).filter((name) => name.endsWith(".sql")).sort();
  const files = new Map();
  for (const name of names) files.set(name, await readFile(join(outputDirectory, name), "utf8"));
  await rm(outputDirectory, { recursive: true, force: true });
  return files;
}

function executeMigration(database, sql) {
  database.exec(sql.replaceAll("--> statement-breakpoint", ""));
}

function executeD1FinalMigration(database, sql) {
  database.exec("BEGIN");
  try {
    executeMigration(database, sql);
    database.exec("COMMIT");
  } catch (error) {
    try {
      database.exec("ROLLBACK");
    } catch (rollbackError) {
      if (!/no transaction is active/i.test(rollbackError.message)) throw rollbackError;
    }
    throw error;
  }
}

function executeD1AuthorizedFinalMigration(database, sql) {
  database.setAuthorizer((actionCode) => (
    actionCode === sqliteConstants.SQLITE_CREATE_TEMP_TABLE
      ? sqliteConstants.SQLITE_DENY
      : sqliteConstants.SQLITE_OK
  ));
  try {
    executeD1FinalMigration(database, sql);
  } finally {
    database.setAuthorizer(null);
  }
}

async function applyGeneratedSequence(database, manifest) {
  const files = await loadGeneratedSql(manifest);
  executeMigration(database, files.get("0001_ielts_vocabulary_schema.sql"));
  for (const [name, sql] of files) {
    if (/_stage_\d+\.sql$/.test(name)) executeMigration(database, sql);
  }
  const finalName = [...files.keys()].find((name) => /_apply\.sql$/.test(name));
  assert.ok(finalName, "final apply migration must be generated");
  executeD1FinalMigration(database, files.get(finalName));
  return files;
}

async function prepareGeneratedSequence(database, manifest) {
  const files = await loadGeneratedSql(manifest);
  executeMigration(database, files.get("0001_ielts_vocabulary_schema.sql"));
  for (const [name, sql] of files) {
    if (/_stage_\d+\.sql$/.test(name)) executeMigration(database, sql);
  }
  const finalName = [...files.keys()].find((name) => /_apply\.sql$/.test(name));
  assert.ok(finalName, "final apply migration must be generated");
  return { files, finalSql: files.get(finalName) };
}

function wordsSnapshot(database) {
  return database.prepare("SELECT * FROM words ORDER BY id").all();
}

test("schema adds five vocabulary columns and a partial source-key index", async (t) => {
  const outputDirectory = await generate();
  t.after(() => rm(outputDirectory, { recursive: true, force: true }));
  const sql = await readFile(
    join(outputDirectory, "0001_ielts_vocabulary_schema.sql"),
    "utf8",
  );

  for (const column of [
    "level",
    "topic",
    "sentence_pattern",
    "learning_action",
    "source_key",
  ]) {
    assert.match(sql, new RegExp(`ALTER TABLE words ADD COLUMN ${column} TEXT`, "i"));
  }
  assert.match(
    sql,
    /CREATE UNIQUE INDEX words_source_key_unique ON words\(source_key\) WHERE source_key IS NOT NULL/i,
  );
});

test("staging is progress-free, deterministic, escaped, and batched at 250 records", async (t) => {
  const outputDirectory = await generate();
  t.after(() => rm(outputDirectory, { recursive: true, force: true }));
  const names = (await readdir(outputDirectory))
    .filter((name) => /_stage_\d+\.sql$/.test(name))
    .sort();
  assert.equal(names.length, 16);

  let records = 0;
  let allSql = "";
  for (const name of names) {
    const sql = await readFile(join(outputDirectory, name), "utf8");
    const batchRecords = (sql.match(/^\('/gm) || []).length;
    assert.ok(batchRecords > 0 && batchRecords <= 250, `${name}: ${batchRecords}`);
    assert.doesNotMatch(sql, /\b(?:mastered|pronunciation_id|added|tags)\b/i);
    records += batchRecords;
    allSql += sql;
  }
  assert.equal(records, 3856);
  assert.match(allSql, /people''s/i);
  assert.match(allSql, /交通堵塞；塞车/);

  const secondDirectory = await generate();
  t.after(() => rm(secondDirectory, { recursive: true, force: true }));
  for (const name of names) {
    assert.equal(
      await readFile(join(outputDirectory, name), "utf8"),
      await readFile(join(secondDirectory, name), "utf8"),
    );
  }
});

test("generator rejects absent or malformed reconciliation metadata and rows", async () => {
  await assert.rejects(
    generateVocabularyMigrations({
      workbookPath,
      retentionPath,
      outputDirectory: await mkdtemp(join(tmpdir(), "shuck-missing-manifest-")),
    }),
    /reconciliation manifest is required/i,
  );

  const invalidCases = [
    [{ ...fixtureManifest(), schema_version: 2 }, /schema version/i],
    [{ ...fixtureManifest(), inventory_count: 1 }, /inventory count/i],
    [{ ...fixtureManifest(), inventory_sha256: "0".repeat(64) }, /inventory sha-256/i],
    [{
      ...fixtureManifest([{ id: 1, normalized_word: "abandon", source_key: "ielts-active:abandon" }]),
      rows: [{ id: 1, normalized_word: "abandon", source_key: "ielts-active:abandon", tags: [] }],
    }, /exactly id, normalized_word, and source_key/i],
  ];

  for (const [manifest, expected] of invalidCases) {
    await assert.rejects(
      generateVocabularyMigrations({
        workbookPath,
        retentionPath,
        reconciliation: manifest,
        outputDirectory: await mkdtemp(join(tmpdir(), "shuck-invalid-manifest-")),
      }),
      expected,
    );
  }
});

test("adopt and merge use the Task 3 whitelist while preserving compatibility and legacy fields", async () => {
  const database = createLegacyDatabase();
  const rich = workbook.entries.find((entry) => (
    entry.word !== "strike"
    && entry.example_sentence
    && entry.collocations.length
    && entry.synonyms.length
    && entry.sentence_pattern.length
    && entry.learning_action
    && entry.notes
  ));
  const legacy = insertLegacy(database, { word: `  ${rich.word.toUpperCase()}  ` });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: rich.word.toLowerCase(),
    source_key: rich.source_key,
  }]);

  await applyGeneratedSequence(database, manifest);
  const row = database.prepare("SELECT * FROM words WHERE source_key = ?").get(rich.source_key);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM words").get().count, 3856);
  assert.equal(row.word, legacy.word);
  assert.equal(row.level, rich.level);
  assert.equal(row.source, rich.source);
  assert.equal(row.topic, rich.topic);
  assert.equal(row.chinese_meaning, rich.chinese_meaning);
  assert.equal(row.hint, rich.chinese_meaning);
  assert.equal(row.example_sentence, rich.example_sentence);
  assert.equal(row.ex, rich.example_sentence);
  assert.deepEqual(JSON.parse(row.collocations), rich.collocations);
  assert.deepEqual(JSON.parse(row.synonyms), rich.synonyms);
  assert.deepEqual(JSON.parse(row.sentence_pattern), rich.sentence_pattern);
  assert.equal(row.learning_action, rich.learning_action);
  assert.equal(row.notes, rich.notes);
  for (const field of [
    "pos",
    "part_of_speech",
    "def",
    "english_definition",
    "ielts_usage",
    "register",
    "pronunciation_id",
    "added",
    "updated_at",
  ]) {
    assert.equal(row[field], legacy[field], field);
  }
});

test("merge preserves richer existing fields when imported workbook values are blank", async () => {
  const database = createLegacyDatabase();
  const sparse = workbook.entries.find((entry) => (
    entry.word !== "strike"
    && !entry.example_sentence
    && !entry.collocations.length
    && !entry.synonyms.length
    && !entry.sentence_pattern.length
    && !entry.learning_action
    && !entry.notes
  ));
  const legacy = insertLegacy(database, { word: sparse.word });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: sparse.word.toLowerCase(),
    source_key: sparse.source_key,
  }]);

  await applyGeneratedSequence(database, manifest);
  const row = database.prepare("SELECT * FROM words WHERE source_key = ?").get(sparse.source_key);
  assert.equal(row.hint, sparse.chinese_meaning);
  assert.equal(row.chinese_meaning, sparse.chinese_meaning);
  assert.equal(row.example_sentence, legacy.example_sentence);
  assert.equal(row.ex, legacy.ex);
  assert.equal(row.collocations, JSON.stringify(legacy.collocations));
  assert.equal(row.synonyms, JSON.stringify(legacy.synonyms));
  assert.equal(row.notes, legacy.notes);
  assert.equal(row.pronunciation_id, legacy.pronunciation_id);
  assert.equal(row.added, legacy.added);
});

test("six strike fingerprints are adopted one-to-one and preserve every sense without a seventh", async () => {
  const database = createLegacyDatabase();
  const workbookStrike = workbook.entries.find((entry) => entry.word === "strike");
  const retentionStrikes = retention.entries.filter((entry) => entry.word === "strike");
  const senses = [
    { ...primaryStrike, source_key: workbookStrike.source_key },
    ...retentionStrikes,
  ];
  const rows = senses.map((sense, index) => insertLegacy(database, {
    word: index % 2 ? " STRIKE " : "strike",
    pos: sense.part_of_speech,
    hint: sense.chinese_meaning,
    def: sense.english_definition,
    ex: sense.example_sentence,
    tags: ["mastered", "meaning", `sense-${index}`],
    part_of_speech: sense.part_of_speech,
    chinese_meaning: sense.chinese_meaning,
    english_definition: sense.english_definition,
    example_sentence: sense.example_sentence,
    collocations: sense.collocations ?? [],
    synonyms: sense.synonyms ?? [],
    notes: sense.notes ?? "",
    pronunciation_id: 100 + index,
  }));
  const manifest = fixtureManifest(rows.map((row, index) => ({
    id: row.id,
    normalized_word: "strike",
    source_key: senses[index].source_key,
  })));

  await applyGeneratedSequence(database, manifest);
  const actual = database.prepare(
    "SELECT * FROM words WHERE lower(trim(word)) = 'strike' ORDER BY id",
  ).all();
  assert.equal(actual.length, 6);
  assert.deepEqual(
    new Set(actual.map((row) => row.source_key)),
    new Set(senses.map((sense) => sense.source_key)),
  );
  for (const [index, row] of actual.entries()) {
    assert.equal(row.pos, rows[index].pos);
    assert.equal(row.part_of_speech, rows[index].part_of_speech);
    assert.equal(row.hint, rows[index].hint);
    assert.equal(row.chinese_meaning, rows[index].chinese_meaning);
    assert.equal(row.def, rows[index].def);
    assert.equal(row.english_definition, rows[index].english_definition);
    assert.equal(row.ex, rows[index].ex);
    assert.equal(row.example_sentence, rows[index].example_sentence);
    assert.equal(row.collocations, JSON.stringify(rows[index].collocations));
    assert.equal(row.synonyms, JSON.stringify(rows[index].synonyms));
    assert.equal(row.notes, rows[index].notes);
    assert.equal(row.pronunciation_id, 100 + index);
  }
});

test("swapped strike fingerprint mapping aborts before any live mutation", async () => {
  const database = createLegacyDatabase();
  const strikes = retention.entries.filter((entry) => entry.word === "strike").slice(0, 2);
  const rows = strikes.map((sense) => insertLegacy(database, {
    word: "strike",
    pos: sense.part_of_speech,
    hint: sense.chinese_meaning,
    def: sense.english_definition,
    ex: sense.example_sentence,
    part_of_speech: sense.part_of_speech,
    chinese_meaning: sense.chinese_meaning,
    english_definition: sense.english_definition,
    example_sentence: sense.example_sentence,
  }));
  const manifest = fixtureManifest([
    { id: rows[0].id, normalized_word: "strike", source_key: strikes[1].source_key },
    { id: rows[1].id, normalized_word: "strike", source_key: strikes[0].source_key },
  ]);
  const { finalSql } = await prepareGeneratedSequence(database, manifest);
  const before = wordsSnapshot(database);

  assert.throws(() => executeD1FinalMigration(database, finalSql), /constraint/i);
  assert.deepEqual(wordsSnapshot(database), before);
});

test("tag cleanup removes only the three legacy categories inside the D1 transaction", async () => {
  const database = createLegacyDatabase();
  const entry = workbook.entries.find((item) => item.word === "abandon");
  const legacy = insertLegacy(database, {
    word: entry.word,
    tags: ["mastered", "memory", "custom"],
  });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: "abandon",
    source_key: entry.source_key,
  }]);

  const files = await applyGeneratedSequence(database, manifest);
  const row = database.prepare("SELECT tags FROM words WHERE id = ?").get(legacy.id);
  assert.deepEqual(JSON.parse(row.tags), ["mastered", "custom"]);
  const finalSql = [...files.entries()].find(([name]) => /_apply\.sql$/.test(name))[1];
  assert.match(finalSql, /'pronunciation', 'meaning', 'memory'/);
});

test("stale identity aborts the final migration with zero live mutation", async () => {
  const database = createLegacyDatabase();
  const entry = workbook.entries.find((item) => item.word === "abandon");
  const legacy = insertLegacy(database, { word: entry.word });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: "abandon",
    source_key: entry.source_key,
  }]);
  const { finalSql } = await prepareGeneratedSequence(database, manifest);
  database.prepare("UPDATE words SET word = 'changed after preflight' WHERE id = ?").run(legacy.id);
  const before = wordsSnapshot(database);

  assert.throws(() => executeD1FinalMigration(database, finalSql), /constraint/i);
  assert.deepEqual(wordsSnapshot(database), before);
});

test("unexpected production row aborts the final migration with zero live mutation", async () => {
  const database = createLegacyDatabase();
  const entry = workbook.entries.find((item) => item.word === "abandon");
  const legacy = insertLegacy(database, { word: entry.word });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: "abandon",
    source_key: entry.source_key,
  }]);
  const { finalSql } = await prepareGeneratedSequence(database, manifest);
  insertLegacy(database, { word: "unexpected production row" });
  const before = wordsSnapshot(database);

  assert.throws(() => executeD1FinalMigration(database, finalSql), /constraint/i);
  assert.deepEqual(wordsSnapshot(database), before);
});

test("post-merge row or level assertion failure rolls back every live mutation", async () => {
  const database = createLegacyDatabase();
  const manifest = fixtureManifest();
  const { finalSql } = await prepareGeneratedSequence(database, manifest);
  database.prepare(`
    UPDATE vocabulary_import_staging
    SET level = 'A'
    WHERE source_key = (
      SELECT source_key
      FROM vocabulary_import_staging
      WHERE level = 'C'
      ORDER BY source_key
      LIMIT 1
    )
  `).run();
  const before = wordsSnapshot(database);

  assert.throws(() => executeD1FinalMigration(database, finalSql), /constraint/i);
  assert.deepEqual(wordsSnapshot(database), before);
});

test("complete staging and final sequence is repeatable without row growth or preserved-field changes", async () => {
  const database = createLegacyDatabase();
  const entry = workbook.entries.find((item) => item.word === "abandon");
  const legacy = insertLegacy(database, {
    word: entry.word,
    tags: ["mastered", "memory", "custom"],
    pronunciation_id: 912,
  });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: "abandon",
    source_key: entry.source_key,
  }]);
  const files = await applyGeneratedSequence(database, manifest);
  const afterFirst = wordsSnapshot(database);
  const stagingFiles = [...files.entries()].filter(([name]) => /_stage_\d+\.sql$/.test(name));
  for (const [, sql] of stagingFiles) executeMigration(database, sql);
  const finalSql = [...files.entries()].find(([name]) => /_apply\.sql$/.test(name))[1];
  executeD1FinalMigration(database, finalSql);

  assert.deepEqual(wordsSnapshot(database), afterFirst);
  const preserved = database.prepare("SELECT * FROM words WHERE id = ?").get(legacy.id);
  assert.equal(preserved.pronunciation_id, 912);
  assert.deepEqual(JSON.parse(preserved.tags), ["mastered", "custom"]);
});

test("final apply resumes after staged migrations under the D1 schema authorizer", async () => {
  const database = createLegacyDatabase();
  const { files, finalSql } = await prepareGeneratedSequence(database, fixtureManifest());

  executeD1AuthorizedFinalMigration(database, finalSql);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM words").get().count, 3856);
  assert.deepEqual(
    database.prepare(
      "SELECT name FROM sqlite_master WHERE name LIKE 'vocabulary_apply_0018_%'",
    ).all(),
    [],
  );

  for (const [name, sql] of files) {
    if (/_stage_\d+\.sql$/.test(name)) executeMigration(database, sql);
  }
  executeD1AuthorizedFinalMigration(database, finalSql);
  assert.equal(database.prepare("SELECT COUNT(*) AS count FROM words").get().count, 3856);
});

test("D1-authorized guard failure rolls back live changes and helper tables", async () => {
  const database = createLegacyDatabase();
  const entry = workbook.entries.find((item) => item.word === "abandon");
  const legacy = insertLegacy(database, { word: entry.word });
  const manifest = fixtureManifest([{
    id: legacy.id,
    normalized_word: "abandon",
    source_key: entry.source_key,
  }]);
  const { finalSql } = await prepareGeneratedSequence(database, manifest);
  database.prepare("UPDATE words SET word = 'changed after preflight' WHERE id = ?").run(legacy.id);
  const before = wordsSnapshot(database);

  assert.throws(() => executeD1AuthorizedFinalMigration(database, finalSql), /constraint/i);
  assert.deepEqual(wordsSnapshot(database), before);
  assert.deepEqual(
    database.prepare(
      "SELECT name FROM sqlite_master WHERE name LIKE 'vocabulary_apply_0018_%'",
    ).all(),
    [],
  );
});

test("production final apply packages the active non-empty reconciliation manifest", async () => {
  const productionManifest = JSON.parse(await readFile(
    new URL("../db/vocabulary-reconciliation.v1.json", import.meta.url),
    "utf8",
  ));
  const files = await loadGeneratedSql(productionManifest);
  const finalSql = [...files.entries()].find(([name]) => /_apply\.sql$/.test(name))[1];
  const emptyFiles = await loadGeneratedSql(fixtureManifest());
  const emptyFinalSql = [...emptyFiles.entries()]
    .find(([name]) => /_apply\.sql$/.test(name))[1];
  const sourceSql = await readFile(
    new URL("../drizzle/0018_ielts_vocabulary_apply.sql", import.meta.url),
    "utf8",
  );
  const packagedSql = await readFile(
    new URL("../dist/.openai/drizzle/0018_ielts_vocabulary_apply.sql", import.meta.url),
    "utf8",
  );

  assert.ok(productionManifest.inventory_count > 0);
  assert.notEqual(finalSql, emptyFinalSql);
  for (const row of productionManifest.rows) {
    assert.match(
      finalSql,
      new RegExp(`\\(${row.id}, '[^']+', '${row.source_key}'\\)`),
    );
  }
  assert.match(
    finalSql,
    new RegExp(`\\(SELECT COUNT\\(\\*\\) FROM words\\) = ${productionManifest.inventory_count}`),
  );
  assert.match(finalSql, /DROP TABLE IF EXISTS vocabulary_import_staging;/);
  assert.doesNotMatch(finalSql, /^\s*(?:BEGIN(?:\s+TRANSACTION)?|COMMIT)\s*;/im);
  assert.equal(sourceSql, finalSql);
  assert.equal(packagedSql, sourceSql);
});
