const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');

function createMockDraft(word, context = '') {
  return {
    word,
    context,
    part_of_speech: 'verb',
    ielts_usage: `Useful in IELTS when discussing how to ${word}.`,
    register: 'formal',
    chinese_meaning: `${word} 的中文释义`,
    english_definition: `Definition for ${word}.`,
    example_sentence: `Students should ${word} in formal writing.`,
    collocations: [`${word} effectively`],
    synonyms: [`improve ${word}`],
    notes: `Mock draft for ${word}.`,
  };
}

async function requestJson(baseUrl, pathname, options = {}) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      'content-type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const raw = await response.text();
  let body = null;

  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }

  return {
    response,
    body,
    raw,
  };
}

test('POST /api/vocab/drafts/generate returns a draft shell', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const response = await fetch(`${baseUrl}/api/vocab/drafts/generate`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        word: 'mitigate',
        context: 'reading passage',
      }),
    });

    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type') || '', /json/i);

    const body = await response.json();
    assert.equal(body.ok, true);
    assert.equal(typeof body.data.id, 'number');
    assert.equal(body.data.word, 'mitigate');
    assert.equal(body.data.register, 'formal');
    assert.deepEqual(body.data.collocations, ['mitigate effectively']);
  } finally {
    await close();
  }
});

test('confirming a draft creates a word entry with IELTS fields', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'coherent' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}/confirm`, {
      method: 'POST',
      body: JSON.stringify({ part_of_speech: 'adjective' }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.word, 'coherent');
    assert.ok(body.data.english_definition);
  } finally {
    await close();
  }
});

test('PUT /api/vocab/drafts/:id updates editable draft fields', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'mitigate' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        register: 'neutral',
        notes: 'Updated note for tests.',
      }),
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.register, 'neutral');
    assert.equal(body.data.notes, 'Updated note for tests.');
  } finally {
    await close();
  }
});

test('DELETE /api/vocab/drafts/:id discards a saved draft', async () => {
  const { baseUrl, close } = await createTestServer({
    generateVocabularyDraft: async ({ word, context }) => createMockDraft(word, context),
  });

  try {
    const { body: generated } = await requestJson(baseUrl, '/api/vocab/drafts/generate', {
      method: 'POST',
      body: JSON.stringify({ word: 'discard' }),
    });

    const { response, body } = await requestJson(baseUrl, `/api/vocab/drafts/${generated.data.id}`, {
      method: 'DELETE',
    });

    assert.equal(response.status, 200);
    assert.equal(body.data.deleted, generated.data.id);
  } finally {
    await close();
  }
});

test('GET /api/words returns normalized fields for legacy rows', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const legacyWord = {
      word: 'legacy',
      pos: 'noun',
      hint: 'old schema hint',
      def: 'A legacy definition.',
      ex: 'This is a legacy example.',
      tags: ['memory'],
    };

    const { response: createResponse } = await requestJson(baseUrl, '/api/words', {
      method: 'POST',
      body: JSON.stringify(legacyWord),
    });
    assert.equal(createResponse.status, 200);

    const { response, body } = await requestJson(baseUrl, '/api/words');
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.data.length, 1);

    const [word] = body.data;
    assert.equal(word.word, 'legacy');
    assert.equal(word.pos, 'noun');
    assert.equal(word.part_of_speech, 'noun');
    assert.equal(word.hint, 'old schema hint');
    assert.equal(word.english_definition, 'A legacy definition.');
    assert.equal(word.example_sentence, 'This is a legacy example.');
    assert.deepEqual(word.tags, ['memory']);
  } finally {
    await close();
  }
});
