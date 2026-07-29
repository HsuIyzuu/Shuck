import {
  VocabularyCursorError,
  VocabularyQueryError,
  decodeCursor,
  encodeCursor,
  normalizeLimit,
  normalizeVocabularyQuery,
  queryFingerprint,
} from "./vocabulary-query.js";

function json(data, status = 200) {
  return Response.json(data, { status });
}

function ok(data) {
  return json({ ok: true, data });
}

function error(message, status = 400) {
  return json({ ok: false, error: message }, status);
}

function safeJsonParse(value, fallback) {
  try {
    return value ? JSON.parse(value) : fallback;
  } catch {
    return fallback;
  }
}

const VOCABULARY_LIST_FIELDS = [
  "tags",
  "collocations",
  "synonyms",
  "sentence_pattern",
];

function normalizeStringArray(value) {
  const parsed = Array.isArray(value) ? value : safeJsonParse(value, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => typeof item === "string")
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateExplicitStringArrays(payload = {}) {
  const normalized = {};
  for (const field of VOCABULARY_LIST_FIELDS) {
    if (payload[field] === undefined) continue;
    if (
      !Array.isArray(payload[field])
      || payload[field].some((item) => typeof item !== "string")
    ) {
      return { error: `${field} must be an array of strings` };
    }
    normalized[field] = normalizeStringArray(payload[field]);
  }
  return { normalized };
}

function normalizeLevelForWrite(value, defaultLevel) {
  if (value === undefined && defaultLevel) {
    return defaultLevel;
  }
  if (typeof value !== "string") return null;
  const level = String(value).trim().toUpperCase();
  return ["A", "B", "C"].includes(level) ? level : null;
}

function serializeWord(row) {
  const { cursor_normalized_word: _cursorNormalizedWord, ...serializedRow } = row;
  const tags = normalizeStringArray(row.tags);
  const pronunciation =
    row.audio_url || row.phonetic_text || row.pronunciation_audio_url || row.pronunciation_phonetic_text
      ? {
          id: row.pronunciation_id ?? row.pronunciation_asset_id ?? null,
          part_of_speech: row.pronunciation_part_of_speech || "",
          phonetic_text: row.phonetic_text || row.pronunciation_phonetic_text || "",
          audio_url: row.audio_url || row.pronunciation_audio_url || "",
        }
      : null;

  return {
    ...serializedRow,
    pos: row.pos || row.part_of_speech || "",
    hint: row.hint || row.chinese_meaning || "",
    def: row.def || row.english_definition || "",
    ex: row.ex || row.example_sentence || "",
    part_of_speech: row.part_of_speech || row.pos || "",
    ielts_usage: row.ielts_usage || "",
    register: row.register || "",
    chinese_meaning: row.chinese_meaning || row.hint || "",
    english_definition: row.english_definition || row.def || "",
    example_sentence: row.example_sentence || row.ex || "",
    collocations: normalizeStringArray(row.collocations),
    synonyms: normalizeStringArray(row.synonyms),
    notes: row.notes || "",
    source: row.source || "",
    level: normalizeLevelForWrite(row.level) || "C",
    topic: row.topic || "",
    sentence_pattern: normalizeStringArray(row.sentence_pattern),
    learning_action: row.learning_action || "",
    source_key: row.source_key || null,
    pronunciation,
    tags,
    updated_at: row.updated_at || row.added || null,
  };
}

async function all(db, sql, ...args) {
  const result = await db.prepare(sql).bind(...args).all();
  return result.results || [];
}

async function first(db, sql, ...args) {
  return db.prepare(sql).bind(...args).first();
}

async function run(db, sql, ...args) {
  return db.prepare(sql).bind(...args).run();
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

const WORD_SELECT = `
  SELECT words.*, lower(words.word) AS cursor_normalized_word,
         pronunciations.id AS pronunciation_asset_id,
         pronunciations.part_of_speech AS pronunciation_part_of_speech,
         pronunciations.phonetic_text AS pronunciation_phonetic_text,
         pronunciations.audio_url AS pronunciation_audio_url
  FROM words
  LEFT JOIN pronunciations ON pronunciations.id = words.pronunciation_id
`;

const VOCAB_DRAFT_FIELDS = [
  "word",
  "context",
  "part_of_speech",
  "ielts_usage",
  "register",
  "chinese_meaning",
  "english_definition",
  "example_sentence",
  "collocations",
  "synonyms",
  "notes",
  "tags",
  "level",
  "topic",
  "sentence_pattern",
  "learning_action",
];

function serializeDraft(row) {
  const payload = safeJsonParse(row.draft_payload, {});
  return {
    id: row.id,
    entry_group_id: row.entry_group_id || null,
    word: row.word,
    context: row.context || "",
    ...payload,
    collocations: normalizeStringArray(payload.collocations),
    synonyms: normalizeStringArray(payload.synonyms),
    tags: normalizeStringArray(payload.tags),
    sentence_pattern: normalizeStringArray(payload.sentence_pattern),
    status: row.status,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function pickDraftFields(payload = {}) {
  return Object.fromEntries(
    VOCAB_DRAFT_FIELDS
      .filter((field) => payload[field] !== undefined)
      .map((field) => [field, payload[field]]),
  );
}

function normalizeDraftCard(input = {}, fallback = {}) {
  const payload = pickDraftFields({ ...fallback, ...input });
  return {
    ...payload,
    collocations: normalizeStringArray(payload.collocations),
    synonyms: normalizeStringArray(payload.synonyms),
    tags: normalizeStringArray(payload.tags),
    sentence_pattern: normalizeStringArray(payload.sentence_pattern),
    level: normalizeLevelForWrite(payload.level, "C"),
  };
}

function normalizeRequestedWords(word, words) {
  if (Array.isArray(words)) {
    return words.map((item) => String(item || "").trim()).filter(Boolean);
  }
  return String(word || "")
    .split(/[\n,]+/g)
    .map((item) => item.trim())
    .filter(Boolean);
}

function validateSmartPastePayload(payload, entryWord) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return "Smart Paste payload must be a JSON object.";
  }
  if (String(payload.word || "").trim() !== entryWord) {
    return "Smart Paste payload word must match the entry bar word.";
  }
  if (!Array.isArray(payload.entries) || payload.entries.length === 0) {
    return "Smart Paste payload entries must be a non-empty array.";
  }
  return null;
}

function normalizeSmartPastePayloadGroups(payload, requestedWords) {
  if (!Array.isArray(payload)) {
    return { error: "Smart Paste payload must be a JSON array aligned with the requested words." };
  }
  const requestedSet = new Set(requestedWords);
  const grouped = new Map();
  for (const item of payload) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { error: "Smart Paste payload must contain JSON objects only." };
    }
    const itemWord = String(item.word || "").trim();
    if (!itemWord || !requestedSet.has(itemWord)) {
      return { error: "Smart Paste payload words must match the requested words." };
    }
    const current = grouped.get(itemWord) || {
      word: itemWord,
      part_of_speech: String(item.part_of_speech || "").trim(),
      entries: [],
    };
    if (!Array.isArray(item.entries)) {
      return { error: "Smart Paste payload entries must be a non-empty array." };
    }
    current.entries.push(...item.entries);
    grouped.set(itemWord, current);
  }
  const groups = requestedWords.map((word) => grouped.get(word)).filter(Boolean);
  return groups.length === requestedWords.length
    ? { groups }
    : { error: "Smart Paste payload must cover every requested word." };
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
    selected_text: row.selected_text || "",
    replacement_text: row.replacement_text || "",
    note: row.note || "",
    start_offset: row.start_offset,
    end_offset: row.end_offset,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function parseIntegerField(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}

function validateAnnotationSelection(content, selectedText, startOffset, endOffset) {
  if (!selectedText) return "selected_text is required";
  if (!Number.isInteger(startOffset) || !Number.isInteger(endOffset)) {
    return "start_offset and end_offset must be integers";
  }
  if (startOffset < 0 || endOffset > content.length || startOffset >= endOffset) {
    return "Annotation range is invalid";
  }
  if (content.slice(startOffset, endOffset) !== selectedText) {
    return "selected_text does not match the material content at the given offsets";
  }
  return null;
}

function validateWritingRevisionPayload(essay, payload) {
  const revisionType = String(payload?.revision_type || "").trim();
  const allowed = ["replace", "delete", "insert", "comment"];
  const startOffset = parseIntegerField(payload?.start_offset);
  const endOffset = parseIntegerField(payload?.end_offset);
  const selectedText = String(payload?.selected_text || "");
  const replacementText = String(payload?.replacement_text ?? "").trim();
  const note = String(payload?.note ?? "").trim();
  if (!allowed.includes(revisionType)) {
    return { error: "revision_type must be replace, delete, insert, or comment" };
  }
  if (!Number.isInteger(startOffset) || !Number.isInteger(endOffset)) {
    return { error: "start_offset and end_offset must be integers" };
  }
  if (startOffset < 0 || endOffset > essay.length || startOffset > endOffset) {
    return { error: "Revision range is invalid" };
  }
  if (revisionType === "insert") {
    if (startOffset !== endOffset) return { error: "insert revisions require a zero-width range" };
    if (!replacementText) return { error: "replacement_text is required for insert revisions" };
  } else {
    if (startOffset >= endOffset) return { error: `${revisionType} revisions require selected text` };
    if (!selectedText) return { error: "selected_text is required" };
    if (essay.slice(startOffset, endOffset) !== selectedText) {
      return { error: "selected_text does not match the submission essay at the given offsets" };
    }
  }
  if (revisionType === "replace" && !replacementText) {
    return { error: "replacement_text is required for replace revisions" };
  }
  if (revisionType === "comment" && !note) return { error: "note is required for comment revisions" };
  return { revision: { revisionType, selectedText, replacementText, note, startOffset, endOffset } };
}

function matchPath(path, pattern) {
  const match = path.match(pattern);
  return match ? match.slice(1) : null;
}

function lastRowId(result) {
  return result?.meta?.last_row_id ?? result?.meta?.lastRowId ?? null;
}

function changeCount(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0);
}

