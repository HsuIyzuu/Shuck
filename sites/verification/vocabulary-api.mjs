import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

import { handleShuckApi } from "../lib/shuck-api.js";

function createFakeD1({
  rows = [],
  firstRows = [],
  runResults = [],
  allHandler,
  firstHandler,
  runHandler,
} = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        sql,
        args: [],
        bind(...args) {
          this.args = args;
          calls.push({ sql, args });
          return this;
        },
        async all() {
          return {
            results: allHandler
              ? await allHandler({ sql, args: this.args, calls })
              : rows.shift() || [],
          };
        },
        async first() {
          return firstHandler
            ? firstHandler({ sql, args: this.args, calls })
            : firstRows.shift() || null;
        },
        async run() {
          return runHandler ? runHandler({ sql, args: this.args, calls }) : runResults.shift() || {
            success: true,
            meta: { changes: 1, last_row_id: 1 },
          };
        },
      };
    },
  };
}

function createSqliteD1(seedRows = []) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE pronunciations (
      id INTEGER PRIMARY KEY,
      word TEXT,
      part_of_speech TEXT,
      phonetic_text TEXT,
      audio_url TEXT
    );
    CREATE TABLE words (
      id INTEGER PRIMARY KEY,
      word TEXT NOT NULL,
      pos TEXT,
      hint TEXT,
      def TEXT,
      ex TEXT,
      tags TEXT,
      added TEXT,
      part_of_speech TEXT,
      ielts_usage TEXT,
      register TEXT,
      chinese_meaning TEXT,
      english_definition TEXT,
      example_sentence TEXT,
      collocations TEXT,
      synonyms TEXT,
      notes TEXT,
      source TEXT,
      pronunciation_id INTEGER,
      updated_at TEXT,
      level TEXT,
      topic TEXT,
      sentence_pattern TEXT,
      learning_action TEXT,
      source_key TEXT
    );
  `);
  const fields = [
    "id",
    "word",
    "pos",
    "hint",
    "def",
    "ex",
    "tags",
    "part_of_speech",
    "chinese_meaning",
    "english_definition",
    "collocations",
    "synonyms",
    "notes",
    "level",
    "topic",
    "sentence_pattern",
    "learning_action",
    "source_key",
  ];
  const insert = sqlite.prepare(
    `INSERT INTO words (${fields.join(", ")}) VALUES (${fields.map(() => "?").join(", ")})`,
  );
  for (const row of seedRows) {
    const seeded = word(row);
    insert.run(...fields.map((field) => seeded[field] ?? null));
  }

  const calls = [];
  return {
    calls,
    sqlite,
    close() {
      sqlite.close();
    },
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        args: [],
        bind(...args) {
          this.args = args;
          calls.push({ sql, args });
          return this;
        },
        async all() {
          return { results: statement.all(...this.args) };
        },
        async first() {
          return statement.get(...this.args) || null;
        },
        async run() {
          const result = statement.run(...this.args);
          return {
            success: true,
            meta: {
              changes: Number(result.changes),
              last_row_id: Number(result.lastInsertRowid),
            },
          };
        },
      };
    },
  };
}

function word(overrides = {}) {
  return {
    id: 1,
    word: "salient",
    pos: "adjective",
    hint: "显著的",
    def: "most noticeable",
    ex: "The most salient point.",
    tags: "[]",
    level: "A",
    topic: "education",
    sentence_pattern: '["It is salient that …"]',
    learning_action: "Use it in one Task 2 paragraph.",
    collocations: '["salient feature"]',
    synonyms: '["prominent"]',
    source_key: "ielts-active-vocabulary:2",
    ...overrides,
  };
}

test("GET /api/words validates level and serializes rich fields", async () => {
  const db = createFakeD1({ rows: [[word()]] });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words?level=A"),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.items[0].level, "A");
  assert.equal(payload.data.items[0].topic, "education");
  assert.deepEqual(payload.data.items[0].sentence_pattern, ["It is salient that …"]);
  assert.equal(payload.data.items[0].learning_action, "Use it in one Task 2 paragraph.");
  assert.equal(payload.data.items[0].source_key, "ielts-active-vocabulary:2");
  assert.deepEqual(payload.data.items[0].collocations, ["salient feature"]);
  assert.deepEqual(payload.data.items[0].synonyms, ["prominent"]);
});

test("GET /api/words rejects an invalid level", async () => {
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words?level=D"),
    { DB: createFakeD1() },
  );
  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "level must be A, B, or C");
});

test("POST /api/words defaults a missing level to C", async () => {
  const db = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 8 } }],
    firstRows: [word({ id: 8, level: "C" })],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ word: "salient" }),
    }),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.level, "C");
  assert.ok(db.calls[0].sql.includes("level"));
  assert.ok(db.calls[0].args.includes("C"));
});

test("POST /api/words rejects an invalid level", async () => {
  for (const level of ["D", "", null]) {
    const response = await handleShuckApi(
      new Request("https://shuck.example/api/words", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ word: "salient", level }),
      }),
      { DB: createFakeD1() },
    );
    assert.equal(response.status, 400, JSON.stringify(level));
    assert.equal((await response.json()).error, "level must be A, B, or C");
  }
});

test("draft confirmation defaults a missing level to C", async () => {
  const db = createFakeD1({
    firstRows: [
      {
        id: 3,
        word: "salient",
        context: "",
        draft_payload: JSON.stringify({
          word: "salient",
          part_of_speech: "adjective",
          english_definition: "most noticeable",
        }),
      },
      word({ id: 9, level: "C" }),
    ],
    runResults: [
      { success: true, meta: { changes: 1 } },
      { success: true, meta: { changes: 1, last_row_id: 9 } },
    ],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/3/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.level, "C");
  const insert = db.calls.find((call) => call.sql.includes("INSERT INTO words"));
  assert.ok(insert.sql.includes("level"));
  assert.ok(insert.args.includes("C"));
});

test("draft generation defaults omitted level to C and rejects invalid level before writing", async () => {
  const defaultDraftPayload = {
    word: "salient",
    part_of_speech: "adjective",
    collocations: [],
    synonyms: [],
    tags: [],
    level: "C",
  };
  const defaultDb = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 3 } }],
    firstRows: [{
      id: 3,
      word: "salient",
      context: "",
      draft_payload: JSON.stringify(defaultDraftPayload),
      status: "pending",
    }],
    rows: [[]],
  });
  const defaultResponse = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        part_of_speech: "adjective",
        mode: "manual_add",
        manual_entry: { word: "salient", part_of_speech: "adjective" },
      }),
    }),
    { DB: defaultDb },
  );
  assert.equal(defaultResponse.status, 200);
  assert.equal((await defaultResponse.json()).data.cards[0].level, "C");
  const insert = defaultDb.calls.find((call) => call.sql.includes("INSERT INTO vocab_drafts"));
  assert.equal(JSON.parse(insert.args[3]).level, "C");

  for (const level of ["D", "", null]) {
    const invalidDb = createFakeD1();
    const invalidResponse = await handleShuckApi(
      new Request("https://shuck.example/api/vocab/drafts/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          word: "salient",
          part_of_speech: "adjective",
          mode: "manual_add",
          manual_entry: { word: "salient", part_of_speech: "adjective", level },
        }),
      }),
      { DB: invalidDb },
    );
    assert.equal(invalidResponse.status, 400, JSON.stringify(level));
    assert.equal((await invalidResponse.json()).error, "level must be A, B, or C");
    assert.equal(
      invalidDb.calls.filter((call) => call.sql.includes("INSERT INTO vocab_drafts")).length,
      0,
    );
  }
});

test("draft updates reject invalid level before writing", async () => {
  for (const level of ["D", "", null]) {
    const db = createFakeD1({
      firstRows: [{
        id: 3,
        word: "salient",
        context: "",
        draft_payload: JSON.stringify({ word: "salient", level: "C" }),
      }],
    });
    const response = await handleShuckApi(
      new Request("https://shuck.example/api/vocab/drafts/3", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ level }),
      }),
      { DB: db },
    );
    assert.equal(response.status, 400, JSON.stringify(level));
    assert.equal((await response.json()).error, "level must be A, B, or C");
    assert.equal(db.calls.filter((call) => call.sql.includes("UPDATE vocab_drafts")).length, 0);
  }
});

test("word serialization does not expose internal cursor columns", async () => {
  const db = createFakeD1({
    rows: [[word({ cursor_normalized_word: "salient" })]],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words"),
    { DB: db },
  );
  const item = (await response.json()).data.items[0];
  assert.equal(Object.hasOwn(item, "cursor_normalized_word"), false);
});

test("word serialization normalizes malformed legacy list JSON to safe string arrays", async () => {
  const db = createFakeD1({
    rows: [[word({
      tags: '{"not":"an array"}',
      collocations: '"also not an array"',
      synonyms: "42",
      sentence_pattern: '[" keep ",42,"",null,"second"]',
    })]],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words"),
    { DB: db },
  );
  const item = (await response.json()).data.items[0];

  assert.deepEqual(item.tags, []);
  assert.deepEqual(item.collocations, []);
  assert.deepEqual(item.synonyms, []);
  assert.deepEqual(item.sentence_pattern, ["keep", "second"]);
});

test("word writes reject explicit non-string arrays and normalize valid string arrays", async () => {
  for (const field of ["tags", "collocations", "synonyms", "sentence_pattern"]) {
    for (const invalidValue of [
      "json string",
      { bad: true },
      42,
      ["valid", 42],
      ["valid", null],
    ]) {
      const db = createFakeD1();
      const response = await handleShuckApi(
        new Request("https://shuck.example/api/words", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ word: "salient", [field]: invalidValue }),
        }),
        { DB: db },
      );
      assert.equal(response.status, 400, `${field}: ${JSON.stringify(invalidValue)}`);
      assert.equal((await response.json()).error, `${field} must be an array of strings`);
      assert.equal(db.calls.filter((call) => call.sql.includes("INSERT INTO words")).length, 0);
    }
  }

  const db = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 8 } }],
    firstRows: [word({
      id: 8,
      tags: '["mastered","review"]',
      collocations: '["salient point"]',
      synonyms: '["prominent"]',
      sentence_pattern: '["It is salient that …"]',
    })],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        tags: [" mastered ", "", "review"],
        collocations: [" salient point ", "   "],
        synonyms: [" prominent "],
        sentence_pattern: [" It is salient that … "],
      }),
    }),
    { DB: db },
  );
  assert.equal(response.status, 200);
  const insert = db.calls.find((call) => call.sql.includes("INSERT INTO words"));
  for (const expected of [
    '["mastered","review"]',
    '["salient point"]',
    '["prominent"]',
    '["It is salient that …"]',
  ]) {
    assert.ok(insert.args.includes(expected), expected);
  }
});

test("word and draft updates reject invalid list fields before writing", async () => {
  for (const field of ["tags", "collocations", "synonyms", "sentence_pattern"]) {
    const wordDb = createFakeD1({ firstRows: [word({ id: 12 })] });
    const wordResponse = await handleShuckApi(
      new Request("https://shuck.example/api/words/12", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ [field]: ["valid", {}] }),
      }),
      { DB: wordDb },
    );
    assert.equal(wordResponse.status, 400, field);
    assert.equal((await wordResponse.json()).error, `${field} must be an array of strings`);
    assert.equal(wordDb.calls.filter((call) => call.sql.includes("UPDATE words")).length, 0);

    const draftDb = createFakeD1({
      firstRows: [{
        id: 3,
        word: "salient",
        context: "",
        draft_payload: JSON.stringify({ word: "salient", level: "C" }),
      }],
    });
    const draftResponse = await handleShuckApi(
      new Request("https://shuck.example/api/vocab/drafts/3", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ [field]: ["valid", false] }),
      }),
      { DB: draftDb },
    );
    assert.equal(draftResponse.status, 400, field);
    assert.equal((await draftResponse.json()).error, `${field} must be an array of strings`);
    assert.equal(draftDb.calls.filter((call) => call.sql.includes("UPDATE vocab_drafts")).length, 0);
  }
});

test("draft generation and confirmation reject invalid explicit list fields before writing", async () => {
  const generationDb = createFakeD1();
  const generationResponse = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        part_of_speech: "adjective",
        mode: "manual_add",
        manual_entry: {
          word: "salient",
          part_of_speech: "adjective",
          collocations: "not-an-array",
        },
      }),
    }),
    { DB: generationDb },
  );
  assert.equal(generationResponse.status, 400);
  assert.equal((await generationResponse.json()).error, "collocations must be an array of strings");
  assert.equal(
    generationDb.calls.filter((call) => call.sql.includes("INSERT INTO vocab_drafts")).length,
    0,
  );

  const confirmationDb = createFakeD1({
    firstRows: [{
      id: 3,
      word: "salient",
      context: "",
      draft_payload: JSON.stringify({ word: "salient", level: "C" }),
    }],
  });
  const confirmationResponse = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/3/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ synonyms: { invalid: true } }),
    }),
    { DB: confirmationDb },
  );
  assert.equal(confirmationResponse.status, 400);
  assert.equal((await confirmationResponse.json()).error, "synonyms must be an array of strings");
  assert.equal(
    confirmationDb.calls.filter((call) => call.sql.includes("INSERT INTO words")).length,
    0,
  );
});

test("GET /api/words combines level, Mastered, and search filters in SQL", async () => {
  const db = createFakeD1({ rows: [[word({ tags: '["mastered"]' })]] });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words?level=a&mastered=true&q=%20Salient%20%20Feature%20"),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.items.length, 1);
  const query = db.calls[0];
  assert.match(query.sql, /json_each/);
  for (const field of [
    "words.word",
    "words.chinese_meaning",
    "words.hint",
    "words.english_definition",
    "words.def",
    "words.notes",
    "words.topic",
    "words.sentence_pattern",
    "words.learning_action",
    "words.collocations",
    "words.synonyms",
  ]) {
    assert.ok(query.sql.includes(field), `search SQL should include ${field}`);
  }
  assert.equal(query.args[0], "A");
  assert.equal(query.args.filter((arg) => arg === "%salient feature%").length, 11);
});

test("GET /api/words supports legacy tag=mastered", async () => {
  const db = createFakeD1({ rows: [[word({ tags: '["mastered"]' })]] });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words?tag=mastered"),
    { DB: db },
  );

  assert.equal(response.status, 200);
  assert.match(db.calls[0].sql, /json_each/);
});

test("GET /api/words rejects invalid filter values and conflicts", async () => {
  for (const [query, message] of [
    ["mastered=yes", "mastered must be true or false"],
    ["tag=meaning", "tag must be mastered or all"],
    ["tag=mastered&mastered=false", "tag=mastered conflicts with mastered=false"],
  ]) {
    const response = await handleShuckApi(
      new Request(`https://shuck.example/api/words?${query}`),
      { DB: createFakeD1() },
    );
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, message);
  }
});

