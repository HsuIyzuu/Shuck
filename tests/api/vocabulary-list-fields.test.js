const test = require('node:test');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const { createTestServer } = require('../helpers/test-server');

const LIST_FIELDS = ['tags', 'collocations', 'synonyms', 'sentence_pattern'];

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });
  return { response, body: await response.json() };
}

async function createWord(baseUrl, payload = {}) {
  return requestJson(baseUrl, '/api/words', {
    method: 'POST',
    body: JSON.stringify({ word: 'salient', ...payload }),
  });
}

async function createDraft(baseUrl, manualEntry = {}) {
  return requestJson(baseUrl, '/api/vocab/drafts/generate', {
    method: 'POST',
    body: JSON.stringify({
      word: 'salient',
      part_of_speech: 'adjective',
      mode: 'manual_add',
      manual_entry: {
        part_of_speech: 'adjective',
        level: 'C',
        ...manualEntry,
      },
    }),
  });
}

function createD1Adapter(database) {
  return {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async all() {
              return { results: database.prepare(sql).all(...args) };
            },
            async first() {
              return database.prepare(sql).get(...args) || null;
            },
            async run() {
              const info = database.prepare(sql).run(...args);
              return {
                success: true,
                meta: {
                  changes: info.changes,
                  last_row_id: Number(info.lastInsertRowid),
                },
              };
            },
          };
        },
      };
    },
  };
}

async function requestSites(handleShuckApi, db, pathname, options = {}) {
  const response = await handleShuckApi(
    new Request(`https://shuck.example${pathname}`, {
      ...options,
      headers: {
        'content-type': 'application/json',
        ...(options.headers || {}),
      },
    }),
    { DB: db }
  );
  return { response, body: await response.json() };
}

test('word serialization converts malformed legacy list values to safe trimmed string arrays', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const db = new Database(dbPath);
    db.prepare(
      `INSERT INTO words (word, tags, collocations, synonyms, sentence_pattern)
       VALUES (?, ?, ?, ?, ?)`
    ).run(
      'legacy',
      '{"not":"an array"}',
      '"also not an array"',
      '42',
      '[" keep ",42,"",null,"second"]'
    );
    db.close();

    const listed = await requestJson(baseUrl, '/api/words');
    const item = listed.body.data.items[0];
    assert.deepEqual(item.tags, []);
    assert.deepEqual(item.collocations, []);
    assert.deepEqual(item.synonyms, []);
    assert.deepEqual(item.sentence_pattern, ['keep', 'second']);
  } finally {
    await close();
  }
});

test('word create validates every explicit list field before insertion', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    for (const field of LIST_FIELDS) {
      for (const invalid of ['json string', { bad: true }, 42, ['valid', 42], ['valid', null]]) {
        const result = await createWord(baseUrl, { [field]: invalid });
        assert.equal(result.response.status, 400, `${field}: ${JSON.stringify(invalid)}`);
        assert.equal(result.body.error, `${field} must be an array of strings`);
      }
    }

    const db = new Database(dbPath, { readonly: true });
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
    db.close();
  } finally {
    await close();
  }
});

test('word create and update trim list strings, filter blanks, and preserve omitted lists', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const created = await createWord(baseUrl, {
      tags: [' mastered ', '', 'review'],
      collocations: [' salient point ', '   '],
      synonyms: [' prominent '],
      sentence_pattern: [' It is salient that … '],
    });
    assert.equal(created.response.status, 200);
    assert.deepEqual(created.body.data.tags, ['mastered', 'review']);
    assert.deepEqual(created.body.data.collocations, ['salient point']);
    assert.deepEqual(created.body.data.synonyms, ['prominent']);
    assert.deepEqual(created.body.data.sentence_pattern, ['It is salient that …']);

    const id = created.body.data.id;
    const before = new Database(dbPath, { readonly: true });
    const original = before.prepare(
      'SELECT tags, collocations, synonyms, sentence_pattern FROM words WHERE id = ?'
    ).get(id);
    before.close();

    for (const field of LIST_FIELDS) {
      const invalid = await requestJson(baseUrl, `/api/words/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ topic: 'must-not-write', [field]: ['valid', false] }),
      });
      assert.equal(invalid.response.status, 400, field);
      assert.equal(invalid.body.error, `${field} must be an array of strings`);
    }

    const afterInvalid = new Database(dbPath, { readonly: true });
    assert.deepEqual(
      afterInvalid.prepare(
        'SELECT tags, collocations, synonyms, sentence_pattern FROM words WHERE id = ?'
      ).get(id),
      original
    );
    assert.notEqual(
      afterInvalid.prepare('SELECT topic FROM words WHERE id = ?').get(id).topic,
      'must-not-write'
    );
    afterInvalid.close();

    const updated = await requestJson(baseUrl, `/api/words/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ tags: [' mastered ', '  '], topic: 'education' }),
    });
    assert.equal(updated.response.status, 200);
    assert.deepEqual(updated.body.data.tags, ['mastered']);
    assert.deepEqual(updated.body.data.collocations, ['salient point']);
    assert.deepEqual(updated.body.data.synonyms, ['prominent']);
    assert.deepEqual(updated.body.data.sentence_pattern, ['It is salient that …']);
  } finally {
    await close();
  }
});

