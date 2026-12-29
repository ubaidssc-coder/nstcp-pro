import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

if (!process.env.DATABASE_URL && process.env.POSTGRES_PRISMA_URL) {
  process.env.DATABASE_URL = process.env.POSTGRES_PRISMA_URL;
}
if (!process.env.DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL_UNPOOLED =
    process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required.");
  process.exit(1);
}

const prismaCandidates = [
  resolve("node_modules/prisma/build/index.js"),
  resolve("../node_modules/prisma/build/index.js")
];
const prismaCli = prismaCandidates.find(existsSync);
if (!prismaCli) {
  console.error("Prisma is not installed.");
  process.exit(1);
}

let migrate = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
  stdio: "inherit",
  env: process.env
});
if (migrate.status !== 0) {
  spawnSync(
    process.execPath,
    [prismaCli, "migrate", "resolve", "--rolled-back", "20261229145000_add_prompt_engineering_assessment"],
    { stdio: "inherit", env: process.env }
  );
  migrate = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
    stdio: "inherit",
    env: process.env
  });
}
if (migrate.status !== 0) {
  console.warn("prisma migrate deploy failed; falling back to prisma db push --skip-generate");
  migrate = spawnSync(process.execPath, [prismaCli, "db", "push", "--skip-generate"], {
    stdio: "inherit",
    env: process.env
  });
}
process.exit(migrate.status ?? 1);
