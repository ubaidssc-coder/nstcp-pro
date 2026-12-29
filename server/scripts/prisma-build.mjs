import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

if (!process.env.DATABASE_URL && (process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL)) {
  process.env.DATABASE_URL = process.env.POSTGRES_PRISMA_URL || process.env.POSTGRES_URL;
}
if (!process.env.DATABASE_URL_UNPOOLED) {
  process.env.DATABASE_URL_UNPOOLED =
    process.env.POSTGRES_URL_NON_POOLING || process.env.DATABASE_URL;
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required to generate Prisma Client.");
  process.exit(1);
}

const prismaCandidates = [
  resolve("node_modules/prisma/build/index.js"),
  resolve("../node_modules/prisma/build/index.js")
];
const prismaCli = prismaCandidates.find(existsSync);
const tscCandidates = [
  resolve("node_modules/typescript/bin/tsc"),
  resolve("../node_modules/typescript/bin/tsc")
];
const tscCli = tscCandidates.find(existsSync);

if (!prismaCli || !tscCli) {
  console.error("Prisma or TypeScript is not installed.");
  process.exit(1);
}

const generate = spawnSync(process.execPath, [prismaCli, "generate"], {
  stdio: "inherit",
  env: process.env
});
if (generate.status !== 0) process.exit(generate.status ?? 1);

const typeCheck = spawnSync(process.execPath, [tscCli], {
  stdio: "inherit",
  env: process.env
});
process.exit(typeCheck.status ?? 1);
