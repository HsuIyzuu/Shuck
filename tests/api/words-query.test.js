const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { createTestServer } = require('../helpers/test-server');

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const body = await response.json();
  return { response, body };
}

async function createWord(baseUrl, payload) {
  return requestJson(baseUrl, '/api/words', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

test('word create serializes rich vocabulary fields and defaults omitted level to C', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await createWord(baseUrl, {
      word: 'Mitigate',
      pos: 'verb',
      hint: '减轻',
      def: 'Make something less severe.',
      tags: ['writing'],
      topic: 'environment',
      sentence_pattern: ['mitigate the impact of'],
      learning_action: 'Use in a Task 2 conclusion.',
      source_key: 'client-must-not-write-this',
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.level, 'C');
    assert.equal(body.data.topic, 'environment');
    assert.deepEqual(body.data.sentence_pattern, ['mitigate the impact of']);
    assert.equal(body.data.learning_action, 'Use in a Task 2 conclusion.');
    assert.equal(body.data.source_key, null);
    assert.deepEqual(body.data.tags, ['writing']);
  } finally {
    await close();
  }
});

test('word create normalizes valid levels and rejects invalid or null levels before writing', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const valid = await createWord(baseUrl, { word: 'Alpha', level: ' a ' });
    assert.equal(valid.response.status, 200);
    assert.equal(valid.body.data.level, 'A');

    for (const level of ['D', '', null]) {
      const invalid = await createWord(baseUrl, { word: `invalid-${String(level)}`, level });
      assert.equal(invalid.response.status, 400);
      assert.match(invalid.body.error, /level/i);
    }

    const db = new Database(dbPath, { readonly: true });
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM words').get().count, 1);
    db.close();
  } finally {
    await close();
  }
});

test('word update replaces level atomically and rejects invalid values without changing the row', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const created = await createWord(baseUrl, { word: 'Beta', level: 'B' });
    const id = created.body.data.id;

    const updated = await requestJson(baseUrl, `/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ level: 'a', topic: 'education' }),
    });
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.data.level, 'A');
    assert.equal(updated.body.data.topic, 'education');

    const invalid = await requestJson(baseUrl, `/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ level: null, topic: 'must-not-be-written' }),
    });
    assert.equal(invalid.response.status, 400);

    const listed = await requestJson(baseUrl, '/api/words');
    assert.equal(listed.body.data.items[0].level, 'A');
    assert.equal(listed.body.data.items[0].topic, 'education');
  } finally {
    await close();
  }
});

test('level-only word updates preserve unrelated legacy columns and read-only source keys', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const created = await createWord(baseUrl, { word: 'Legacy aliases', level: 'C' });
    const id = created.body.data.id;
    const db = new Database(dbPath);
    db.prepare(
      `UPDATE words
       SET pos = 'legacy-pos', part_of_speech = 'rich-pos',
           hint = 'legacy-hint', chinese_meaning = 'rich-meaning',
           source_key = 'imported:key'
       WHERE id = ?`
    ).run(id);
    db.close();

    const updated = await requestJson(baseUrl, `/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ level: 'A', source_key: 'client:key' }),
    });
    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.data.level, 'A');
    assert.equal(updated.body.data.source_key, 'imported:key');

    const verify = new Database(dbPath, { readonly: true });
    assert.deepEqual(
      verify.prepare(
        'SELECT pos, part_of_speech, hint, chinese_meaning, source_key FROM words WHERE id = ?'
      ).get(id),
      {
        pos: 'legacy-pos',
        part_of_speech: 'rich-pos',
        hint: 'legacy-hint',
        chinese_meaning: 'rich-meaning',
        source_key: 'imported:key',
      }
    );
    verify.close();
  } finally {
    await close();
  }
});

test('word editor updates explicit blanks while preserving fields omitted from its payload', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const created = await createWord(baseUrl, {
      word: 'Editable',
      level: 'B',
      part_of_speech: 'adjective',
      chinese_meaning: '可编辑的',
      english_definition: 'Able to be edited.',
      example_sentence: 'This record is editable.',
      register: 'neutral',
      sentence_pattern: ['be editable'],
      collocations: ['editable field'],
      synonyms: ['changeable'],
      notes: 'learner note',
      topic: 'technology',
      ielts_usage: 'Useful in writing.',
      learning_action: 'Write one sentence.',
      source: 'workbook',
    });
    const id = created.body.data.id;
    const db = new Database(dbPath);
    db.prepare('UPDATE words SET source_key = ? WHERE id = ?').run('imported:editable', id);
    db.close();

    const updated = await requestJson(baseUrl, `/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        word: 'Editable',
        part_of_speech: '',
        level: 'C',
        tags: ['mastered'],
        chinese_meaning: '',
        english_definition: '',
        example_sentence: '',
        register: '',
        sentence_pattern: [],
        collocations: [],
        synonyms: [],
        notes: '',
      }),
    });

    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.data.level, 'C');
    assert.equal(updated.body.data.part_of_speech, '');
    assert.equal(updated.body.data.chinese_meaning, '');
    assert.equal(updated.body.data.english_definition, '');
    assert.equal(updated.body.data.example_sentence, '');
    assert.equal(updated.body.data.register, '');
    assert.deepEqual(updated.body.data.sentence_pattern, []);
    assert.deepEqual(updated.body.data.collocations, []);
    assert.deepEqual(updated.body.data.synonyms, []);
    assert.equal(updated.body.data.notes, '');
    assert.deepEqual(updated.body.data.tags, ['mastered']);
    assert.equal(updated.body.data.topic, 'technology');
    assert.equal(updated.body.data.ielts_usage, 'Useful in writing.');
    assert.equal(updated.body.data.learning_action, 'Write one sentence.');
    assert.equal(updated.body.data.source, 'workbook');
    assert.equal(updated.body.data.source_key, 'imported:editable');
  } finally {
    await close();
  }
});