async function insertConfirmedWord(db, payload, tags, pronunciationId = null) {
  const level = normalizeLevelForWrite(payload.level, "C");
  const result = await run(
    db,
    `INSERT INTO words (
      word, pos, hint, def, ex, tags, part_of_speech, ielts_usage, register,
      chinese_meaning, english_definition, example_sentence, collocations,
      synonyms, notes, source, pronunciation_id, level, topic, sentence_pattern,
      learning_action, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`,
    payload.word,
    payload.part_of_speech || "",
    payload.chinese_meaning || "",
    payload.english_definition || "",
    payload.example_sentence || "",
    JSON.stringify(normalizeStringArray(tags)),
    payload.part_of_speech || "",
    payload.ielts_usage || "",
    payload.register || "",
    payload.chinese_meaning || "",
    payload.english_definition || "",
    payload.example_sentence || "",
    JSON.stringify(normalizeStringArray(payload.collocations)),
    JSON.stringify(normalizeStringArray(payload.synonyms)),
    payload.notes || "",
    payload.source || payload.context || "",
    pronunciationId,
    level,
    payload.topic || "",
    JSON.stringify(normalizeStringArray(payload.sentence_pattern)),
    payload.learning_action || "",
  );
  return first(db, `${WORD_SELECT} WHERE words.id = ?`, lastRowId(result));
}

