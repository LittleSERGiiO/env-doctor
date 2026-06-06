#!/usr/bin/env node

import { readFileSync, existsSync, appendFileSync } from "fs";
import { resolve } from "path";
import { parseArgs } from "util";

// ── ANSI colors ────────────────────────────────────────────────────────────────
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  cyan: "\x1b[36m",
  gray: "\x1b[90m",
  white: "\x1b[97m",
};

const color = (code, text) => `${code}${text}${c.reset}`;

// ── Argument parsing ───────────────────────────────────────────────────────────
const { values: args } = parseArgs({
  options: {
    example: { type: "string", short: "e", default: ".env.example" },
    env: { type: "string", short: "f", default: ".env" },
    fix: { type: "boolean", default: false },
    strict: { type: "boolean", default: false },
    quiet: { type: "boolean", short: "q", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
  allowPositionals: true,
});

// ── Help ───────────────────────────────────────────────────────────────────────
if (args.help) {
  console.log(`
${color(c.bold + c.cyan, "env-doctor")} — Diagnose missing environment variables

${color(c.bold, "USAGE")}
  env-doctor [options]

${color(c.bold, "OPTIONS")}
  -e, --example <file>   Path to .env.example  (default: .env.example)
  -f, --env <file>       Path to .env file      (default: .env)
  --fix                  Append missing keys to your .env with empty values
  --strict               Exit with error if any value is empty/blank
  -q, --quiet            Only print errors
  -h, --help             Show this help

${color(c.bold, "EXAMPLES")}
  env-doctor
  env-doctor -e .env.example -f .env.local
  env-doctor --fix
  env-doctor --strict
`);
  process.exit(0);
}

// ── File parser ────────────────────────────────────────────────────────────────
function parseEnvFile(filePath) {
  const vars = new Map();
  const lines = readFileSync(filePath, "utf8").split("\n");

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;

    const key = line.slice(0, eqIdx).trim();
    const value = line.slice(eqIdx + 1).trim();
    if (key) vars.set(key, value);
  }

  return vars;
}

// ── Main logic ─────────────────────────────────────────────────────────────────
function run() {
  const examplePath = resolve(process.cwd(), args.example);
  const envPath = resolve(process.cwd(), args.env);

  // Check files exist
  if (!existsSync(examplePath)) {
    console.error(color(c.red, `✖  File not found: ${args.example}`));
    process.exit(1);
  }

  const exampleVars = parseEnvFile(examplePath);

  if (!existsSync(envPath)) {
    console.warn(color(c.yellow, `⚠  ${args.env} not found — will compare against nothing\n`));
  }

  const envVars = existsSync(envPath) ? parseEnvFile(envPath) : new Map();

  // Classify keys
  const missing = [];
  const empty = [];
  const ok = [];

  for (const [key, exampleValue] of exampleVars) {
    if (!envVars.has(key)) {
      missing.push({ key, hint: exampleValue });
    } else {
      const val = envVars.get(key);
      if (val === "" || val === undefined) {
        empty.push({ key, hint: exampleValue });
      } else {
        ok.push(key);
      }
    }
  }

  // ── Output ───────────────────────────────────────────────────────────────────
  if (!args.quiet) {
    console.log(`\n${color(c.bold + c.cyan, "env-doctor")} ${color(c.gray, `· ${args.example} → ${args.env}`)}\n`);
  }

  let hasErrors = false;

  if (missing.length > 0) {
    hasErrors = true;
    console.log(color(c.bold + c.red, `✖  Missing (${missing.length})`));
    for (const { key, hint } of missing) {
      const hintText = hint ? color(c.gray, `  # ${hint}`) : "";
      console.log(`   ${color(c.red, key)}${hintText}`);
    }
    console.log();
  }

  if (empty.length > 0) {
    const isError = args.strict;
    if (isError) hasErrors = true;

    const icon = isError ? color(c.red, "✖") : color(c.yellow, "⚠");
    const label = isError ? color(c.bold + c.red, `  Empty — strict mode (${empty.length})`) : color(c.bold + c.yellow, `  Empty / blank (${empty.length})`);
    console.log(`${icon} ${label}`);
    for (const { key, hint } of empty) {
      const hintText = hint ? color(c.gray, `  # ${hint}`) : "";
      console.log(`   ${color(c.yellow, key)}${hintText}`);
    }
    console.log();
  }

  if (!args.quiet && ok.length > 0) {
    console.log(color(c.green, `✔  All good (${ok.length}/${exampleVars.size} keys set)`));
    console.log();
  }

  // ── Summary ──────────────────────────────────────────────────────────────────
  if (!args.quiet) {
    const total = exampleVars.size;
    const issues = missing.length + (args.strict ? empty.length : 0);
    if (issues === 0) {
      console.log(color(c.bold + c.green, "  Your .env looks healthy!\n"));
    } else {
      console.log(
        color(c.bold, `  ${issues} issue${issues > 1 ? "s" : ""} found`) +
        color(c.gray, ` out of ${total} variables\n`)
      );
    }
  }

  // ── --fix mode ───────────────────────────────────────────────────────────────
  if (args.fix && missing.length > 0) {
    const lines = missing.map(({ key, hint }) => {
      const comment = hint ? ` # ${hint}` : "";
      return `${key}=${comment}`;
    });

    const append = "\n# Added by env-doctor\n" + lines.join("\n") + "\n";
    appendFileSync(envPath, append);

    console.log(color(c.cyan, `  ✎  Appended ${missing.length} missing key${missing.length > 1 ? "s" : ""} to ${args.env}\n`));
  }

  process.exit(hasErrors ? 1 : 0);
}

run();