test('draft generation and confirmation preserve explicit level and default omitted level to C', async () => {
  const { baseUrl, close } = await createTestServer({
    lookupPronunciation: async () => ({ phonetics: [] }),
  });

  try {
    const explicitDraft = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'Gamma',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: {
          part_of_speech: 'noun',
          english_definition: 'The third letter.',
          level: ' b ',
        },
      }),
    });
    assert.equal(explicitDraft.response.status, 200);
    assert.equal(explicitDraft.body.data.cards[0].level, 'B');

    const confirmed = await requestJson(baseUrl, '/api/vocab/drafts/confirm', {
      method: 'POST',
      body: JSON.stringify({ draft_ids: [explicitDraft.body.data.cards[0].id] }),
    });
    assert.equal(confirmed.response.status, 200);
    assert.equal(confirmed.body.data.words[0].level, 'B');

    const defaultDraft = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'Delta',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: { part_of_speech: 'noun' },
      }),
    });
    assert.equal(defaultDraft.response.status, 200);
    assert.equal(defaultDraft.body.data.cards[0].level, 'C');

    const defaultConfirmed = await requestJson(
      baseUrl,
      `/api/vocab/drafts/${defaultDraft.body.data.cards[0].id}/confirm`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    assert.equal(defaultConfirmed.response.status, 200);
    assert.equal(defaultConfirmed.body.data.level, 'C');
  } finally {
    await close();
  }
});

