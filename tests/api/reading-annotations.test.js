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

  const raw = await response.text();
  let body = null;

  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = null;
  }

  return { response, body, raw };
}

async function createMaterial(baseUrl, name, content) {
  const { response, body } = await requestJson(baseUrl, '/api/materials', {
    method: 'POST',
    body: JSON.stringify({ name, content }),
  });

  assert.equal(response.status, 200);
  return body.data;
}

test('annotation endpoints create, list, and sort by start_offset', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Reader sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const second = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: 'Second highlight',
      }),
    });

    assert.equal(second.response.status, 200);
    assert.equal(second.body.ok, true);
    assert.equal(second.body.data.material_id, material.id);

    const first = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'The',
        start_offset: 0,
        end_offset: 3,
        note: 'First highlight',
      }),
    });

    assert.equal(first.response.status, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.data.selected_text, 'The');

    const listed = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`);
    assert.equal(listed.response.status, 200);
    assert.equal(listed.body.ok, true);
    assert.deepEqual(
      listed.body.data.map((annotation) => annotation.start_offset),
      [0, 4]
    );
    assert.deepEqual(
      listed.body.data.map((annotation) => annotation.selected_text),
      ['The', 'quick']
    );
  } finally {
    await close();
  }
});

test('annotation note values are trimmed and reject whitespace-only input', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Note validation sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const created = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: '  Trimmed note  ',
      }),
    });

    assert.equal(created.response.status, 200);
    assert.equal(created.body.ok, true);
    assert.equal(created.body.data.note, 'Trimmed note');

    const postBlank = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'brown',
        start_offset: 10,
        end_offset: 15,
        note: '   ',
      }),
    });

    assert.equal(postBlank.response.status, 400);
    assert.equal(postBlank.body.ok, false);
    assert.match(postBlank.body.error, /note/i);

    const updated = await requestJson(baseUrl, `/api/annotations/${created.body.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        note: '  Updated note  ',
      }),
    });

    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.ok, true);
    assert.equal(updated.body.data.note, 'Updated note');

    const putBlank = await requestJson(baseUrl, `/api/annotations/${created.body.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        note: '\n\t ',
      }),
    });

    assert.equal(putBlank.response.status, 400);
    assert.equal(putBlank.body.ok, false);
    assert.match(putBlank.body.error, /note/i);
  } finally {
    await close();
  }
});

test('POST /api/materials/:id/annotations rejects overlapping ranges', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Overlap sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const created = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: 'Existing highlight',
      }),
    });

    assert.equal(created.response.status, 200);

    const overlapping = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'ick brown ',
        start_offset: 6,
        end_offset: 16,
        note: 'Should fail',
      }),
    });

    assert.equal(overlapping.response.status, 400);
    assert.equal(overlapping.body.ok, false);
    assert.match(overlapping.body.error, /overlap/i);
  } finally {
    await close();
  }
});

test('PUT /api/annotations/:id updates only the note', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Update sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const created = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: 'Original note',
      }),
    });

    assert.equal(created.response.status, 200);

    const updated = await requestJson(baseUrl, `/api/annotations/${created.body.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        note: 'Revised note',
      }),
    });

    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.ok, true);
    assert.equal(updated.body.data.note, 'Revised note');
    assert.equal(updated.body.data.selected_text, 'quick');
    assert.equal(updated.body.data.start_offset, 4);
    assert.equal(updated.body.data.end_offset, 9);
    assert.ok(new Date(updated.body.data.updated_at).getTime() >= new Date(created.body.data.created_at).getTime());
  } finally {
    await close();
  }
});

test('DELETE /api/annotations/:id removes an annotation', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Delete sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const created = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: 'Temporary note',
      }),
    });

    assert.equal(created.response.status, 200);

    const deleted = await requestJson(baseUrl, `/api/annotations/${created.body.data.id}`, {
      method: 'DELETE',
    });

    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body.ok, true);

    const listed = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`);
    assert.equal(listed.response.status, 200);
    assert.deepEqual(listed.body.data, []);
  } finally {
    await close();
  }
});

test('deleting a material also removes its annotations', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const material = await createMaterial(
      baseUrl,
      'Cleanup sample',
      'The quick brown fox jumps over the lazy dog.'
    );

    const created = await requestJson(baseUrl, `/api/materials/${material.id}/annotations`, {
      method: 'POST',
      body: JSON.stringify({
        selected_text: 'quick',
        start_offset: 4,
        end_offset: 9,
        note: 'Cleanup note',
      }),
    });

    assert.equal(created.response.status, 200);

    const deletedMaterial = await requestJson(baseUrl, `/api/materials/${material.id}`, {
      method: 'DELETE',
    });

    assert.equal(deletedMaterial.response.status, 200);

    const db = new Database(dbPath);
    try {
      const rows = db.prepare('SELECT * FROM annotations WHERE material_id = ?').all(material.id);
      assert.deepEqual(rows, []);
    } finally {
      db.close();
    }
  } finally {
    await close();
  }
});
