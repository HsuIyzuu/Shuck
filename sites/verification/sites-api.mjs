import assert from "node:assert/strict";
import test from "node:test";

import { handleShuckApi } from "../lib/shuck-api.js";

function createFakeD1({ rows = [], firstRows = [], runResults = [] } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      const statement = {
        sql,
        args: [],
        bind(...args) {
          this.args = args;
          calls.push({ sql, args });
          return this;
        },
        async all() {
          return { results: rows.shift() || [] };
        },
        async first() {
          return firstRows.shift() || null;
        },
        async run() {
          return runResults.shift() || { success: true, meta: { changes: 1, last_row_id: 1 } };
        },
      };
      return statement;
    },
  };
}

test("GET /api/words returns normalized persisted words", async () => {
  const db = createFakeD1({
    rows: [[{
      id: 7,
      word: "ubiquitous",
      pos: "adjective",
      hint: "无处不在的",
      def: "present everywhere",
      ex: "Phones are ubiquitous.",
      tags: '["meaning"]',
      pronunciation_asset_id: null,
    }]],
  });

  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words"),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.ok, true);
  assert.equal(payload.data.items[0].word, "ubiquitous");
  assert.deepEqual(payload.data.items[0].tags, ["meaning"]);
  assert.equal(payload.data.items[0].pronunciation, null);
  assert.equal(payload.data.next_cursor, null);
});

test("POST /api/words validates and persists a word", async () => {
  const db = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 9 } }],
    firstRows: [{
      id: 9,
      word: "salient",
      pos: "adjective",
      hint: "显著的",
      def: "most noticeable",
      ex: "",
      tags: "[]",
    }],
  });

  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        pos: "adjective",
        hint: "显著的",
        def: "most noticeable",
      }),
    }),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.id, 9);
  assert.equal(db.calls[0].args[0], "salient");
});

test("unknown API routes return a JSON 404", async () => {
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/does-not-exist"),
    { DB: createFakeD1() },
  );
  const payload = await response.json();

  assert.equal(response.status, 404);
  assert.deepEqual(payload, { ok: false, error: "Not found" });
});

test("GET /api/expressions returns stored listening expressions", async () => {
  const db = createFakeD1({
    rows: [[{ id: 3, phrase: "rule out", type: "verb", note: "", source: "IELTS 18" }]],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/expressions"),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data[0].phrase, "rule out");
});

test("GET /api/submissions parses saved score JSON", async () => {
  const db = createFakeD1({
    rows: [[{ id: 4, essay: "An essay", scores: '{"overall":7}' }]],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/submissions"),
    { DB: db },
  );
  const payload = await response.json();

  assert.deepEqual(payload.data[0].scores, { overall: 7 });
});

test("POST /api/materials persists reading content metadata", async () => {
  const db = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 12 } }],
    firstRows: [{ id: 12, name: "Passage 1", size: 11, added: "2026-07-28" }],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/materials", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Passage 1", content: "hello world" }),
    }),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.size, 11);
  assert.deepEqual(db.calls[0].args, ["Passage 1", "hello world", 11]);
});

test("manual vocabulary drafts require a part of speech", async () => {
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        mode: "manual_add",
        manual_entry: { english_definition: "noticeable" },
      }),
    }),
    { DB: createFakeD1() },
  );
  const payload = await response.json();

  assert.equal(response.status, 400);
  assert.equal(payload.error, "part_of_speech is required");
});
