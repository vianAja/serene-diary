#!/usr/bin/env node
/**
 * Cross-platform Next.js runner for explicit `stg` vs `prod` environment modes.
 * Usage: node scripts/run-next-env.mjs <stg|prod> <dev|build|start> [...nextArgs]
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import dotenv from "dotenv";

const [modeArg, commandArg, ...restArgs] = process.argv.slice(2);

if (!modeArg || !["stg", "prod"].includes(modeArg)) {
  console.error("Usage: node scripts/run-next-env.mjs <stg|prod> <dev|build|start> [...args]");
  process.exit(1);
}

if (!commandArg || !["dev", "build", "start"].includes(commandArg)) {
  console.error("Command must be one of: dev, build, start");
  process.exit(1);
}

const cwd = process.cwd();
const envFiles = [
  path.join(cwd, ".env"),
  path.join(cwd, ".env.local"),
  path.join(cwd, modeArg === "stg" ? ".env.staging" : ".env.production"),
  path.join(cwd, modeArg === "stg" ? ".env.staging.local" : ".env.production.local"),
];

const mergedEnv = { ...process.env };
for (const filePath of envFiles) {
  if (fs.existsSync(filePath)) {
    const parsed = dotenv.parse(fs.readFileSync(filePath, "utf8"));
    Object.assign(mergedEnv, parsed);
  }
}

// Enforce the requested app mode explicitly
mergedEnv.APP_ENV = modeArg;
mergedEnv.NEXT_PUBLIC_APP_ENV = modeArg;

const nextBin = path.join(cwd, "node_modules", "next", "dist", "bin", "next");
const child = spawn(process.execPath, [nextBin, commandArg, ...restArgs], {
  cwd,
  env: mergedEnv,
  stdio: "inherit",
});

child.on("exit", (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 0);
});
