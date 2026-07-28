// ============================================================
// Shuck — Local Backend Server
// Node.js + Express + SQLite (better-sqlite3)
// Run: node server.js
// ============================================================

const express = require('express');
const Database = require('better-sqlite3');
const cors = require('cors');
const path = require('path');
const { randomUUID } = require('node:crypto');

const PORT = 3000;
const DEFAULT_DB_PATH = path.join(__dirname, 'shuck.db');
const OPENAI_API_URL = 'https://api.openai.com/v1/responses';
const FREE_DICTIONARY_API_URL = 'https://api.dictionaryapi.dev/api/v2/entries/en';
const DEFAULT_OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-5-mini';
const WORD_RICH_COLUMNS = [
  ['part_of_speech', 'TEXT'],
  ['ielts_usage', 'TEXT'],
  ['register', 'TEXT'],
  ['chinese_meaning', 'TEXT'],
  ['english_definition', 'TEXT'],
  ['example_sentence', 'TEXT'],
  ['collocations', 'TEXT'],
  ['synonyms', 'TEXT'],
  ['notes', 'TEXT'],
  ['source', 'TEXT'],
  ['pronunciation_id', 'INTEGER'],
  ['updated_at', 'TEXT'],
];
const VOCAB_DRAFT_SCHEMA_COLUMNS = [
  ['entry_group_id', 'TEXT'],
];
const VOCAB_DRAFT_FIELDS = [
  'word',
  'context',
  'part_of_speech',
  'ielts_usage',
  'register',
  'chinese_meaning',
  'english_definition',
  'example_sentence',
  'collocations',
  'synonyms',
  'notes',
  'tags',
];

