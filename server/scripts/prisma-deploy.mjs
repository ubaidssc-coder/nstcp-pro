import "dotenv/config";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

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

const migrate = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], {
  stdio: "inherit",
  env: process.env
});
process.exit(migrate.status ?? 1);