function createPagingD1(sourceRows) {
  return createFakeD1({
    allHandler({ sql, args }) {
      let rows = [...sourceRows].sort(
        (left, right) =>
          left.word.toLowerCase().localeCompare(right.word.toLowerCase())
          || left.id - right.id,
      );
      if (sql.includes("lower(words.word) > ?")) {
        const normalizedWord = args.at(-4);
        const id = args.at(-2);
        rows = rows.filter(
          (row) =>
            row.word.toLowerCase() > normalizedWord
            || (row.word.toLowerCase() === normalizedWord && row.id > id),
        );
      }
      return rows.slice(0, args.at(-1));
    },
  });
}

test("GET /api/words uses default limit 60 and fetches one lookahead row", async () => {
  const db = createFakeD1({ rows: [[]] });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words"),
    { DB: db },
  );
  assert.equal(response.status, 200);
  assert.equal(db.calls[0].args.at(-1), 61);
});

test("GET /api/words accepts max limit 100 and rejects other limit forms", async () => {
  const acceptedDb = createFakeD1({ rows: [[]] });
  const accepted = await handleShuckApi(
    new Request("https://shuck.example/api/words?limit=100"),
    { DB: acceptedDb },
  );
  assert.equal(accepted.status, 200);
  assert.equal(acceptedDb.calls[0].args.at(-1), 101);

  for (const query of ["limit=0", "limit=101", "limit=1.5", "limit=01", "limit=2&limit=3"]) {
    const response = await handleShuckApi(
      new Request(`https://shuck.example/api/words?${query}`),
      { DB: createFakeD1() },
    );
    assert.equal(response.status, 400, query);
    assert.equal((await response.json()).error, "limit must be an integer from 1 to 100");
  }
});