export async function handleShuckApi(request, env) {
  if (!env?.DB) {
    return error("Database is unavailable", 503);
  }

  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();
  const db = env.DB;

  if (path === "/api/words/stats" && method === "GET") {
    const stats = await first(
      db,
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN upper(trim(COALESCE(level, ''))) = 'A' THEN 1 ELSE 0 END) AS level_a,
        SUM(CASE WHEN upper(trim(COALESCE(level, ''))) = 'B' THEN 1 ELSE 0 END) AS level_b,
        SUM(
          CASE
            WHEN upper(trim(COALESCE(level, ''))) NOT IN ('A', 'B') THEN 1
            ELSE 0
          END
        ) AS level_c,
        SUM(
          CASE WHEN EXISTS (
            SELECT 1
            FROM json_each(
              CASE
                WHEN json_valid(COALESCE(words.tags, '[]'))
                  AND json_type(COALESCE(words.tags, '[]')) = 'array'
                  THEN COALESCE(words.tags, '[]')
                ELSE '[]'
              END
            )
            WHERE json_each.value = 'mastered'
          ) THEN 1 ELSE 0 END
        ) AS mastered
       FROM words`,
    );
    return ok({
      total: stats?.total || 0,
      levels: {
        A: stats?.level_a || 0,
        B: stats?.level_b || 0,
        C: stats?.level_c || 0,
      },
      mastered: stats?.mastered || 0,
    });
  }

  if (path === "/api/words" && method === "GET") {
    const queryInput = {};
    for (const name of ["level", "mastered", "tag", "q", "limit", "cursor"]) {
      const values = url.searchParams.getAll(name);
      if (values.length === 1) queryInput[name] = values[0];
      if (values.length > 1) queryInput[name] = values;
    }
    let query;
    let limit;
    let fingerprint;
    let cursor = null;
    try {
      query = normalizeVocabularyQuery(queryInput);
      limit = normalizeLimit(queryInput.limit);
      fingerprint = await queryFingerprint(query);
      if (queryInput.cursor !== undefined) {
        cursor = decodeCursor(queryInput.cursor, fingerprint);
      }
    } catch (queryError) {
      if (
        queryError instanceof VocabularyQueryError
        || queryError instanceof VocabularyCursorError
      ) return error(queryError.message);
      throw queryError;
    }

    const where = [];
    const args = [];
    if (query.level) {
      where.push(`CASE
          WHEN upper(trim(COALESCE(words.level, ''))) IN ('A', 'B', 'C')
            THEN upper(trim(words.level))
          ELSE 'C'
        END = ?`);
      args.push(query.level);
    }
    const masteredSql = `EXISTS (
      SELECT 1
      FROM json_each(
        CASE
          WHEN json_valid(COALESCE(words.tags, '[]'))
            AND json_type(COALESCE(words.tags, '[]')) = 'array'
            THEN COALESCE(words.tags, '[]')
          ELSE '[]'
        END
      )
      WHERE json_each.value = 'mastered'
    )`;
    if (query.mastered === true) where.push(masteredSql);
    if (query.mastered === false) where.push(`NOT ${masteredSql}`);
    if (query.q) {
      where.push(`(
        lower(COALESCE(words.word, '')) LIKE ? OR
        lower(COALESCE(words.chinese_meaning, '')) LIKE ? OR
        lower(COALESCE(words.hint, '')) LIKE ? OR
        lower(COALESCE(words.english_definition, '')) LIKE ? OR
        lower(COALESCE(words.def, '')) LIKE ? OR
        lower(COALESCE(words.notes, '')) LIKE ? OR
        lower(COALESCE(words.topic, '')) LIKE ? OR
        lower(COALESCE(words.sentence_pattern, '')) LIKE ? OR
        lower(COALESCE(words.learning_action, '')) LIKE ? OR
        lower(COALESCE(words.collocations, '')) LIKE ? OR
        lower(COALESCE(words.synonyms, '')) LIKE ?
      )`);
      args.push(...Array(11).fill(`%${query.q}%`));
    }
    if (cursor) {
      where.push(`(
        lower(words.word) > ?
        OR (lower(words.word) = ? AND words.id > ?)
      )`);
      args.push(cursor.normalizedWord, cursor.normalizedWord, cursor.id);
    }
    const whereClause = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const rows = await all(
      db,
      `${WORD_SELECT} ${whereClause}
       ORDER BY lower(words.word) ASC, words.id ASC
       LIMIT ?`,
      ...args,
      limit + 1,
    );
    const hasMore = rows.length > limit;
    const pageRows = hasMore ? rows.slice(0, limit) : rows;
    const lastRow = pageRows.at(-1);
    const nextCursor = hasMore
      ? encodeCursor({
          normalizedWord: lastRow.cursor_normalized_word || lastRow.word.toLowerCase(),
          id: lastRow.id,
          fingerprint,
        })
      : null;
    return ok({ items: pageRows.map(serializeWord), next_cursor: nextCursor });
  }

  if (path === "/api/words" && method === "POST") {
    const body = await readBody(request);
    if (!body.word) return error("word is required");
    const listFields = validateExplicitStringArrays(body);
    if (listFields.error) return error(listFields.error);
    const level = normalizeLevelForWrite(body.level, "C");
    if (level === null) return error("level must be A, B, or C");
    const normalizedPos = body.part_of_speech ?? body.pos ?? "";
    const normalizedHint = body.chinese_meaning ?? body.hint ?? "";
    const normalizedDefinition = body.english_definition ?? body.def ?? "";
    const normalizedExample = body.example_sentence ?? body.ex ?? "";

    const result = await run(
      db,
      `INSERT INTO words (
        word, pos, hint, def, ex, tags, part_of_speech, ielts_usage, register,
        chinese_meaning, english_definition, example_sentence, collocations,
        synonyms, notes, source, level, topic, sentence_pattern, learning_action
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      body.word,
      normalizedPos,
      normalizedHint,
      normalizedDefinition,
      normalizedExample,
      JSON.stringify(listFields.normalized.tags || []),
      normalizedPos,
      body.ielts_usage || "",
      body.register || "",
      normalizedHint,
      normalizedDefinition,
      normalizedExample,
      JSON.stringify(listFields.normalized.collocations || []),
      JSON.stringify(listFields.normalized.synonyms || []),
      body.notes || "",
      body.source || "",
      level,
      body.topic || "",
      JSON.stringify(listFields.normalized.sentence_pattern || []),
      body.learning_action || "",
    );
    const row = await first(db, "SELECT * FROM words WHERE id = ?", result.meta?.last_row_id);
    return ok(serializeWord(row));
  }

  const wordMatch = matchPath(path, /^\/api\/words\/(\d+)$/);
  if (wordMatch && method === "PUT") {
    const [id] = wordMatch;
    const existing = await first(db, "SELECT * FROM words WHERE id = ?", id);
    if (!existing) return error("Word not found", 404);
    const body = await readBody(request);
    const listFields = validateExplicitStringArrays(body);
    if (listFields.error) return error(listFields.error);
    const level = body.level === undefined
      ? existing.level
      : normalizeLevelForWrite(body.level);
    if (body.level !== undefined && level === null) {
      return error("level must be A, B, or C");
    }
    const requestedPos = body.part_of_speech ?? body.pos;
    const requestedHint = body.chinese_meaning ?? body.hint;
    const requestedDefinition = body.english_definition ?? body.def;
    const requestedExample = body.example_sentence ?? body.ex;
    await run(
      db,
      `UPDATE words SET
        word=?, pos=?, hint=?, def=?, ex=?, tags=?, part_of_speech=?,
        ielts_usage=?, register=?, chinese_meaning=?, english_definition=?,
        example_sentence=?, collocations=?, synonyms=?, notes=?, source=?,
        level=?, topic=?, sentence_pattern=?, learning_action=?
       WHERE id=?`,
      body.word ?? existing.word,
      requestedPos ?? existing.pos,
      requestedHint ?? existing.hint,
      requestedDefinition ?? existing.def,
      requestedExample ?? existing.ex,
      body.tags !== undefined
        ? JSON.stringify(listFields.normalized.tags)
        : existing.tags,
      requestedPos ?? existing.part_of_speech,
      body.ielts_usage ?? existing.ielts_usage,
      body.register ?? existing.register,
      requestedHint ?? existing.chinese_meaning,
      requestedDefinition ?? existing.english_definition,
      requestedExample ?? existing.example_sentence,
      body.collocations !== undefined
        ? JSON.stringify(listFields.normalized.collocations)
        : existing.collocations,
      body.synonyms !== undefined
        ? JSON.stringify(listFields.normalized.synonyms)
        : existing.synonyms,
      body.notes ?? existing.notes,
      body.source ?? existing.source,
      level,
      body.topic ?? existing.topic,
      body.sentence_pattern !== undefined
        ? JSON.stringify(listFields.normalized.sentence_pattern)
        : existing.sentence_pattern,
      body.learning_action ?? existing.learning_action,
      id,
    );
    return ok(serializeWord(await first(db, "SELECT * FROM words WHERE id = ?", id)));
  }
  if (wordMatch && method === "DELETE") {
    const result = await run(db, "DELETE FROM words WHERE id = ?", wordMatch[0]);
    return changeCount(result)
      ? ok({ deleted: wordMatch[0] })
      : error("Word not found", 404);
  }

  if (path === "/api/expressions" && method === "GET") {
    const type = url.searchParams.get("type");
    const rows = type && type !== "all"
      ? await all(db, "SELECT * FROM expressions WHERE type = ? ORDER BY id DESC", type)
      : await all(db, "SELECT * FROM expressions ORDER BY id DESC");
    return ok(rows);
  }
  if (path === "/api/expressions" && method === "POST") {
    const body = await readBody(request);
    if (!body.phrase) return error("phrase is required");
    const result = await run(
      db,
      "INSERT INTO expressions (phrase, type, note, source) VALUES (?, ?, ?, ?)",
      body.phrase,
      body.type || "",
      body.note || "",
      body.source || "",
    );
    return ok(await first(db, "SELECT * FROM expressions WHERE id = ?", lastRowId(result)));
  }
  const expressionMatch = matchPath(path, /^\/api\/expressions\/(\d+)$/);
  if (expressionMatch && method === "DELETE") {
    const result = await run(db, "DELETE FROM expressions WHERE id = ?", expressionMatch[0]);
    return changeCount(result)
      ? ok({ deleted: expressionMatch[0] })
      : error("Expression not found", 404);
  }

  if (path === "/api/submissions" && method === "GET") {
    const rows = await all(db, "SELECT * FROM submissions ORDER BY id DESC");
    return ok(rows.map((row) => ({ ...row, scores: safeJsonParse(row.scores, null) })));
  }
  if (path === "/api/submissions" && method === "POST") {
    const body = await readBody(request);
    if (!body.essay) return error("essay is required");
    const result = await run(
      db,
      "INSERT INTO submissions (task, topic, essay, scores) VALUES (?, ?, ?, ?)",
      body.task || 2,
      body.topic || "",
      body.essay,
      JSON.stringify(body.scores || null),
    );
    const row = await first(db, "SELECT * FROM submissions WHERE id = ?", lastRowId(result));
    return ok({ ...row, scores: safeJsonParse(row.scores, null) });
  }

  const submissionMatch = matchPath(path, /^\/api\/submissions\/(\d+)$/);
  if (submissionMatch && method === "PUT") {
    const [id] = submissionMatch;
    const existing = await first(db, "SELECT * FROM submissions WHERE id = ?", id);
    if (!existing) return error("Submission not found", 404);
    const body = await readBody(request);
    const scores = body.scores === undefined ? safeJsonParse(existing.scores, null) : body.scores;
    await run(db, "UPDATE submissions SET scores = ? WHERE id = ?", JSON.stringify(scores || null), id);
    const row = await first(db, "SELECT * FROM submissions WHERE id = ?", id);
    return ok({ ...row, scores: safeJsonParse(row.scores, null) });
  }
  if (submissionMatch && method === "DELETE") {
    const [id] = submissionMatch;
    await run(db, "DELETE FROM writing_revisions WHERE submission_id = ?", id);
    const result = await run(db, "DELETE FROM submissions WHERE id = ?", id);
    return changeCount(result) ? ok({ deleted: id }) : error("Submission not found", 404);
  }

  const revisionListMatch = matchPath(path, /^\/api\/submissions\/(\d+)\/revisions$/);
  if (revisionListMatch && method === "GET") {
    const [submissionId] = revisionListMatch;
    if (!await first(db, "SELECT id FROM submissions WHERE id = ?", submissionId)) {
      return error("Submission not found", 404);
    }
    const rows = await all(
      db,
      "SELECT * FROM writing_revisions WHERE submission_id = ? ORDER BY start_offset ASC, id ASC",
      submissionId,
    );
    return ok(rows.map(serializeWritingRevision));
  }
  if (revisionListMatch && method === "POST") {
    const [submissionId] = revisionListMatch;
    const submission = await first(db, "SELECT id, essay FROM submissions WHERE id = ?", submissionId);
    if (!submission) return error("Submission not found", 404);
    const body = await readBody(request);
    const validation = validateWritingRevisionPayload(submission.essay || "", body);
    if (validation.error) return error(validation.error);
    const revision = validation.revision;
    if (["replace", "delete", "insert"].includes(revision.revisionType)) {
      const existing = await all(
        db,
        `SELECT id, start_offset, end_offset FROM writing_revisions
         WHERE submission_id = ? AND revision_type IN ('replace', 'delete', 'insert')`,
        submissionId,
      );
      const overlap = existing.some((row) => {
        if (revision.startOffset === revision.endOffset || row.start_offset === row.end_offset) {
          return revision.startOffset === row.start_offset;
        }
        return revision.startOffset < row.end_offset && revision.endOffset > row.start_offset;
      });
      if (overlap) return error("Writing revision range overlaps an existing text-changing revision");
    }
    const result = await run(
      db,
      `INSERT INTO writing_revisions (
        submission_id, revision_type, selected_text, replacement_text, note,
        start_offset, end_offset, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      submission.id,
      revision.revisionType,
      revision.selectedText,
      revision.replacementText,
      revision.note,
      revision.startOffset,
      revision.endOffset,
    );
    return ok(serializeWritingRevision(
      await first(db, "SELECT * FROM writing_revisions WHERE id = ?", lastRowId(result)),
    ));
  }

  const writingRevisionMatch = matchPath(path, /^\/api\/writing-revisions\/(\d+)$/);
  if (writingRevisionMatch && method === "PUT") {
    const [id] = writingRevisionMatch;
    const existing = await first(db, "SELECT * FROM writing_revisions WHERE id = ?", id);
    if (!existing) return error("Writing revision not found", 404);
    const body = await readBody(request);
    const replacementText = body.replacement_text === undefined
      ? existing.replacement_text || ""
      : String(body.replacement_text || "").trim();
    const note = body.note === undefined ? existing.note || "" : String(body.note || "").trim();
    if (["replace", "insert"].includes(existing.revision_type) && !replacementText) {
      return error("replacement_text is required for this writing revision");
    }
    if (existing.revision_type === "comment" && !note) {
      return error("note is required for comment revisions");
    }
    await run(
      db,
      "UPDATE writing_revisions SET replacement_text = ?, note = ?, updated_at = datetime('now') WHERE id = ?",
      replacementText,
      note,
      id,
    );
    return ok(serializeWritingRevision(
      await first(db, "SELECT * FROM writing_revisions WHERE id = ?", id),
    ));
  }
  if (writingRevisionMatch && method === "DELETE") {
    const result = await run(db, "DELETE FROM writing_revisions WHERE id = ?", writingRevisionMatch[0]);
    return changeCount(result)
      ? ok({ deleted: Number(writingRevisionMatch[0]) })
      : error("Writing revision not found", 404);
  }

  if (path === "/api/materials" && method === "GET") {
    return ok(await all(db, "SELECT id, name, size, added FROM materials ORDER BY id DESC"));
  }
  if (path === "/api/materials" && method === "POST") {
    const body = await readBody(request);
    if (!body.name || !body.content) return error("name and content are required");
    const result = await run(
      db,
      "INSERT INTO materials (name, content, size) VALUES (?, ?, ?)",
      body.name,
      body.content,
      body.content.length,
    );
    return ok(await first(
      db,
      "SELECT id, name, size, added FROM materials WHERE id = ?",
      lastRowId(result),
    ));
  }
  const materialMatch = matchPath(path, /^\/api\/materials\/(\d+)$/);
  if (materialMatch && method === "GET") {
    const row = await first(db, "SELECT * FROM materials WHERE id = ?", materialMatch[0]);
    return row ? ok(row) : error("Material not found", 404);
  }
  if (materialMatch && method === "DELETE") {
    const [id] = materialMatch;
    const material = await first(db, "SELECT id FROM materials WHERE id = ?", id);
    if (!material) return error("Material not found", 404);
    await run(db, "DELETE FROM annotations WHERE material_id = ?", id);
    await run(db, "DELETE FROM materials WHERE id = ?", id);
    return ok({ deleted: id });
  }

  const annotationListMatch = matchPath(path, /^\/api\/materials\/(\d+)\/annotations$/);
  if (annotationListMatch && method === "GET") {
    const [materialId] = annotationListMatch;
    if (!await first(db, "SELECT id FROM materials WHERE id = ?", materialId)) {
      return error("Material not found", 404);
    }
    const rows = await all(
      db,
      "SELECT * FROM annotations WHERE material_id = ? ORDER BY start_offset ASC, id ASC",
      materialId,
    );
    return ok(rows.map(serializeAnnotation));
  }
  if (annotationListMatch && method === "POST") {
    const [materialId] = annotationListMatch;
    const material = await first(db, "SELECT id, content FROM materials WHERE id = ?", materialId);
    if (!material) return error("Material not found", 404);
    const body = await readBody(request);
    const selectedText = String(body.selected_text || "");
    const startOffset = parseIntegerField(body.start_offset);
    const endOffset = parseIntegerField(body.end_offset);
    const note = String(body.note ?? "").trim();
    const validationError = validateAnnotationSelection(
      material.content || "",
      selectedText,
      startOffset,
      endOffset,
    );
    if (validationError) return error(validationError);
    if (!note) return error("note is required");
    const overlap = await first(
      db,
      `SELECT id FROM annotations
       WHERE material_id = ? AND NOT (end_offset <= ? OR start_offset >= ?) LIMIT 1`,
      materialId,
      startOffset,
      endOffset,
    );
    if (overlap) return error("Annotation range overlaps an existing annotation");
    const result = await run(
      db,
      `INSERT INTO annotations (
        material_id, selected_text, start_offset, end_offset, note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      materialId,
      selectedText,
      startOffset,
      endOffset,
      note,
    );
    return ok(serializeAnnotation(
      await first(db, "SELECT * FROM annotations WHERE id = ?", lastRowId(result)),
    ));
  }

  const annotationMatch = matchPath(path, /^\/api\/annotations\/(\d+)$/);
  if (annotationMatch && method === "PUT") {
    const [id] = annotationMatch;
    if (!await first(db, "SELECT id FROM annotations WHERE id = ?", id)) {
      return error("Annotation not found", 404);
    }
    const body = await readBody(request);
    const note = String(body.note ?? "").trim();
    if (!note) return error("note is required");
    await run(db, "UPDATE annotations SET note = ?, updated_at = datetime('now') WHERE id = ?", note, id);
    return ok(serializeAnnotation(await first(db, "SELECT * FROM annotations WHERE id = ?", id)));
  }
  if (annotationMatch && method === "DELETE") {
    const result = await run(db, "DELETE FROM annotations WHERE id = ?", annotationMatch[0]);
    return changeCount(result)
      ? ok({ deleted: Number(annotationMatch[0]) })
      : error("Annotation not found", 404);
  }

  if (path === "/api/vocab/drafts/generate" && method === "POST") {
    const body = await readBody(request);
    const requestedWords = normalizeRequestedWords(body.word, body.words);
    if (!requestedWords.length) return error("word is required");
    const normalizedPos = String(body.part_of_speech || "").trim();
    if (body.mode === "manual_add" && !normalizedPos) return error("part_of_speech is required");
    if (!["smart_paste", "manual_add"].includes(body.mode)) {
      return error("mode must be smart_paste or manual_add");
    }
    if (body.mode === "manual_add" && (!body.manual_entry || typeof body.manual_entry !== "object")) {
      return error("Manual Add payload is required.");
    }
    let smartGroups = [];
    if (body.mode === "smart_paste") {
      if (requestedWords.length > 1) {
        const normalized = normalizeSmartPastePayloadGroups(body.smart_paste_payload, requestedWords);
        if (normalized.error) return error(normalized.error);
        smartGroups = normalized.groups;
      } else {
        const smartError = validateSmartPastePayload(body.smart_paste_payload, requestedWords[0]);
        if (smartError) return error(smartError);
        smartGroups = [body.smart_paste_payload];
      }
    }
    const levelInputs = body.mode === "smart_paste"
      ? smartGroups.flatMap((payload) => payload.entries.map((entry) => entry.level))
      : [body.manual_entry.level];
    if (levelInputs.some((level) => normalizeLevelForWrite(level, "C") === null)) {
      return error("level must be A, B, or C");
    }
    const draftInputs = body.mode === "smart_paste"
      ? smartGroups.flatMap((payload) => payload.entries)
      : [body.manual_entry];
    for (const draftInput of draftInputs) {
      const listFields = validateExplicitStringArrays(draftInput);
      if (listFields.error) return error(listFields.error);
    }
    const groups = [];
    for (const [index, word] of requestedWords.entries()) {
      const cardsToPersist = body.mode === "smart_paste"
        ? smartGroups[index].entries.map((entry) => normalizeDraftCard(entry, {
            word,
            context: String(body.context || "").trim(),
            part_of_speech: entry.part_of_speech || normalizedPos,
          }))
        : [normalizeDraftCard(body.manual_entry, {
            word,
            context: String(body.context || "").trim(),
            part_of_speech: body.manual_entry.part_of_speech || normalizedPos,
          })];
      const entryGroupId = crypto.randomUUID();
      const cards = [];
      for (const card of cardsToPersist) {
        const result = await run(
          db,
          `INSERT INTO vocab_drafts (entry_group_id, word, context, draft_payload, status)
           VALUES (?, ?, ?, ?, 'pending')`,
          entryGroupId,
          card.word || word,
          card.context || "",
          JSON.stringify(card),
        );
        cards.push(serializeDraft(
          await first(db, "SELECT * FROM vocab_drafts WHERE id = ?", lastRowId(result)),
        ));
      }
      const candidates = (await all(db, `${WORD_SELECT} WHERE lower(words.word) = lower(?) ORDER BY words.id DESC`, word))
        .map(serializeWord)
        .map((candidate) => ({
          id: candidate.id,
          word: candidate.word,
          part_of_speech: candidate.part_of_speech,
          english_definition: candidate.english_definition,
          chinese_meaning: candidate.chinese_meaning,
          tags: candidate.tags,
          pronunciation: candidate.pronunciation,
          match_type:
            candidate.part_of_speech.toLowerCase() === normalizedPos.toLowerCase() ? "duplicate" : "related",
        }));
      groups.push({
        entry_group_id: entryGroupId,
        word,
        part_of_speech: normalizedPos,
        cards,
        duplicate_candidates: candidates,
      });
    }
    return ok(groups.length === 1 ? groups[0] : { groups });
  }

  const draftMatch = matchPath(path, /^\/api\/vocab\/drafts\/(\d+)$/);
  if (draftMatch && method === "PUT") {
    const [id] = draftMatch;
    const existing = await first(db, "SELECT * FROM vocab_drafts WHERE id = ?", id);
    if (!existing) return error("Draft not found", 404);
    const body = await readBody(request);
    const listFields = validateExplicitStringArrays(body);
    if (listFields.error) return error(listFields.error);
    const level = body.level === undefined
      ? undefined
      : normalizeLevelForWrite(body.level);
    if (body.level !== undefined && level === null) {
      return error("level must be A, B, or C");
    }
    const current = safeJsonParse(existing.draft_payload, {});
    const next = {
      ...current,
      ...pickDraftFields(body),
      ...(level === undefined ? {} : { level }),
      ...listFields.normalized,
    };
    if (body.collocations === undefined) next.collocations = current.collocations || [];
    if (body.synonyms === undefined) next.synonyms = current.synonyms || [];
    for (const field of VOCABULARY_LIST_FIELDS) {
      next[field] = normalizeStringArray(next[field]);
    }
    await run(
      db,
      `UPDATE vocab_drafts
       SET word = ?, context = ?, draft_payload = ?, updated_at = datetime('now')
       WHERE id = ?`,
      next.word || existing.word,
      next.context || existing.context,
      JSON.stringify(next),
      id,
    );
    return ok(serializeDraft(await first(db, "SELECT * FROM vocab_drafts WHERE id = ?", id)));
  }
  if (draftMatch && method === "DELETE") {
    const result = await run(db, "DELETE FROM vocab_drafts WHERE id = ?", draftMatch[0]);
    return changeCount(result)
      ? ok({ deleted: Number(draftMatch[0]) })
      : error("Draft not found", 404);
  }

  const draftConfirmMatch = matchPath(path, /^\/api\/vocab\/drafts\/(\d+)\/confirm$/);
  if (draftConfirmMatch && method === "POST") {
    const [id] = draftConfirmMatch;
    const existing = await first(db, "SELECT * FROM vocab_drafts WHERE id = ?", id);
    if (!existing) return error("Draft not found", 404);
    const body = await readBody(request);
    const listFields = validateExplicitStringArrays(body);
    if (listFields.error) return error(listFields.error);
    const current = safeJsonParse(existing.draft_payload, {});
    const payload = {
      ...current,
      ...pickDraftFields(body),
      ...listFields.normalized,
      word: current.word || existing.word,
      context: current.context || existing.context || "",
    };
    for (const field of VOCABULARY_LIST_FIELDS) {
      payload[field] = normalizeStringArray(payload[field]);
    }
    const level = normalizeLevelForWrite(payload.level, "C");
    if (level === null) return error("level must be A, B, or C");
    payload.level = level;
    await run(
      db,
      "UPDATE vocab_drafts SET status = 'confirmed', draft_payload = ?, updated_at = datetime('now') WHERE id = ?",
      JSON.stringify(payload),
      id,
    );
    return ok(serializeWord(await insertConfirmedWord(db, payload, payload.tags || body.tags || [])));
  }

  if (path === "/api/vocab/drafts/confirm" && method === "POST") {
    const body = await readBody(request);
    const listFields = validateExplicitStringArrays(body);
    if (listFields.error) return error(listFields.error);
    const draftIds = Array.isArray(body.draft_ids) ? body.draft_ids : [];
    if (!draftIds.length) return error("draft_ids is required");
    const drafts = [];
    for (const id of draftIds) {
      const draft = await first(db, "SELECT * FROM vocab_drafts WHERE id = ?", id);
      if (draft) drafts.push(draft);
    }
    if (drafts.length !== draftIds.length) return error("One or more drafts were not found", 404);
    const payloads = drafts.map((draft) => {
      const current = safeJsonParse(draft.draft_payload, {});
      return {
        ...current,
        ...pickDraftFields(body),
        ...listFields.normalized,
        word: current.word || draft.word,
        context: current.context || draft.context || "",
      };
    });
    for (const payload of payloads) {
      for (const field of VOCABULARY_LIST_FIELDS) {
        payload[field] = normalizeStringArray(payload[field]);
      }
      const level = normalizeLevelForWrite(payload.level, "C");
      if (level === null) return error("level must be A, B, or C");
      payload.level = level;
    }
    const words = [];
    for (const [index, draft] of drafts.entries()) {
      const payload = payloads[index];
      words.push(serializeWord(await insertConfirmedWord(db, payload, payload.tags || body.tags || [])));
      await run(db, "DELETE FROM vocab_drafts WHERE id = ?", draft.id);
    }
    return ok({ words });
  }

  return error("Not found", 404);
}
