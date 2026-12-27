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