test("cursor pages have no overlap or skipped words", async () => {
  const sourceRows = [
    word({ id: 1, word: "Alpha" }),
    word({ id: 2, word: "alpha" }),
    word({ id: 3, word: "Bravo" }),
    word({ id: 4, word: "Charlie" }),
    word({ id: 5, word: "Delta" }),
  ];
  const db = createPagingD1(sourceRows);
  const firstResponse = await handleShuckApi(
    new Request("https://shuck.example/api/words?limit=2"),
    { DB: db },
  );
  const firstPayload = await firstResponse.json();
  assert.deepEqual(firstPayload.data.items.map(({ id }) => id), [1, 2]);
  assert.equal(typeof firstPayload.data.next_cursor, "string");

  const secondResponse = await handleShuckApi(
    new Request(
      `https://shuck.example/api/words?limit=2&cursor=${encodeURIComponent(firstPayload.data.next_cursor)}`,
    ),
    { DB: db },
  );
  const secondPayload = await secondResponse.json();
  assert.deepEqual(secondPayload.data.items.map(({ id }) => id), [3, 4]);
  assert.equal(new Set([
    ...firstPayload.data.items.map(({ id }) => id),
    ...secondPayload.data.items.map(({ id }) => id),
  ]).size, 4);
});

test("cursor reuses normalized query across page sizes but rejects changed query", async () => {
  const db = createPagingD1([
    word({ id: 1, word: "Alpha" }),
    word({ id: 2, word: "Bravo" }),
  ]);
  const firstResponse = await handleShuckApi(
    new Request("https://shuck.example/api/words?level=a&q=%20Key%20%20Term%20&limit=1"),
    { DB: db },
  );
  const cursor = (await firstResponse.json()).data.next_cursor;
  assert.equal(typeof cursor, "string");

  const reusable = await handleShuckApi(
    new Request(
      `https://shuck.example/api/words?level=A&q=key%20term&limit=2&cursor=${encodeURIComponent(cursor)}`,
    ),
    { DB: db },
  );
  assert.equal(reusable.status, 200);

  const changed = await handleShuckApi(
    new Request(
      `https://shuck.example/api/words?level=B&q=key%20term&cursor=${encodeURIComponent(cursor)}`,
    ),
    { DB: db },
  );
  assert.equal(changed.status, 400);
  assert.equal((await changed.json()).error, "Cursor does not match the current query");
});

