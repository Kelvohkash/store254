import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const configHome = join(projectRoot, ".wrangler", "portable-config");
const rootCliPath = join(projectRoot, "node_modules", "wrangler", "bin", "wrangler.js");
const localCliPath = join(process.cwd(), "node_modules", "wrangler", "bin", "wrangler.js");
const cliPath = existsSync(rootCliPath) ? rootCliPath : localCliPath;

mkdirSync(configHome, { recursive: true });
const result = spawnSync(process.execPath, [cliPath, ...process.argv.slice(2)], {
  cwd: process.cwd(),
  env: { ...process.env, XDG_CONFIG_HOME: configHome },
  stdio: "inherit",
});

if (result.error) {
  console.error(`Could not start the project-local Wrangler: ${result.error.message}`);
  process.exit(1);
}

process.exit(result.status ?? 1);