test('draft writes and confirmation reject invalid or null levels before changing data', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    for (const level of ['D', null]) {
      const invalidDraft = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
        method: 'POST',
        body: JSON.stringify({
          word: `invalid-${String(level)}`,
          part_of_speech: 'noun',
          mode: 'manual_add',
          manual_entry: { part_of_speech: 'noun', level },
        }),
      });
      assert.equal(invalidDraft.response.status, 400);
      assert.match(invalidDraft.body.error, /level/i);
    }

    const draft = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({
        word: 'Epsilon',
        part_of_speech: 'noun',
        mode: 'manual_add',
        manual_entry: { part_of_speech: 'noun', level: 'A' },
      }),
    });
    const draftId = draft.body.data.cards[0].id;

    const invalidConfirm = await requestJson(baseUrl, `/api/vocab/drafts/${draftId}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ level: null }),
    });
    assert.equal(invalidConfirm.response.status, 400);

    const db = new Database(dbPath, { readonly: true });
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
    assert.equal(db.prepare('SELECT status FROM vocab_drafts WHERE id = ?').get(draftId).status, 'pending');
    db.close();
  } finally {
    await close();
  }
});

test('word listing combines normalized level, mastered, and search filters', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    await createWord(baseUrl, {
      word: 'Mitigate',
      level: 'A',
      topic: 'Climate change',
      tags: ['mastered', 'writing'],
    });
    await createWord(baseUrl, {
      word: 'Adapt',
      level: 'A',
      topic: 'Climate change',
      tags: ['writing'],
    });
    await createWord(baseUrl, {
      word: 'Glossary',
      level: 'B',
      notes: 'Climate change collection',
      tags: ['mastered'],
    });

    const mastered = await requestJson(
      baseUrl,
      '/api/words?level=a&mastered=true&q=%20%20CLIMATE%20%20%20change%20'
    );
    assert.equal(mastered.response.status, 200);
    assert.deepEqual(mastered.body.data.items.map((word) => word.word), ['Mitigate']);

    const learning = await requestJson(
      baseUrl,
      '/api/words?level=A&mastered=false&q=climate%20change'
    );
    assert.equal(learning.response.status, 200);
    assert.deepEqual(learning.body.data.items.map((word) => word.word), ['Adapt']);
  } finally {
    await close();
  }
});

test('word search covers legacy, rich, and JSON vocabulary fields case-insensitively', async () => {
  const { baseUrl, close } = await createTestServer();
  const cases = [
    ['word', { word: 'NeedleWord' }],
    ['chinese_meaning', { word: 'row-chinese', chinese_meaning: 'NeedleChinese' }],
    ['english_definition', { word: 'row-definition', english_definition: 'NeedleDefinition' }],
    ['notes', { word: 'row-notes', notes: 'NeedleNotes' }],
    ['topic', { word: 'row-topic', topic: 'NeedleTopic' }],
    ['sentence_pattern', { word: 'row-pattern', sentence_pattern: ['NeedlePattern'] }],
    ['learning_action', { word: 'row-action', learning_action: 'NeedleAction' }],
    ['collocations', { word: 'row-collocation', collocations: ['NeedleCollocation'] }],
    ['synonyms', { word: 'row-synonym', synonyms: ['NeedleSynonym'] }],
  ];

  try {
    for (const [, payload] of cases) {
      const created = await createWord(baseUrl, payload);
      assert.equal(created.response.status, 200);
    }

    for (const [field, payload] of cases) {
      const needle = Object.values(payload).flat().find((value) => /^Needle/.test(value));
      const result = await requestJson(baseUrl, `/api/words?q=${needle.toUpperCase()}`);
      assert.equal(result.response.status, 200, field);
      assert.deepEqual(result.body.data.items.map((word) => word.word), [payload.word], field);
    }
  } finally {
    await close();
  }
});

test('word search includes legacy hint and definition fallbacks shown by serialization', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const db = new Database(dbPath);
    db.prepare(
      `INSERT INTO words (word, hint, def, chinese_meaning, english_definition)
       VALUES (?, ?, ?, NULL, '')`
    ).run('Legacy searchable', 'NeedleLegacyHint', 'NeedleLegacyDefinition');
    db.close();

    for (const q of ['needlelegacyhint', 'NEEDLELEGACYDEFINITION']) {
      const result = await requestJson(baseUrl, `/api/words?q=${q}`);
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.body.data.items.map((word) => word.word), ['Legacy searchable']);
    }
  } finally {
    await close();
  }
});

test('word search independently matches distinct rich and legacy alias text', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const db = new Database(dbPath);
    db.prepare(
      `INSERT INTO words (word, hint, def, chinese_meaning, english_definition)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      'Mixed aliases',
      'NeedleLegacyHintOnly',
      'NeedleLegacyDefinitionOnly',
      'NeedleRichMeaningOnly',
      'NeedleRichDefinitionOnly'
    );
    db.close();

    for (const q of [
      'needlelegacyhintonly',
      'needlelegacydefinitiononly',
      'needlerichmeaningonly',
      'needlerichdefinitiononly',
    ]) {
      const result = await requestJson(baseUrl, `/api/words?q=${q}`);
      assert.equal(result.response.status, 200);
      assert.deepEqual(result.body.data.items.map((word) => word.word), ['Mixed aliases']);
    }
  } finally {
    await close();
  }
});

test('legacy tag query maps mastered and all while unsupported filters are rejected', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    await createWord(baseUrl, { word: 'Mastered', tags: ['mastered'] });
    await createWord(baseUrl, { word: 'Learning', tags: [] });

    const mastered = await requestJson(baseUrl, '/api/words?tag=mastered');
    assert.equal(mastered.response.status, 200);
    assert.deepEqual(mastered.body.data.items.map((word) => word.word), ['Mastered']);

    const all = await requestJson(baseUrl, '/api/words?tag=all');
    assert.equal(all.response.status, 200);
    assert.deepEqual(all.body.data.items.map((word) => word.word), ['Learning', 'Mastered']);

    for (const pathname of [
      '/api/words?level=D',
      '/api/words?mastered=yes',
      '/api/words?tag=writing',
    ]) {
      const invalid = await requestJson(baseUrl, pathname);
      assert.equal(invalid.response.status, 400, pathname);
    }
  } finally {
    await close();
  }
});

