const test = require('node:test');
const assert = require('node:assert/strict');
const { createTestServer } = require('../helpers/test-server');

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
