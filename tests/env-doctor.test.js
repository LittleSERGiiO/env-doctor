import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, unlinkSync, existsSync } from "fs";
import { execSync } from "child_process";
import { resolve } from "path";

const CLI = resolve("src/index.js");
const TMP = "/tmp/env-doctor-tests";

import { mkdirSync } from "fs";
mkdirSync(TMP, { recursive: true });

function write(filename, content) {
  const p = resolve(TMP, filename);
  writeFileSync(p, content);
  return p;
}

function run(exampleFile, envFile, extraArgs = "") {
  try {
    const out = execSync(
      `node ${CLI} -e ${exampleFile} -f ${envFile} ${extraArgs} --quiet`,
      { encoding: "utf8" }
    );
    return { code: 0, output: out };
  } catch (e) {
    return { code: e.status, output: e.stdout + e.stderr };
  }
}

describe("env-doctor", () => {
  test("exits 0 when all keys are present and set", () => {
    const ex = write("ok.example", "PORT=3000\nDB_URL=postgres://localhost\n");
    const env = write("ok.env", "PORT=8080\nDB_URL=postgres://prod\n");
    const { code } = run(ex, env);
    assert.equal(code, 0);
  });

  test("exits 1 when a key is missing", () => {
    const ex = write("missing.example", "PORT=3000\nSECRET=changeme\n");
    const env = write("missing.env", "PORT=8080\n");
    const { code } = run(ex, env);
    assert.equal(code, 1);
  });

  test("exits 0 for empty values by default (no --strict)", () => {
    const ex = write("empty.example", "PORT=3000\nAPI_KEY=\n");
    const env = write("empty.env", "PORT=8080\nAPI_KEY=\n");
    const { code } = run(ex, env);
    assert.equal(code, 0);
  });

  test("exits 1 for empty values with --strict", () => {
    const ex = write("strict.example", "PORT=3000\nAPI_KEY=your-key\n");
    const env = write("strict.env", "PORT=8080\nAPI_KEY=\n");
    const { code } = run(ex, env, "--strict");
    assert.equal(code, 1);
  });

  test("ignores comments and blank lines in example", () => {
    const ex = write("comments.example", "# This is a comment\n\nPORT=3000\n");
    const env = write("comments.env", "PORT=8080\n");
    const { code } = run(ex, env);
    assert.equal(code, 0);
  });

  test("exits 1 when example file does not exist", () => {
    const { code } = run("/nonexistent/.env.example", "/nonexistent/.env");
    assert.equal(code, 1);
  });

  test("handles = in values correctly", () => {
    const ex = write("eq.example", "TOKEN=base64value\n");
    const env = write("eq.env", "TOKEN=abc==\n");
    const { code } = run(ex, env);
    assert.equal(code, 0);
  });
});