function safeJsonParse(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

function ensureColumns(db, tableName, columns) {
  const existingColumns = new Set(
    db.prepare(`PRAGMA table_info(${tableName})`).all().map((column) => column.name)
  );

  for (const [name, type] of columns) {
    if (!existingColumns.has(name)) {
      db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${name} ${type}`);
    }
  }
}

function serializeWord(row) {
  const tags = Array.isArray(row.tags) ? row.tags : safeJsonParse(row.tags, []);
  const pronunciation =
    row.audio_url || row.phonetic_text || row.pronunciation_audio_url || row.pronunciation_phonetic_text
      ? {
          id: row.pronunciation_id ?? row.pronunciation_asset_id ?? null,
          part_of_speech: row.pronunciation_part_of_speech || '',
          phonetic_text: row.phonetic_text || row.pronunciation_phonetic_text || '',
          audio_url: row.audio_url || row.pronunciation_audio_url || '',
        }
      : null;

  return {
    ...row,
    pos: row.pos || row.part_of_speech || '',
    hint: row.hint || row.chinese_meaning || '',
    def: row.def || row.english_definition || '',
    ex: row.ex || row.example_sentence || '',
    part_of_speech: row.part_of_speech || row.pos || '',
    ielts_usage: row.ielts_usage || '',
    register: row.register || '',
    chinese_meaning: row.chinese_meaning || row.hint || '',
    english_definition: row.english_definition || row.def || '',
    example_sentence: row.example_sentence || row.ex || '',
    collocations: safeJsonParse(row.collocations, []),
    synonyms: safeJsonParse(row.synonyms, []),
    notes: row.notes || '',
    source: row.source || '',
    pronunciation,
    tags,
    updated_at: row.updated_at || row.added || null,
  };
}

function selectWordsWithPronunciations(db, whereClause = '', params = []) {
  return db.prepare(
    `SELECT words.*, pronunciations.id AS pronunciation_asset_id,
            pronunciations.part_of_speech AS pronunciation_part_of_speech,
            pronunciations.phonetic_text AS pronunciation_phonetic_text,
            pronunciations.audio_url AS pronunciation_audio_url
     FROM words
     LEFT JOIN pronunciations ON pronunciations.id = words.pronunciation_id
     ${whereClause}`
  ).all(...params);
}

function serializeDraft(row) {
  const payload = safeJsonParse(row.draft_payload, {});

  return {
    id: row.id,
    entry_group_id: row.entry_group_id || null,
    word: row.word,
    context: row.context || '',
    ...payload,
    collocations: safeJsonParse(JSON.stringify(payload.collocations || []), []),
    synonyms: safeJsonParse(JSON.stringify(payload.synonyms || []), []),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function pickDraftFields(payload = {}) {
  return Object.fromEntries(
    VOCAB_DRAFT_FIELDS
      .filter((field) => payload[field] !== undefined)
      .map((field) => [field, payload[field]])
  );
}

function normalizeDraftCard(input = {}, fallback = {}) {
  const payload = {
    ...pickDraftFields({
      ...fallback,
      ...input,
    }),
  };

  return {
    ...payload,
    collocations: Array.isArray(payload.collocations) ? payload.collocations : [],
    synonyms: Array.isArray(payload.synonyms) ? payload.synonyms : [],
    tags: Array.isArray(payload.tags) ? payload.tags : [],
  };
}

function validateSmartPastePayload(payload, entryWord) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return 'Smart Paste payload must be a JSON object.';
  }

  if (String(payload.word || '').trim() !== entryWord) {
    return 'Smart Paste payload word must match the entry bar word.';
  }

  if (!Array.isArray(payload.entries) || payload.entries.length === 0) {
    return 'Smart Paste payload entries must be a non-empty array.';
  }

  return null;
}

function splitRequestedWords(value) {
  return String(value || '')
    .split(/[\n,]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeRequestedWords(word, words) {
  if (Array.isArray(words)) {
    return words.map((item) => String(item || '').trim()).filter(Boolean);
  }

  return splitRequestedWords(word);
}

function buildGroupedDraftResponse(entryGroupId, word, partOfSpeech, cards, duplicateCandidates = []) {
  return {
    entry_group_id: entryGroupId,
    word,
    part_of_speech: partOfSpeech,
    cards,
    duplicate_candidates: duplicateCandidates,
  };
}

function buildDraftGenerationResponse(groups) {
  if (groups.length === 1) {
    return groups[0];
  }

  return { groups };
}

function serializeAnnotation(row) {
  return {
    id: row.id,
    material_id: row.material_id,
    selected_text: row.selected_text,
    start_offset: row.start_offset,
    end_offset: row.end_offset,
    note: row.note,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function serializeWritingRevision(row) {
  return {
    id: row.id,
    submission_id: row.submission_id,
    revision_type: row.revision_type,
    selected_text: row.selected_text || '',
    replacement_text: row.replacement_text || '',
    note: row.note || '',
    start_offset: row.start_offset,
    end_offset: row.end_offset,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function parseIntegerField(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function normalizeAnnotationNote(value) {
  const note = String(value ?? '').trim();
  return note.length ? note : null;
}

function normalizeWritingRevisionType(value) {
  const type = String(value || '').trim();
  return ['replace', 'delete', 'insert', 'comment'].includes(type) ? type : null;
}

function normalizeOptionalText(value) {
  return String(value ?? '').trim();
}

function validateAnnotationSelection(content, selectedText, startOffset, endOffset) {
  if (typeof content !== 'string') {
    return 'Material content is required for annotations.';
  }

  if (typeof selectedText !== 'string' || !selectedText.length) {
    return 'selected_text is required';
  }

  if (!Number.isInteger(startOffset) || !Number.isInteger(endOffset)) {
    return 'start_offset and end_offset must be integers';
  }

  if (startOffset < 0 || endOffset > content.length || startOffset >= endOffset) {
    return 'Annotation range is invalid';
  }

  if (content.slice(startOffset, endOffset) !== selectedText) {
    return 'selected_text does not match the material content at the given offsets';
  }

  return null;
}

function validateWritingRevisionPayload(essay, payload) {
  const revisionType = normalizeWritingRevisionType(payload?.revision_type);
  const startOffset = parseIntegerField(payload?.start_offset);
  const endOffset = parseIntegerField(payload?.end_offset);
  const selectedText = String(payload?.selected_text || '');
  const replacementText = normalizeOptionalText(payload?.replacement_text);
  const note = normalizeOptionalText(payload?.note);

  if (!revisionType) return { error: 'revision_type must be replace, delete, insert, or comment' };
  if (!Number.isInteger(startOffset) || !Number.isInteger(endOffset)) {
    return { error: 'start_offset and end_offset must be integers' };
  }
  if (startOffset < 0 || endOffset > essay.length || startOffset > endOffset) {
    return { error: 'Revision range is invalid' };
  }

  if (revisionType === 'insert') {
    if (startOffset !== endOffset) return { error: 'insert revisions require a zero-width range' };
    if (!replacementText) return { error: 'replacement_text is required for insert revisions' };
  } else {
    if (startOffset >= endOffset) return { error: `${revisionType} revisions require selected text` };
    if (!selectedText) return { error: 'selected_text is required' };
    if (essay.slice(startOffset, endOffset) !== selectedText) {
      return { error: 'selected_text does not match the submission essay at the given offsets' };
    }
  }

  if (revisionType === 'replace' && !replacementText) {
    return { error: 'replacement_text is required for replace revisions' };
  }
  if (revisionType === 'comment' && !note) {
    return { error: 'note is required for comment revisions' };
  }

  return {
    revision: {
      revisionType,
      selectedText,
      replacementText,
      note,
      startOffset,
      endOffset,
    },
  };
}

function findOverlappingAnnotation(db, { materialId, startOffset, endOffset, excludeId = null }) {
  const query = excludeId
    ? `SELECT id
       FROM annotations
       WHERE material_id = ?
         AND id != ?
         AND NOT (end_offset <= ? OR start_offset >= ?)
       LIMIT 1`
    : `SELECT id
       FROM annotations
       WHERE material_id = ?
         AND NOT (end_offset <= ? OR start_offset >= ?)
       LIMIT 1`;

  const params = excludeId
    ? [materialId, excludeId, startOffset, endOffset]
    : [materialId, startOffset, endOffset];

  return db.prepare(query).get(...params) || null;
}

function isTextChangingRevisionType(type) {
  return ['replace', 'delete', 'insert'].includes(type);
}

function findOverlappingWritingRevision(db, { submissionId, startOffset, endOffset, revisionType, excludeId = null }) {
  if (!isTextChangingRevisionType(revisionType)) return null;

  const rows = db.prepare(
    `SELECT id, start_offset, end_offset
     FROM writing_revisions
     WHERE submission_id = ?
       AND revision_type IN ('replace', 'delete', 'insert')`
  ).all(submissionId);
  const skipId = excludeId == null ? null : Number(excludeId);

  return rows.find((row) => {
    if (skipId != null && Number(row.id) === skipId) return false;
    if (startOffset === endOffset || row.start_offset === row.end_offset) {
      return startOffset === row.start_offset;
    }
    return startOffset < row.end_offset && endOffset > row.start_offset;
  }) || null;
}

function normalizeSmartPastePayloadGroups(payload, requestedWords) {
  if (!Array.isArray(payload)) {
    return { error: 'Smart Paste payload must be a JSON array aligned with the requested words.' };
  }

  const requestedSet = new Set(requestedWords);
  const grouped = new Map();

  for (const item of payload) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { error: 'Smart Paste payload must contain JSON objects only.' };
    }

    const itemWord = String(item.word || '').trim();
    if (!itemWord || !requestedSet.has(itemWord)) {
      return { error: 'Smart Paste payload words must match the requested words.' };
    }

    const existing = grouped.get(itemWord) || {
      word: itemWord,
      part_of_speech: String(item.part_of_speech || '').trim(),
      entries: [],
    };

    if (!existing.part_of_speech && item.part_of_speech) {
      existing.part_of_speech = String(item.part_of_speech || '').trim();
    }

    if (Array.isArray(item.entries)) {
      existing.entries.push(...item.entries);
    } else {
      return { error: 'Smart Paste payload entries must be a non-empty array.' };
    }

    grouped.set(itemWord, existing);
  }

  const ordered = requestedWords.map((word) => grouped.get(word)).filter(Boolean);
  if (ordered.length !== requestedWords.length) {
    return { error: 'Smart Paste payload must cover every requested word.' };
  }

  return { groups: ordered };
}

function normalizeLookupWord(value) {
  return String(value || '').trim().toLowerCase();
}

function defaultFindDuplicateCandidates(db, { word, part_of_speech }) {
  const normalizedWord = normalizeLookupWord(word);
  const normalizedPos = normalizeLookupWord(part_of_speech);

  if (!normalizedWord) {
    return [];
  }

  const rows = selectWordsWithPronunciations(db, 'ORDER BY words.id DESC');

  return rows
    .filter((row) => normalizeLookupWord(row.word) === normalizedWord)
    .map((row) => {
      const serialized = serializeWord(row);
      const candidatePos = normalizeLookupWord(serialized.part_of_speech);

      return {
        id: serialized.id,
        word: serialized.word,
        part_of_speech: serialized.part_of_speech,
        english_definition: serialized.english_definition,
        chinese_meaning: serialized.chinese_meaning,
        tags: serialized.tags,
        pronunciation: serialized.pronunciation,
        match_type: candidatePos && normalizedPos && candidatePos === normalizedPos ? 'duplicate' : 'related',
      };
    });
}

async function lookupPronunciationWithFreeDictionary({ word }) {
  const response = await fetch(`${FREE_DICTIONARY_API_URL}/${encodeURIComponent(word)}`);
  if (!response.ok) {
    throw new Error(`Dictionary request failed with status ${response.status}`);
  }

  const data = await response.json();
  const entries = Array.isArray(data) ? data : [];
  const phonetics = [];

  for (const entry of entries) {
    if (Array.isArray(entry.phonetics)) {
      for (const phonetic of entry.phonetics) {
        phonetics.push({
          part_of_speech: '',
          phonetic_text: phonetic.text || '',
          audio_url: phonetic.audio || '',
        });
      }
    }

    if (Array.isArray(entry.meanings)) {
      for (const meaning of entry.meanings) {
        if (Array.isArray(entry.phonetics)) {
          for (const phonetic of entry.phonetics) {
            phonetics.push({
              part_of_speech: meaning.partOfSpeech || '',
              phonetic_text: phonetic.text || '',
              audio_url: phonetic.audio || '',
            });
          }
        }
      }
    }
  }

  return { phonetics };
}

function normalizePronunciationLookupResult(result) {
  const phonetics = Array.isArray(result?.phonetics) ? result.phonetics : [];
  return phonetics
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      part_of_speech: String(item.part_of_speech || '').trim(),
      phonetic_text: String(item.phonetic_text || item.text || '').trim(),
      audio_url: String(item.audio_url || item.audio || '').trim(),
    }))
    .filter((item) => item.audio_url || item.phonetic_text);
}

function normalizeAudioUrl(value) {
  return String(value || '').trim();
}

function choosePronunciationForPos(phonetics, partOfSpeech) {
  const normalizedPos = normalizeLookupWord(partOfSpeech);
  const withAudio = phonetics.filter((item) => item.audio_url);
  const source = withAudio.length ? withAudio : phonetics;

  if (!source.length) {
    return null;
  }

  const exact = source.find((item) => normalizeLookupWord(item.part_of_speech) === normalizedPos);
  return exact || source[0];
}

function upsertPronunciation(db, { word, part_of_speech, phonetic_text, audio_url }) {
  const normalizedUrl = normalizeAudioUrl(audio_url);
  if (!normalizedUrl) {
    return null;
  }

  const existing = db.prepare('SELECT * FROM pronunciations WHERE audio_url = ?').get(normalizedUrl);
  if (existing) {
    return existing;
  }

  const info = db.prepare(
    `INSERT INTO pronunciations (word, part_of_speech, phonetic_text, audio_url)
     VALUES (?, ?, ?, ?)`
  ).run(word, part_of_speech || '', phonetic_text || '', normalizedUrl);

  return db.prepare('SELECT * FROM pronunciations WHERE id = ?').get(info.lastInsertRowid);
}

function buildWordInsertPayload(existing, overrides = {}) {
  const currentPayload = safeJsonParse(existing.draft_payload, {});
  const nextPayload = {
    ...currentPayload,
    ...pickDraftFields(overrides),
    collocations: overrides.collocations !== undefined
      ? overrides.collocations
      : (currentPayload.collocations || []),
    synonyms: overrides.synonyms !== undefined
      ? overrides.synonyms
      : (currentPayload.synonyms || []),
    word: currentPayload.word || existing.word,
    context: currentPayload.context || existing.context || '',
  };

  return nextPayload;
}

function insertConfirmedWord(db, payload, tags, pronunciationId = null) {
  const info = db.prepare(
    `INSERT INTO words (
      word, pos, hint, def, ex, tags,
      part_of_speech, ielts_usage, register, chinese_meaning,
      english_definition, example_sentence, collocations, synonyms,
      notes, source, pronunciation_id, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
  ).run(
    payload.word,
    payload.part_of_speech || '',
    payload.chinese_meaning || '',
    payload.english_definition || '',
    payload.example_sentence || '',
    JSON.stringify(Array.isArray(tags) ? tags : []),
    payload.part_of_speech || '',
    payload.ielts_usage || '',
    payload.register || '',
    payload.chinese_meaning || '',
    payload.english_definition || '',
    payload.example_sentence || '',
    JSON.stringify(Array.isArray(payload.collocations) ? payload.collocations : []),
    JSON.stringify(Array.isArray(payload.synonyms) ? payload.synonyms : []),
    payload.notes || '',
    payload.source || payload.context || '',
    pronunciationId
  );

  return db.prepare(
    `SELECT words.*, pronunciations.id AS pronunciation_asset_id,
            pronunciations.part_of_speech AS pronunciation_part_of_speech,
            pronunciations.phonetic_text AS pronunciation_phonetic_text,
            pronunciations.audio_url AS pronunciation_audio_url
     FROM words
     LEFT JOIN pronunciations ON pronunciations.id = words.pronunciation_id
     WHERE words.id = ?`
  ).get(info.lastInsertRowid);
}

async function createOpenAIResponse({ input, instructions, maxOutputTokens = 1000 }) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error('OPENAI_API_KEY not set in environment');
  }

  const response = await fetch(OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: DEFAULT_OPENAI_MODEL,
      instructions,
      input,
      max_output_tokens: maxOutputTokens,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `OpenAI request failed with status ${response.status}`);
  }

  const data = await response.json();
  const rawText = (data.output_text || '').trim();
  if (!rawText) {
    throw new Error('OpenAI returned an empty response.');
  }

  return rawText;
}

