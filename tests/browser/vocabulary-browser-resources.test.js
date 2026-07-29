const test = require('node:test');
const assert = require('node:assert/strict');

async function resources() {
  return import('./vocabulary-browser-resources.mjs');
}

test('serveDatabase closes server and database after listen failure without masking the primary error', async () => {
  const { serveDatabase } = await resources();
  const listenError = new Error('listen failed');
  const serverCloseError = new Error('server close failed');
  const dbCloseError = new Error('db close failed');
  const calls = [];
  const app = {
    closeDb() {
      calls.push('database');
      throw dbCloseError;
    },
  };
  const server = {
    close(callback) {
      calls.push('server');
      callback(serverCloseError);
    },
  };

  await assert.rejects(
    () => serveDatabase('/tmp/unused.db', {
      createAppImpl: () => app,
      createServerImpl: () => server,
      listenImpl: async () => {
        throw listenError;
      },
    }),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.cause, listenError);
      assert.deepEqual(error.errors, [listenError, serverCloseError, dbCloseError]);
      return true;
    }
  );
  assert.deepEqual(calls.sort(), ['database', 'server']);
});

test('closeResources attempts every close and surfaces all cleanup failures', async () => {
  const { closeResources } = await resources();
  const calls = [];
  const firstError = new Error('first close failed');
  const thirdError = new Error('third close failed');

  await assert.rejects(
    () => closeResources([
      { label: 'first', close: async () => { calls.push('first'); throw firstError; } },
      { label: 'second', close: async () => { calls.push('second'); } },
      { label: 'third', close: async () => { calls.push('third'); throw thirdError; } },
    ]),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.deepEqual(error.errors, [firstError, thirdError]);
      return true;
    }
  );
  assert.deepEqual(calls.sort(), ['first', 'second', 'third']);
});

test('closeResources preserves a primary test failure together with cleanup failures', async () => {
  const { closeResources } = await resources();
  const primaryError = new Error('test failed');
  const cleanupError = new Error('cleanup failed');
  const calls = [];

  await assert.rejects(
    () => closeResources([
      { label: 'browser', close: async () => { calls.push('browser'); throw cleanupError; } },
      { label: 'fixture', close: async () => { calls.push('fixture'); } },
    ], primaryError),
    (error) => {
      assert.ok(error instanceof AggregateError);
      assert.equal(error.cause, primaryError);
      assert.deepEqual(error.errors, [primaryError, cleanupError]);
      return true;
    }
  );
  assert.deepEqual(calls.sort(), ['browser', 'fixture']);
});
