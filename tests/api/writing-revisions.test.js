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

async function createSubmission(baseUrl, essay = 'The chart show growth.') {
  const { response, body } = await requestJson(baseUrl, '/api/submissions', {
    method: 'POST',
    body: JSON.stringify({
      task: 1,
      topic: 'Writing sample',
      essay,
      scores: { overall: '6.5' },
    }),
  });

  assert.equal(response.status, 200);
  return body.data;
}

test('writing revision endpoints create and list revisions by source order', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);

    const second = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'comment',
        selected_text: 'growth',
        start_offset: 15,
        end_offset: 21,
        note: '  Strong task language.  ',
      }),
    });

    assert.equal(second.response.status, 200);
    assert.equal(second.body.ok, true);
    assert.equal(second.body.data.submission_id, submission.id);
    assert.equal(second.body.data.note, 'Strong task language.');

    const first = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'replace',
        selected_text: 'show',
        replacement_text: 'shows',
        start_offset: 10,
        end_offset: 14,
      }),
    });

    assert.equal(first.response.status, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.data.replacement_text, 'shows');

    const listed = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`);
    assert.equal(listed.response.status, 200);
    assert.equal(listed.body.ok, true);
    assert.deepEqual(
      listed.body.data.map((revision) => revision.revision_type),
      ['replace', 'comment']
    );
  } finally {
    await close();
  }
});

test('POST /api/submissions/:id/revisions validates offsets and selected text', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);

    const mismatch = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'replace',
        selected_text: 'shows',
        replacement_text: 'shows',
        start_offset: 10,
        end_offset: 14,
      }),
    });

    assert.equal(mismatch.response.status, 400);
    assert.equal(mismatch.body.ok, false);
    assert.match(mismatch.body.error, /selected_text/i);

    const badOffset = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'delete',
        selected_text: 'chart',
        start_offset: 4,
        end_offset: 99,
      }),
    });

    assert.equal(badOffset.response.status, 400);
    assert.equal(badOffset.body.ok, false);
    assert.match(badOffset.body.error, /range|offset/i);
  } finally {
    await close();
  }
});

test('POST /api/submissions/:id/revisions rejects unknown revision types and blank fields', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);

    const unknown = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'style',
        selected_text: 'chart',
        start_offset: 4,
        end_offset: 9,
      }),
    });

    assert.equal(unknown.response.status, 400);
    assert.match(unknown.body.error, /revision_type/i);

    const blankReplacement = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'replace',
        selected_text: 'show',
        replacement_text: '   ',
        start_offset: 10,
        end_offset: 14,
      }),
    });

    assert.equal(blankReplacement.response.status, 400);
    assert.match(blankReplacement.body.error, /replacement/i);
  } finally {
    await close();
  }
});

test('POST /api/submissions/:id/revisions rejects overlapping text-changing revisions', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);

    const created = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'replace',
        selected_text: 'chart',
        replacement_text: 'line chart',
        start_offset: 4,
        end_offset: 9,
      }),
    });

    assert.equal(created.response.status, 200);

    const overlapping = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'delete',
        selected_text: 'rt show',
        start_offset: 7,
        end_offset: 14,
      }),
    });

    assert.equal(overlapping.response.status, 400);
    assert.equal(overlapping.body.ok, false);
    assert.match(overlapping.body.error, /overlap/i);

    const comment = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'comment',
        selected_text: 'rt show',
        start_offset: 7,
        end_offset: 14,
        note: 'A comment may overlap a correction.',
      }),
    });

    assert.equal(comment.response.status, 200);
  } finally {
    await close();
  }
});

test('PUT /api/writing-revisions/:id updates editable fields only', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);
    const created = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'replace',
        selected_text: 'show',
        replacement_text: 'shows',
        start_offset: 10,
        end_offset: 14,
        note: 'Original note',
      }),
    });

    assert.equal(created.response.status, 200);

    const updated = await requestJson(baseUrl, `/api/writing-revisions/${created.body.data.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        replacement_text: 'illustrates',
        note: '  Revised note  ',
        start_offset: 0,
      }),
    });

    assert.equal(updated.response.status, 200);
    assert.equal(updated.body.ok, true);
    assert.equal(updated.body.data.replacement_text, 'illustrates');
    assert.equal(updated.body.data.note, 'Revised note');
    assert.equal(updated.body.data.start_offset, 10);
    assert.equal(updated.body.data.selected_text, 'show');
  } finally {
    await close();
  }
});

test('DELETE /api/writing-revisions/:id removes one writing revision', async () => {
  const { baseUrl, close } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);
    const created = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'comment',
        selected_text: 'chart',
        start_offset: 4,
        end_offset: 9,
        note: 'Temporary note',
      }),
    });

    assert.equal(created.response.status, 200);

    const deleted = await requestJson(baseUrl, `/api/writing-revisions/${created.body.data.id}`, {
      method: 'DELETE',
    });

    assert.equal(deleted.response.status, 200);
    assert.equal(deleted.body.ok, true);

    const listed = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`);
    assert.equal(listed.response.status, 200);
    assert.deepEqual(listed.body.data, []);
  } finally {
    await close();
  }
});

test('deleting a submission also removes its writing revisions', async () => {
  const { baseUrl, close, dbPath } = await createTestServer();

  try {
    const submission = await createSubmission(baseUrl);
    const created = await requestJson(baseUrl, `/api/submissions/${submission.id}/revisions`, {
      method: 'POST',
      body: JSON.stringify({
        revision_type: 'comment',
        selected_text: 'chart',
        start_offset: 4,
        end_offset: 9,
        note: 'Cleanup note',
      }),
    });

    assert.equal(created.response.status, 200);

    const deletedSubmission = await requestJson(baseUrl, `/api/submissions/${submission.id}`, {
      method: 'DELETE',
    });

    assert.equal(deletedSubmission.response.status, 200);

    const db = new Database(dbPath);
    try {
      const rows = db.prepare('SELECT * FROM writing_revisions WHERE submission_id = ?').all(submission.id);
      assert.deepEqual(rows, []);
    } finally {
      db.close();
    }
  } finally {
    await close();
  }
});
