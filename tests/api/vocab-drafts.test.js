const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');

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
  const { baseUrl, close } = await createTestServer();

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
  } finally {
    await close();
  }
});

test('confirming a draft creates a word entry with IELTS fields', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const { response, body } = await requestJson(baseUrl, '/api/vocab/drafts/1/confirm', {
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
