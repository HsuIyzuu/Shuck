import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

test("build contains the Shuck frontend and companion scripts", async () => {
  const html = await readFile(new URL("../dist/client/index.html", import.meta.url), "utf8");
  assert.match(html, /<title>Shuck<\/title>/i);
  assert.match(html, /const API = '\/api'/);
  assert.match(html, /Vocabulary/);
  await Promise.all([
    access(new URL("../dist/client/listening-diff.js", import.meta.url)),
    access(new URL("../dist/client/reading-annotations.js", import.meta.url)),
    access(new URL("../dist/client/writing-revisions.js", import.meta.url)),
    access(new URL("../dist/client/og.png", import.meta.url)),
  ]);
});

test("build contains the Sites worker, D1 config, and migration", async () => {
  const hosting = JSON.parse(
    await readFile(new URL("../dist/.openai/hosting.json", import.meta.url), "utf8"),
  );
  assert.equal(hosting.d1, "DB");
  assert.match(hosting.project_id, /^appgprj_/);
  await Promise.all([
    access(new URL("../dist/server/index.js", import.meta.url)),
    access(new URL("../dist/.openai/drizzle/0000_remarkable_kingpin.sql", import.meta.url)),
    access(new URL("../dist/.openai/drizzle/0001_ielts_vocabulary_schema.sql", import.meta.url)),
    ...Array.from({ length: 16 }, (_, index) => access(new URL(
      `../dist/.openai/drizzle/${String(index + 2).padStart(4, "0")}_ielts_vocabulary_stage_${String(index + 1).padStart(3, "0")}.sql`,
      import.meta.url,
    ))),
    access(new URL("../dist/.openai/drizzle/0018_ielts_vocabulary_apply.sql", import.meta.url)),
  ]);
  const finalMigration = await readFile(
    new URL("../dist/.openai/drizzle/0018_ielts_vocabulary_apply.sql", import.meta.url),
    "utf8",
  );
  assert.match(finalMigration, /DROP TABLE IF EXISTS vocabulary_import_staging;/);
  assert.doesNotMatch(
    finalMigration,
    /^\s*(?:BEGIN(?:\s+TRANSACTION)?|COMMIT)\s*;/im,
  );
});
