import http from 'node:http';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createApp } = require('../../server');

export async function closeResources(resources, primaryError = null) {
  const activeResources = resources.filter((resource) => resource && typeof resource.close === 'function');
  const results = await Promise.allSettled(
    activeResources.map((resource) => Promise.resolve().then(() => resource.close()))
  );
  const cleanupErrors = results
    .filter((result) => result.status === 'rejected')
    .map((result) => result.reason);

  if (primaryError && cleanupErrors.length) {
    throw new AggregateError(
      [primaryError, ...cleanupErrors],
      'Browser check failed and resource cleanup also failed',
      { cause: primaryError }
    );
  }
  if (primaryError) throw primaryError;
  if (cleanupErrors.length) {
    throw new AggregateError(cleanupErrors, 'Browser resource cleanup failed');
  }
}

function closeHttpServer(server) {
  return new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
}

export async function serveDatabase(dbPath, options = {}) {
  const createAppImpl = options.createAppImpl || createApp;
  const createServerImpl = options.createServerImpl || ((app) => http.createServer(app));
  const listenImpl = options.listenImpl || ((server) => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  }));
  const app = createAppImpl({ dbPath });
  let server = null;

  try {
    server = createServerImpl(app);
    await listenImpl(server);
  } catch (error) {
    await closeResources([
      server ? { label: 'server', close: () => closeHttpServer(server) } : null,
      { label: 'database', close: () => app.closeDb() },
    ], error);
  }

  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}/`,
    close: () => closeResources([
      { label: 'server', close: () => closeHttpServer(server) },
      { label: 'database', close: () => app.closeDb() },
    ]),
  };
}