test('word listing enforces limit bounds and defaults to sixty rows', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    for (let index = 0; index < 61; index += 1) {
      const created = await createWord(baseUrl, { word: `word-${String(index).padStart(2, '0')}` });
      assert.equal(created.response.status, 200);
    }

    const defaultPage = await requestJson(baseUrl, '/api/words');
    assert.equal(defaultPage.response.status, 200);
    assert.equal(defaultPage.body.data.items.length, 60);
    assert.equal(typeof defaultPage.body.data.next_cursor, 'string');

    const maxPage = await requestJson(baseUrl, '/api/words?limit=100');
    assert.equal(maxPage.response.status, 200);
    assert.equal(maxPage.body.data.items.length, 61);
    assert.equal(maxPage.body.data.next_cursor, null);

    for (const limit of ['0', '-1', '101', '1.5', 'abc', '']) {
      const invalid = await requestJson(baseUrl, `/api/words?limit=${limit}`);
      assert.equal(invalid.response.status, 400, limit);
      assert.match(invalid.body.error, /limit/i);
    }
  } finally {
    await close();
  }
});

test('keyset cursors traverse duplicate normalized words without duplicates or skips', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const created = [];
    for (const word of ['Apple', 'apple', 'Banana', 'cherry', 'Date']) {
      created.push((await createWord(baseUrl, { word })).body.data);
    }

    const seen = [];
    let cursor = null;
    let pageCount = 0;
    do {
      const pathname = cursor
        ? `/api/words?limit=2&cursor=${encodeURIComponent(cursor)}`
        : '/api/words?limit=2';
      const page = await requestJson(baseUrl, pathname);
      assert.equal(page.response.status, 200);
      assert.ok(page.body.data.items.length <= 2);
      seen.push(...page.body.data.items.map((word) => word.id));
      cursor = page.body.data.next_cursor;
      pageCount += 1;
    } while (cursor);

    assert.deepEqual(seen, created.map((word) => word.id));
    assert.equal(new Set(seen).size, seen.length);
    assert.equal(pageCount, 3);
  } finally {
    await close();
  }
});

test('cursor fingerprints accept superficial query normalization and reject changed filters', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    await createWord(baseUrl, {
      word: 'Alpha one',
      level: 'A',
      topic: 'Climate change',
      tags: [],
    });
    await createWord(baseUrl, {
      word: 'Alpha two',
      level: 'A',
      topic: 'Climate change',
      tags: [],
    });

    const first = await requestJson(
      baseUrl,
      '/api/words?limit=1&level=A&mastered=false&q=climate%20change'
    );
    assert.equal(first.response.status, 200);
    const cursor = first.body.data.next_cursor;
    assert.equal(typeof cursor, 'string');

    const equivalent = await requestJson(
      baseUrl,
      `/api/words?limit=1&level=a&mastered=false&q=%20CLIMATE%20%20change%20&cursor=${encodeURIComponent(cursor)}`
    );
    assert.equal(equivalent.response.status, 200);
    assert.deepEqual(equivalent.body.data.items.map((word) => word.word), ['Alpha two']);
    assert.equal(equivalent.body.data.next_cursor, null);

    for (const query of [
      'level=B&mastered=false&q=climate%20change',
      'level=A&mastered=true&q=climate%20change',
      'level=A&mastered=false&q=climate',
    ]) {
      const changed = await requestJson(
        baseUrl,
        `/api/words?limit=1&${query}&cursor=${encodeURIComponent(cursor)}`
      );
      assert.equal(changed.response.status, 400, query);
      assert.match(changed.body.error, /cursor/i);
    }

    const malformed = await requestJson(baseUrl, '/api/words?cursor=not-a-cursor');
    assert.equal(malformed.response.status, 400);
    assert.match(malformed.body.error, /cursor/i);
  } finally {
    await close();
  }
});

test('word stats are computed from the active database and count legacy null levels as C', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const alpha = await createWord(baseUrl, { word: 'Alpha', level: 'A', tags: ['mastered'] });
    await createWord(baseUrl, { word: 'Beta', level: 'B', tags: [] });
    await createWord(baseUrl, { word: 'Charlie', level: 'C', tags: ['mastered'] });
    await createWord(baseUrl, { word: 'Delta', tags: [] });
    const legacy = await createWord(baseUrl, { word: 'Legacy', tags: [] });

    assert.equal(alpha.response.status, 200);
    const db = new Database(dbPath);
    db.prepare('UPDATE words SET level = NULL WHERE id = ?').run(legacy.body.data.id);
    db.close();

    const stats = await requestJson(baseUrl, '/api/words/stats');
    assert.equal(stats.response.status, 200);
    assert.deepEqual(stats.body.data, {
      total: 5,
      levels: { A: 1, B: 1, C: 3 },
      mastered: 2,
    });

    const levelC = await requestJson(baseUrl, '/api/words?level=C');
    assert.equal(levelC.response.status, 200);
    assert.deepEqual(
      levelC.body.data.items.map((word) => [word.word, word.level]),
      [
        ['Charlie', 'C'],
        ['Delta', 'C'],
        ['Legacy', 'C'],
      ]
    );
  } finally {
    await close();
  }
});