test("GET /api/words rejects malformed cursor values", async () => {
  for (const cursor of ["***", "bm90LWpzb24", `${"a".repeat(2049)}`]) {
    const response = await handleShuckApi(
      new Request(`https://shuck.example/api/words?cursor=${cursor}`),
      { DB: createFakeD1() },
    );
    assert.equal(response.status, 400);
    assert.match((await response.json()).error, /Invalid cursor/);
  }
});

test("GET /api/words/stats returns active D1 vocabulary counts", async () => {
  const db = createFakeD1({
    firstRows: [{
      total: 3856,
      level_a: 623,
      level_b: 626,
      level_c: 2607,
      mastered: 17,
    }],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words/stats"),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.deepEqual(payload.data, {
    total: 3856,
    levels: { A: 623, B: 626, C: 2607 },
    mastered: 17,
  });
  assert.match(db.calls[0].sql, /COUNT\(\*\)/);
  assert.match(db.calls[0].sql, /json_each/);
});

test("PUT /api/words safely preserves omitted rich fields and source_key", async () => {
  const existing = word({
    id: 12,
    level: "B",
    tags: '["mastered"]',
    notes: "keep",
  });
  const updated = { ...existing, tags: '["mastered","review"]' };
  const db = createFakeD1({
    firstRows: [existing, updated],
    runResults: [{ success: true, meta: { changes: 1 } }],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words/12", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        tags: ["mastered", "review"],
        source_key: "attacker-controlled",
      }),
    }),
    { DB: db },
  );
  const payload = await response.json();

  assert.equal(response.status, 200);
  assert.equal(payload.data.source_key, existing.source_key);
  const update = db.calls.find((call) => call.sql.includes("UPDATE words SET"));
  assert.ok(update);
  assert.doesNotMatch(update.sql, /source_key/);
  assert.ok(update.sql.includes("sentence_pattern"));
  assert.ok(update.args.includes(existing.topic));
  assert.ok(update.args.includes(existing.learning_action));
  assert.ok(update.args.includes(existing.sentence_pattern));
  assert.ok(update.args.includes(existing.source));
  assert.ok(!update.args.includes("attacker-controlled"));
});