function createApp(options = {}) {
  const {
    dbPath = DEFAULT_DB_PATH,
    findDuplicateCandidates,
    lookupPronunciation = lookupPronunciationWithFreeDictionary,
  } = options;
  const app = express();

  // ── Middleware ───────────────────────────────────────────────
  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  // Serve the frontend HTML from the same folder
  app.use(express.static(path.join(__dirname, 'public')));

  // ── Database setup ───────────────────────────────────────────
  const db = new Database(dbPath);
  const deleteMaterialTransaction = db.transaction((materialId) => {
    const material = db.prepare('SELECT id FROM materials WHERE id = ?').get(materialId);
    if (!material) return false;

    db.prepare('DELETE FROM annotations WHERE material_id = ?').run(materialId);
    db.prepare('DELETE FROM materials WHERE id = ?').run(materialId);
    return true;
  }).immediate;

  // Enable WAL mode for better performance
  db.pragma('journal_mode = WAL');

  // Create tables if they don't exist
  db.exec(`
    CREATE TABLE IF NOT EXISTS words (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      word      TEXT NOT NULL,
      pos       TEXT,
      hint      TEXT,
      def       TEXT,
      ex        TEXT,
      tags      TEXT DEFAULT '[]',
      added     TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS vocab_drafts (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      word         TEXT NOT NULL,
      context      TEXT DEFAULT '',
      draft_payload TEXT NOT NULL,
      status       TEXT DEFAULT 'pending',
      created_at   TEXT DEFAULT (datetime('now')),
      updated_at   TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pronunciations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      word         TEXT NOT NULL,
      part_of_speech TEXT DEFAULT '',
      phonetic_text TEXT DEFAULT '',
      audio_url    TEXT NOT NULL UNIQUE,
      created_at   TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS expressions (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      phrase    TEXT NOT NULL,
      type      TEXT,
      note      TEXT,
      source    TEXT,
      added     TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      task      INTEGER,
      topic     TEXT,
      essay     TEXT,
      scores    TEXT,
      date      TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS materials (
      id        INTEGER PRIMARY KEY AUTOINCREMENT,
      name      TEXT NOT NULL,
      content   TEXT,
      size      INTEGER,
      added     TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS annotations (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      material_id   INTEGER NOT NULL,
      selected_text TEXT NOT NULL,
      start_offset  INTEGER NOT NULL,
      end_offset    INTEGER NOT NULL,
      note          TEXT NOT NULL,
      created_at    TEXT DEFAULT (datetime('now')),
      updated_at    TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS writing_revisions (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id    INTEGER NOT NULL,
      revision_type    TEXT NOT NULL,
      selected_text    TEXT,
      replacement_text TEXT,
      note             TEXT,
      start_offset     INTEGER NOT NULL,
      end_offset       INTEGER NOT NULL,
      created_at       TEXT DEFAULT (datetime('now')),
      updated_at       TEXT DEFAULT (datetime('now'))
    );
  `);
  ensureColumns(db, 'words', WORD_RICH_COLUMNS);
  ensureColumns(db, 'vocab_drafts', VOCAB_DRAFT_SCHEMA_COLUMNS);
  db.exec('CREATE INDEX IF NOT EXISTS idx_annotations_material_id ON annotations (material_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_writing_revisions_submission_id ON writing_revisions (submission_id)');

  // ── Helper ───────────────────────────────────────────────────
  const ok  = (res, data) => res.json({ ok: true, data });
  const err = (res, msg, status = 400) => res.status(status).json({ ok: false, error: msg });

  // ============================================================
  // VOCABULARY DRAFTS
  // ============================================================

  app.post('/api/vocab/drafts/generate', async (req, res) => {
    const {
      word,
      words,
      context = '',
      mode,
      part_of_speech,
      smart_paste_payload,
      manual_entry,
    } = req.body;
    const normalizedWords = normalizeRequestedWords(word, words);
    if (!normalizedWords.length) return err(res, 'word is required');

    const normalizedContext = String(context || '').trim();
    const normalizedPos = String(part_of_speech || '').trim();
    const isMultiWordRequest = normalizedWords.length > 1;

    if (mode === 'manual_add' && !normalizedPos) {
      return err(res, 'part_of_speech is required');
    }

    try {
      if (mode !== 'smart_paste' && mode !== 'manual_add') {
        return err(res, 'mode must be smart_paste or manual_add');
      }

      const insertDraft = db.prepare(
        `INSERT INTO vocab_drafts (entry_group_id, word, context, draft_payload, status)
         VALUES (?, ?, ?, ?, 'pending')`
      );
      let smartPastePayloads = mode === 'smart_paste'
        ? (isMultiWordRequest ? smart_paste_payload : [smart_paste_payload])
        : [];

      if (mode === 'smart_paste') {
        if (isMultiWordRequest) {
          const normalizedPayloadGroups = normalizeSmartPastePayloadGroups(smart_paste_payload, normalizedWords);
          if (normalizedPayloadGroups.error) {
            return err(res, normalizedPayloadGroups.error);
          }
          smartPastePayloads = normalizedPayloadGroups.groups;
        } else {
          const smartPasteError = validateSmartPastePayload(smart_paste_payload, normalizedWords[0]);
          if (smartPasteError) return err(res, smartPasteError);
        }
      }

      if (mode === 'manual_add' && (!manual_entry || typeof manual_entry !== 'object' || Array.isArray(manual_entry))) {
        return err(res, 'Manual Add payload is required.');
      }

      const groups = [];

      for (const [index, normalizedWord] of normalizedWords.entries()) {
        let cardsToPersist = [];

        if (mode === 'smart_paste') {
          const smartPasteItem = smartPastePayloads[index];
          const smartPasteError = validateSmartPastePayload(smartPasteItem, normalizedWord);
          if (smartPasteError) return err(res, smartPasteError);

          cardsToPersist = smartPasteItem.entries.map((entry) =>
            normalizeDraftCard(entry, {
              word: normalizedWord,
              context: normalizedContext,
              part_of_speech: entry.part_of_speech || normalizedPos,
            })
          );
        } else {
          cardsToPersist = [
            normalizeDraftCard(manual_entry, {
              word: normalizedWord,
              context: normalizedContext,
              part_of_speech: manual_entry.part_of_speech || normalizedPos,
            }),
          ];
        }

        const entryGroupId = randomUUID();
        const rows = cardsToPersist.map((payload) => {
          const info = insertDraft.run(
            entryGroupId,
            payload.word || normalizedWord,
            payload.context || normalizedContext,
            JSON.stringify(payload)
          );
          return db.prepare('SELECT * FROM vocab_drafts WHERE id = ?').get(info.lastInsertRowid);
        });

        const cards = rows.map(serializeDraft);
        let duplicateCandidates = [];
        try {
          const finder = findDuplicateCandidates || ((params) => defaultFindDuplicateCandidates(db, params));
          duplicateCandidates = finder({
            word: normalizedWord,
            part_of_speech: normalizedPos,
            cards,
          }) || [];
        } catch {
          duplicateCandidates = [];
        }

        groups.push(buildGroupedDraftResponse(entryGroupId, normalizedWord, normalizedPos, cards, duplicateCandidates));
      }

      ok(res, buildDraftGenerationResponse(groups));
    } catch (error) {
      err(res, `Draft generation failed: ${error.message}`, 500);
    }
  });

  app.put('/api/vocab/drafts/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM vocab_drafts WHERE id = ?').get(req.params.id);
    if (!existing) return err(res, 'Draft not found', 404);

    const currentPayload = safeJsonParse(existing.draft_payload, {});
    const nextPayload = {
      ...currentPayload,
      ...pickDraftFields(req.body),
      collocations: req.body.collocations !== undefined
        ? req.body.collocations
        : (currentPayload.collocations || []),
      synonyms: req.body.synonyms !== undefined
        ? req.body.synonyms
        : (currentPayload.synonyms || []),
    };

    db.prepare(
      `UPDATE vocab_drafts
       SET word = ?, context = ?, draft_payload = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      nextPayload.word || existing.word,
      nextPayload.context || existing.context,
      JSON.stringify(nextPayload),
      req.params.id
    );

    ok(res, serializeDraft(db.prepare('SELECT * FROM vocab_drafts WHERE id = ?').get(req.params.id)));
  });

  app.delete('/api/vocab/drafts/:id', (req, res) => {
    const info = db.prepare('DELETE FROM vocab_drafts WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Draft not found', 404);
    ok(res, { deleted: Number(req.params.id) });
  });

  app.post('/api/vocab/drafts/:id/confirm', (req, res) => {
    const existing = db.prepare('SELECT * FROM vocab_drafts WHERE id = ?').get(req.params.id);
    if (!existing) return err(res, 'Draft not found', 404);

    const nextPayload = buildWordInsertPayload(existing, req.body);

    db.prepare(
      `UPDATE vocab_drafts
       SET status = 'confirmed', draft_payload = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(JSON.stringify(nextPayload), req.params.id);

    const row = insertConfirmedWord(db, nextPayload, nextPayload.tags || req.body.tags || []);
    ok(res, serializeWord(row));
  });

  app.post('/api/vocab/drafts/confirm', async (req, res) => {
    const draftIds = Array.isArray(req.body?.draft_ids) ? req.body.draft_ids : [];
    if (!draftIds.length) return err(res, 'draft_ids is required');

    const drafts = draftIds
      .map((id) => db.prepare('SELECT * FROM vocab_drafts WHERE id = ?').get(id))
      .filter(Boolean);

    if (drafts.length !== draftIds.length) {
      return err(res, 'One or more drafts were not found', 404);
    }

    const word = drafts[0].word;
    let pronunciationLookup = null;
    try {
      pronunciationLookup = normalizePronunciationLookupResult(
        await lookupPronunciation({ word, drafts })
      );
    } catch {
      pronunciationLookup = [];
    }

    const words = [];

    for (const draft of drafts) {
      const payload = buildWordInsertPayload(draft, req.body);
      const selectedPronunciation = choosePronunciationForPos(
        pronunciationLookup,
        payload.part_of_speech
      );
      const pronunciationRecord = selectedPronunciation
        ? upsertPronunciation(db, {
            word: payload.word,
            part_of_speech: selectedPronunciation.part_of_speech || payload.part_of_speech || '',
            phonetic_text: selectedPronunciation.phonetic_text || '',
            audio_url: selectedPronunciation.audio_url || '',
          })
        : null;

      words.push(
        serializeWord(
          insertConfirmedWord(
            db,
            payload,
            payload.tags || req.body.tags || [],
            pronunciationRecord?.id || null
          )
        )
      );

      db.prepare('DELETE FROM vocab_drafts WHERE id = ?').run(draft.id);
    }

    ok(res, { words });
  });

  // ============================================================
  // WORDS
  // ============================================================

  // GET all words (optional ?tag=pronunciation filter)
  app.get('/api/words', (req, res) => {
    const { tag } = req.query;
    let rows;
    if (tag && tag !== 'all') {
      // tags stored as JSON array string — filter in JS
      rows = selectWordsWithPronunciations(db, 'ORDER BY words.id DESC')
                .filter(w => {
                  try { return JSON.parse(w.tags || '[]').includes(tag); }
                  catch { return false; }
                });
    } else {
      rows = selectWordsWithPronunciations(db, 'ORDER BY words.id DESC');
    }
    ok(res, rows.map(serializeWord));
  });

  // POST add a word
  app.post('/api/words', (req, res) => {
    const { word, pos, hint, def, ex, tags } = req.body;
    if (!word) return err(res, 'word is required');
    const stmt = db.prepare(
      'INSERT INTO words (word, pos, hint, def, ex, tags) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const info = stmt.run(word, pos || '', hint || '', def || '', ex || '', JSON.stringify(tags || []));
    const row = db.prepare('SELECT * FROM words WHERE id = ?').get(info.lastInsertRowid);
    ok(res, serializeWord(row));
  });

  // PUT update a word (tags, definition, etc.)
  app.put('/api/words/:id', (req, res) => {
    const { id } = req.params;
    const { word, pos, hint, def, ex, tags } = req.body;
    const existing = db.prepare('SELECT * FROM words WHERE id = ?').get(id);
    if (!existing) return err(res, 'Word not found', 404);

    db.prepare(
      'UPDATE words SET word=?, pos=?, hint=?, def=?, ex=?, tags=? WHERE id=?'
    ).run(
      word  ?? existing.word,
      pos   ?? existing.pos,
      hint  ?? existing.hint,
      def   ?? existing.def,
      ex    ?? existing.ex,
      tags !== undefined ? JSON.stringify(tags) : existing.tags,
      id
    );
    ok(res, serializeWord(db.prepare('SELECT * FROM words WHERE id = ?').get(id)));
  });

  // DELETE a word
  app.delete('/api/words/:id', (req, res) => {
    const info = db.prepare('DELETE FROM words WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Word not found', 404);
    ok(res, { deleted: req.params.id });
  });

  // ============================================================
  // EXPRESSIONS (Listening)
  // ============================================================

  app.get('/api/expressions', (req, res) => {
    const { type } = req.query;
    let rows;
    if (type && type !== 'all') {
      rows = db.prepare('SELECT * FROM expressions WHERE type = ? ORDER BY id DESC').all(type);
    } else {
      rows = db.prepare('SELECT * FROM expressions ORDER BY id DESC').all();
    }
    ok(res, rows);
  });

  app.post('/api/expressions', (req, res) => {
    const { phrase, type, note, source } = req.body;
    if (!phrase) return err(res, 'phrase is required');
    const info = db.prepare(
      'INSERT INTO expressions (phrase, type, note, source) VALUES (?, ?, ?, ?)'
    ).run(phrase, type || '', note || '', source || '');
    ok(res, db.prepare('SELECT * FROM expressions WHERE id = ?').get(info.lastInsertRowid));
  });

  app.delete('/api/expressions/:id', (req, res) => {
    const info = db.prepare('DELETE FROM expressions WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Expression not found', 404);
    ok(res, { deleted: req.params.id });
  });

  // ============================================================
  // WRITING SUBMISSIONS
  // ============================================================

  app.get('/api/submissions', (req, res) => {
    const rows = db.prepare('SELECT * FROM submissions ORDER BY id DESC').all();
    // Parse scores JSON for each row
    ok(res, rows.map(r => ({ ...r, scores: JSON.parse(r.scores || 'null') })));
  });

  app.post('/api/submissions', (req, res) => {
    const { task, topic, essay, scores } = req.body;
    if (!essay) return err(res, 'essay is required');
    const info = db.prepare(
      'INSERT INTO submissions (task, topic, essay, scores) VALUES (?, ?, ?, ?)'
    ).run(task || 2, topic || '', essay, JSON.stringify(scores || null));
    const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(info.lastInsertRowid);
    ok(res, { ...row, scores: JSON.parse(row.scores || 'null') });
  });

  app.put('/api/submissions/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM submissions WHERE id = ?').get(req.params.id);
    if (!existing) return err(res, 'Submission not found', 404);

    const scores = req.body?.scores === undefined
      ? JSON.parse(existing.scores || 'null')
      : req.body.scores;

    db.prepare('UPDATE submissions SET scores = ? WHERE id = ?').run(
      JSON.stringify(scores || null),
      req.params.id
    );

    const row = db.prepare('SELECT * FROM submissions WHERE id = ?').get(req.params.id);
    ok(res, { ...row, scores: JSON.parse(row.scores || 'null') });
  });

  app.delete('/api/submissions/:id', (req, res) => {
    db.prepare('DELETE FROM writing_revisions WHERE submission_id = ?').run(req.params.id);
    const info = db.prepare('DELETE FROM submissions WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Submission not found', 404);
    ok(res, { deleted: req.params.id });
  });

  app.get('/api/submissions/:id/revisions', (req, res) => {
    const submission = db.prepare('SELECT id FROM submissions WHERE id = ?').get(req.params.id);
    if (!submission) return err(res, 'Submission not found', 404);

    const rows = db.prepare(
      `SELECT *
       FROM writing_revisions
       WHERE submission_id = ?
       ORDER BY start_offset ASC, id ASC`
    ).all(req.params.id);

    ok(res, rows.map(serializeWritingRevision));
  });

  app.post('/api/submissions/:id/revisions', (req, res) => {
    const submission = db.prepare('SELECT id, essay FROM submissions WHERE id = ?').get(req.params.id);
    if (!submission) return err(res, 'Submission not found', 404);

    const validation = validateWritingRevisionPayload(submission.essay || '', req.body || {});
    if (validation.error) return err(res, validation.error);
    const revision = validation.revision;

    if (findOverlappingWritingRevision(db, {
      submissionId: submission.id,
      startOffset: revision.startOffset,
      endOffset: revision.endOffset,
      revisionType: revision.revisionType,
    })) {
      return err(res, 'Writing revision range overlaps an existing text-changing revision');
    }

    const info = db.prepare(
      `INSERT INTO writing_revisions (
        submission_id, revision_type, selected_text, replacement_text, note,
        start_offset, end_offset, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(
      submission.id,
      revision.revisionType,
      revision.selectedText,
      revision.replacementText,
      revision.note,
      revision.startOffset,
      revision.endOffset
    );

    const row = db.prepare('SELECT * FROM writing_revisions WHERE id = ?').get(info.lastInsertRowid);
    ok(res, serializeWritingRevision(row));
  });

  app.put('/api/writing-revisions/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM writing_revisions WHERE id = ?').get(req.params.id);
    if (!existing) return err(res, 'Writing revision not found', 404);

    const replacementText = req.body?.replacement_text === undefined
      ? existing.replacement_text || ''
      : normalizeOptionalText(req.body?.replacement_text);
    const note = req.body?.note === undefined
      ? existing.note || ''
      : normalizeOptionalText(req.body?.note);

    if (existing.revision_type === 'replace' || existing.revision_type === 'insert') {
      if (!replacementText) return err(res, 'replacement_text is required for this writing revision');
    }
    if (existing.revision_type === 'comment' && !note) {
      return err(res, 'note is required for comment revisions');
    }

    db.prepare(
      `UPDATE writing_revisions
       SET replacement_text = ?, note = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(replacementText, note, req.params.id);

    const row = db.prepare('SELECT * FROM writing_revisions WHERE id = ?').get(req.params.id);
    ok(res, serializeWritingRevision(row));
  });

  app.delete('/api/writing-revisions/:id', (req, res) => {
    const info = db.prepare('DELETE FROM writing_revisions WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Writing revision not found', 404);
    ok(res, { deleted: Number(req.params.id) });
  });

  // ============================================================
  // READING MATERIALS
  // ============================================================

  app.get('/api/materials', (req, res) => {
    // Don't return full content in list — just metadata
    const rows = db.prepare('SELECT id, name, size, added FROM materials ORDER BY id DESC').all();
    ok(res, rows);
  });

  app.get('/api/materials/:id', (req, res) => {
    const row = db.prepare('SELECT * FROM materials WHERE id = ?').get(req.params.id);
    if (!row) return err(res, 'Material not found', 404);
    ok(res, row);
  });

  app.post('/api/materials', (req, res) => {
    const { name, content } = req.body;
    if (!name || !content) return err(res, 'name and content are required');
    const info = db.prepare(
      'INSERT INTO materials (name, content, size) VALUES (?, ?, ?)'
    ).run(name, content, content.length);
    const row = db.prepare('SELECT id, name, size, added FROM materials WHERE id = ?').get(info.lastInsertRowid);
    ok(res, row);
  });

  app.delete('/api/materials/:id', (req, res) => {
    const deleted = deleteMaterialTransaction(req.params.id);
    if (!deleted) return err(res, 'Material not found', 404);
    ok(res, { deleted: req.params.id });
  });

  app.get('/api/materials/:id/annotations', (req, res) => {
    const material = db.prepare('SELECT id, content FROM materials WHERE id = ?').get(req.params.id);
    if (!material) return err(res, 'Material not found', 404);

    const rows = db.prepare(
      `SELECT *
       FROM annotations
       WHERE material_id = ?
       ORDER BY start_offset ASC, id ASC`
    ).all(req.params.id);

    ok(res, rows.map(serializeAnnotation));
  });

  app.post('/api/materials/:id/annotations', (req, res) => {
    const material = db.prepare('SELECT id, content FROM materials WHERE id = ?').get(req.params.id);
    if (!material) return err(res, 'Material not found', 404);

    const selectedText = String(req.body?.selected_text || '');
    const startOffset = parseIntegerField(req.body?.start_offset);
    const endOffset = parseIntegerField(req.body?.end_offset);
    const note = normalizeAnnotationNote(req.body?.note);

    const validationError = validateAnnotationSelection(
      material.content || '',
      selectedText,
      startOffset,
      endOffset
    );
    if (validationError) return err(res, validationError);
    if (!note) return err(res, 'note is required');

    if (findOverlappingAnnotation(db, { materialId: material.id, startOffset, endOffset })) {
      return err(res, 'Annotation range overlaps an existing annotation');
    }

    const info = db.prepare(
      `INSERT INTO annotations (
        material_id, selected_text, start_offset, end_offset, note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(material.id, selectedText, startOffset, endOffset, note);

    const row = db.prepare('SELECT * FROM annotations WHERE id = ?').get(info.lastInsertRowid);
    ok(res, serializeAnnotation(row));
  });

  app.put('/api/annotations/:id', (req, res) => {
    const existing = db.prepare('SELECT * FROM annotations WHERE id = ?').get(req.params.id);
    if (!existing) return err(res, 'Annotation not found', 404);

    const note = normalizeAnnotationNote(req.body?.note);
    if (!note) return err(res, 'note is required');

    db.prepare(
      `UPDATE annotations
       SET note = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(note, req.params.id);

    ok(res, serializeAnnotation(db.prepare('SELECT * FROM annotations WHERE id = ?').get(req.params.id)));
  });

  app.delete('/api/annotations/:id', (req, res) => {
    const info = db.prepare('DELETE FROM annotations WHERE id = ?').run(req.params.id);
    if (info.changes === 0) return err(res, 'Annotation not found', 404);
    ok(res, { deleted: Number(req.params.id) });
  });

  app.closeDb = () => db.close();
  return app;
}

// ── Start ────────────────────────────────────────────────────
if (require.main === module) {
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`\n✅ Shuck server running at http://localhost:${PORT}`);
    console.log(`   Database: shuck.db`);
    console.log(`   Press Ctrl+C to stop\n`);
  });
}

module.exports = { createApp };
