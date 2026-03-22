const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../../server');

function createTempDbPath() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'verbly-test-'));
  return {
    dbPath: path.join(tempDir, 'verbly.db'),
    tempDir,
  };
}

async function createTestServer(options = {}) {
  const { dbPath, tempDir } = createTempDbPath();
  const app = createApp({ dbPath, ...options });
  const server = http.createServer(app);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  async function close() {
    let closeError;

    try {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }
          resolve();
        });
      });
    } catch (error) {
      closeError = error;
    } finally {
      try {
        if (typeof app.closeDb === 'function') {
          app.closeDb();
        }
      } finally {
        fs.rmSync(tempDir, { recursive: true, force: true });
      }
    }

    if (closeError) {
      throw closeError;
    }
  }

  return { app, server, baseUrl, close, dbPath, tempDir };
}

module.exports = { createTestServer };