test("PUT /api/words validates level without mutating the row", async () => {
  const db = createFakeD1({ firstRows: [word({ id: 12 })] });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words/12", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ level: "D" }),
    }),
    { DB: db },
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "level must be A, B, or C");
  assert.equal(db.calls.filter((call) => call.sql.includes("UPDATE words")).length, 0);
});

test("POST /api/words treats source_key as read-only", async () => {
  const db = createFakeD1({
    runResults: [{ success: true, meta: { changes: 1, last_row_id: 8 } }],
    firstRows: [word({ id: 8, level: "C", source_key: null })],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/words", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        word: "salient",
        source_key: "attacker-controlled",
      }),
    }),
    { DB: db },
  );

  assert.equal(response.status, 200);
  const insert = db.calls.find((call) => call.sql.includes("INSERT INTO words"));
  assert.doesNotMatch(insert.sql, /source_key/);
  assert.ok(!insert.args.includes("attacker-controlled"));
});

test("draft confirmation rejects an invalid level before insertion", async () => {
  const db = createFakeD1({
    firstRows: [{
      id: 3,
      word: "salient",
      context: "",
      draft_payload: JSON.stringify({ word: "salient", level: "D" }),
    }],
  });
  const response = await handleShuckApi(
    new Request("https://shuck.example/api/vocab/drafts/3/confirm", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
    { DB: db },
  );

  assert.equal(response.status, 400);
  assert.equal((await response.json()).error, "level must be A, B, or C");
  assert.equal(db.calls.filter((call) => call.sql.includes("INSERT INTO words")).length, 0);
});

test("node:sqlite executes combined vocabulary filters and every bound search field", async () => {
  const searchableFields = [
    "word",
    "chinese_meaning",
    "hint",
    "english_definition",
    "def",
    "notes",
    "topic",
    "sentence_pattern",
    "learning_action",
    "collocations",
    "synonyms",
  ];
  const seedRows = searchableFields.map((field, index) => ({
    id: index + 1,
    word: field === "word" ? "NeedleWord" : `field-${index}`,
    level: "A",
    tags: '["mastered"]',
    chinese_meaning: "",
    hint: "",
    english_definition: "",
    def: "",
    notes: "",
    topic: "",
    sentence_pattern: "[]",
    learning_action: "",
    collocations: "[]",
    synonyms: "[]",
    [field]: ["sentence_pattern", "collocations", "synonyms"].includes(field)
      ? `["Needle${field}"]`
      : `Needle${field}`,
  }));
  seedRows.push(
    { id: 20, word: "wrong-level", level: "B", tags: '["mastered"]', topic: "NeedleTopic" },
    { id: 21, word: "not-mastered", level: "A", tags: "[]", topic: "NeedleTopic" },
  );
  const db = createSqliteD1(seedRows);
  try {
    const response = await handleShuckApi(
      new Request("https://shuck.example/api/words?level=a&tag=mastered&q=needle&limit=100"),
      { DB: db },
    );
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(
      payload.data.items.map(({ id }) => id).sort((left, right) => left - right),
      searchableFields.map((_, index) => index + 1),
    );
    const select = db.calls.find((call) => call.sql.includes("ORDER BY lower(words.word)"));
    assert.equal(select.args.filter((arg) => arg === "%needle%").length, 11);
    assert.ok(!select.sql.includes("needle"));

    const injectionResponse = await handleShuckApi(
      new Request("https://shuck.example/api/words?q=%25%27%20OR%201%3D1%20--"),
      { DB: db },
    );
    assert.deepEqual((await injectionResponse.json()).data.items, []);
  } finally {
    db.close();
  }
});

test("node:sqlite keyset pages match actual lower(word), id order across case and Unicode", async () => {
  const db = createSqliteD1([
    { id: 1, word: "Alpha" },
    { id: 2, word: "alpha" },
    { id: 3, word: "Bravo" },
    { id: 4, word: "bravo" },
    { id: 5, word: "Éclair" },
    { id: 6, word: "éclair" },
    { id: 7, word: "中文" },
    { id: 8, word: "Ωmega" },
  ]);
  try {
    const expected = db.sqlite
      .prepare("SELECT id FROM words ORDER BY lower(word) ASC, id ASC")
      .all()
      .map(({ id }) => id);
    const observed = [];
    let cursor = null;
    do {
      const url = new URL("https://shuck.example/api/words");
      url.searchParams.set("limit", "2");
      if (cursor) url.searchParams.set("cursor", cursor);
      const response = await handleShuckApi(new Request(url), { DB: db });
      assert.equal(response.status, 200);
      const page = (await response.json()).data;
      const ids = page.items.map(({ id }) => id);
      assert.equal(new Set(ids).size, ids.length);
      assert.equal(ids.some((id) => observed.includes(id)), false);
      observed.push(...ids);
      cursor = page.next_cursor;
    } while (cursor);

    assert.deepEqual(observed, expected);
  } finally {
    db.close();
  }
});

test("node:sqlite mastered filters and stats ignore malformed non-array tag JSON", async () => {
  const db = createSqliteD1([
    { id: 1, word: "valid-mastered", level: "A", tags: '["mastered"]' },
    { id: 2, word: "valid-open", level: "B", tags: "[]" },
    { id: 3, word: "legacy-null", level: null, tags: null },
    { id: 4, word: "object-tag", level: "C", tags: '{"status":"mastered"}' },
    { id: 5, word: "scalar-tag", level: "C", tags: '"mastered"' },
    { id: 6, word: "invalid-json", level: "C", tags: "not-json" },
  ]);
  try {
    const masteredResponse = await handleShuckApi(
      new Request("https://shuck.example/api/words?mastered=true"),
      { DB: db },
    );
    assert.deepEqual(
      (await masteredResponse.json()).data.items.map(({ id }) => id),
      [1],
    );

    const statsResponse = await handleShuckApi(
      new Request("https://shuck.example/api/words/stats"),
      { DB: db },
    );
    assert.deepEqual((await statsResponse.json()).data, {
      total: 6,
      levels: { A: 1, B: 1, C: 4 },
      mastered: 1,
    });
  } finally {
    db.close();
  }
});
