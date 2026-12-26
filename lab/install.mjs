import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  cpSync,
  readFileSync,
  writeFileSync,
  rmSync,
  readdirSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const cwd = mkdtempSync(join(tmpdir(), "meter-consumer-"));
const exec = (cmd, args, env = {}) =>
  execFileSync(cmd, args, {
    cwd,
    env: { ...process.env, CONSUMER: "1", ...env },
    stdio: "inherit",
  });
try {
  execFileSync("pnpm", ["pack", "--pack-destination", cwd], {
    stdio: "inherit",
  });
  for (const file of [
    "lab",
    "vite.config.js",
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
  ])
    cpSync(file, join(cwd, file), { recursive: true });
  const { devDependencies, packageManager } = JSON.parse(
    readFileSync("package.json", "utf8"),
  );
  writeFileSync(
    join(cwd, "package.json"),
    JSON.stringify({
      name: "meter-consumer",
      private: true,
      type: "module",
      devDependencies,
      packageManager,
    }),
  );
  exec("pnpm", ["install", "--offline", "--frozen-lockfile"]);
  exec("pnpm", ["add", "--offline", "-D", join(cwd, "frameledger-0.1.0.tgz")]);
  rmSync(join(cwd, "node_modules"), { recursive: true, force: true });
  exec("pnpm", ["install", "--offline", "--frozen-lockfile"]);
  assert.deepEqual(
    readdirSync(join(cwd, "node_modules/frameledger/dist")).sort(),
    ["core", "gauges", "index", "overlay", "styles", "vite"].flatMap((f) => [
      f + ".d.ts",
      f + ".js",
    ]),
  );
  for (const opt of ["0", "1"])
    exec(process.execPath, ["lab/consumer.mjs"], { VITE_LOCAL_METER: opt });
  exec(process.execPath, ["lab/proof.mjs"], { VITE_LOCAL_METER: "1" });
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