test('draft create and update validate all explicit lists before mutation and normalize accepted lists', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    for (const field of LIST_FIELDS) {
      const invalidCreate = await createDraft(baseUrl, { [field]: ['valid', 7] });
      assert.equal(invalidCreate.response.status, 400, field);
      assert.equal(invalidCreate.body.error, `${field} must be an array of strings`);
    }

    const created = await createDraft(baseUrl, {
      tags: [' review ', ''],
      collocations: [' salient point ', ' '],
      synonyms: [' prominent '],
      sentence_pattern: [' It is salient that … '],
    });
    assert.equal(created.response.status, 200);
    const draft = created.body.data.cards[0];
    assert.deepEqual(draft.tags, ['review']);
    assert.deepEqual(draft.collocations, ['salient point']);
    assert.deepEqual(draft.synonyms, ['prominent']);
    assert.deepEqual(draft.sentence_pattern, ['It is salient that …']);

    const db = new Database(dbPath, { readonly: true });
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM vocab_drafts').get().count, 1);
    const originalPayload = db.prepare(
      'SELECT draft_payload FROM vocab_drafts WHERE id = ?'
    ).get(draft.id).draft_payload;
    db.close();

    for (const field of LIST_FIELDS) {
      const invalidUpdate = await requestJson(baseUrl, `/api/vocab/drafts/${draft.id}`, {
        method: 'PUT',
        body: JSON.stringify({ notes: 'must-not-write', [field]: { bad: true } }),
      });
      assert.equal(invalidUpdate.response.status, 400, field);
      assert.equal(invalidUpdate.body.error, `${field} must be an array of strings`);
    }

    const after = new Database(dbPath, { readonly: true });
    assert.equal(
      after.prepare('SELECT draft_payload FROM vocab_drafts WHERE id = ?').get(draft.id).draft_payload,
      originalPayload
    );
    after.close();

    const updated = await requestJson(baseUrl, `/api/vocab/drafts/${draft.id}`, {
      method: 'PUT',
      body: JSON.stringify({ tags: [' mastered ', ''], notes: 'kept' }),
    });
    assert.equal(updated.response.status, 200);
    assert.deepEqual(updated.body.data.tags, ['mastered']);
    assert.deepEqual(updated.body.data.collocations, ['salient point']);
    assert.deepEqual(updated.body.data.synonyms, ['prominent']);
    assert.deepEqual(updated.body.data.sentence_pattern, ['It is salient that …']);
  } finally {
    await close();
  }
});

test('single and bulk draft confirmation reject invalid explicit lists before changing drafts or words', async () => {
  const { baseUrl, close, dbPath } = await createTestServer({
    lookupPronunciation: async () => ({ phonetics: [] }),
  });

  try {
    for (const routeKind of ['single', 'bulk']) {
      for (const field of LIST_FIELDS) {
        const generated = await createDraft(baseUrl);
        const draftId = generated.body.data.cards[0].id;
        const pathname = routeKind === 'single'
          ? `/api/vocab/drafts/${draftId}/confirm`
          : '/api/vocab/drafts/confirm';
        const payload = routeKind === 'single'
          ? { [field]: ['valid', null] }
          : { draft_ids: [draftId], [field]: ['valid', null] };
        const invalid = await requestJson(baseUrl, pathname, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        assert.equal(invalid.response.status, 400, `${routeKind}:${field}`);
        assert.equal(invalid.body.error, `${field} must be an array of strings`);

        const db = new Database(dbPath, { readonly: true });
        assert.equal(
          db.prepare('SELECT status FROM vocab_drafts WHERE id = ?').get(draftId).status,
          'pending'
        );
        db.close();
      }
    }

    const db = new Database(dbPath, { readonly: true });
    assert.equal(db.prepare('SELECT COUNT(*) AS count FROM words').get().count, 0);
    db.close();
  } finally {
    await close();
  }
});

test('representative list-field requests have matching Express and Sites semantics', async () => {
  const [{ handleShuckApi }, local, sitesSchema] = await Promise.all([
    import('../../sites/lib/shuck-api.js'),
    createTestServer(),
    createTestServer(),
  ]);
  const sitesDatabase = new Database(sitesSchema.dbPath);
  const sitesDb = createD1Adapter(sitesDatabase);

  try {
    const validPayload = {
      word: 'salient',
      tags: [' mastered ', '', 'review'],
      collocations: [' salient point ', ' '],
      synonyms: [' prominent '],
      sentence_pattern: [' It is salient that … '],
    };
    const [localValid, sitesValid] = await Promise.all([
      createWord(local.baseUrl, validPayload),
      requestSites(handleShuckApi, sitesDb, '/api/words', {
        method: 'POST',
        body: JSON.stringify(validPayload),
      }),
    ]);
    assert.equal(localValid.response.status, sitesValid.response.status);
    assert.equal(localValid.body.ok, sitesValid.body.ok);
    for (const field of LIST_FIELDS) {
      assert.deepEqual(localValid.body.data[field], sitesValid.body.data[field], field);
    }

    const invalidPayload = {
      word: 'invalid',
      part_of_speech: 'noun',
      mode: 'manual_add',
      manual_entry: {
        part_of_speech: 'noun',
        collocations: ['valid', 42],
      },
    };
    const [localInvalid, sitesInvalid] = await Promise.all([
      requestJson(local.baseUrl, '/api/vocab/drafts/generate', {
        method: 'POST',
        body: JSON.stringify(invalidPayload),
      }),
      requestSites(handleShuckApi, sitesDb, '/api/vocab/drafts/generate', {
        method: 'POST',
        body: JSON.stringify(invalidPayload),
      }),
    ]);
    assert.equal(localInvalid.response.status, sitesInvalid.response.status);
    assert.equal(localInvalid.body.ok, sitesInvalid.body.ok);
    assert.equal(localInvalid.body.error, sitesInvalid.body.error);
  } finally {
    sitesDatabase.close();
    await Promise.all([local.close(), sitesSchema.close()]);
  }
});
