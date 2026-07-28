import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const projectRoot = new URL("../", import.meta.url);

test("Sites deployment layer is versioned with the local application", async () => {
  const [hosting, packageJson, viteConfig] = await Promise.all([
    readFile(new URL("sites/.openai/hosting.json", projectRoot), "utf8"),
    readFile(new URL("sites/package.json", projectRoot), "utf8"),
    readFile(new URL("sites/vite.config.ts", projectRoot), "utf8"),
  ]);

  assert.deepEqual(JSON.parse(hosting), {
    project_id: "appgprj_6a684d172fe481918690daa5418e4e7c",
    d1: "DB",
    r2: null,
  });
  assert.equal(JSON.parse(packageJson).name, "shuck-sites");
  assert.match(viteConfig, /publicDir:\s*resolve\(process\.cwd\(\),\s*"\.\.\/public"\)/);
});

test("Sites deployment layer contains its Worker, D1 schema, and migration", async () => {
  await Promise.all([
    access(new URL("sites/worker/index.ts", projectRoot)),
    access(new URL("sites/lib/shuck-api.js", projectRoot)),
    access(new URL("sites/db/schema.ts", projectRoot)),
    access(new URL("sites/drizzle/0000_remarkable_kingpin.sql", projectRoot)),
  ]);
});
