import dotenv from "dotenv";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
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

if (process.env.VERCEL === "1" && process.env.VERCEL_ENV && process.env.VERCEL_ENV !== "production") {
  console.log(`Skipping prisma migrate deploy for Vercel ${process.env.VERCEL_ENV} deployment.`);
  process.exit(0);
}

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL (or POSTGRES_PRISMA_URL) is required for prisma migrate deploy.");
  process.exit(1);
}

const schemaPath = resolve(serverDirectory, "prisma", "schema.prisma");
if (!existsSync(schemaPath)) {
  console.error(`Prisma schema not found at ${schemaPath}`);
  process.exit(1);
}

const prismaCandidates = [
  resolve(serverDirectory, "node_modules/prisma/build/index.js"),
  resolve(serverDirectory, "../node_modules/prisma/build/index.js")
];
const prismaCli = prismaCandidates.find(existsSync);
if (!prismaCli) {
  console.error("Prisma CLI is not installed in server or root node_modules.");
  process.exit(1);
}

let dbHost = "unknown";
try {
  dbHost = new URL(process.env.DATABASE_URL).hostname;
} catch {
  dbHost = "invalid-url";
}
console.log(
  `Running prisma migrate deploy (env=${process.env.VERCEL_ENV || "local"}, host=${dbHost}, directUrlConfigured=${Boolean(process.env.DATABASE_URL_UNPOOLED)})`
);

function runPrisma(args) {
  const result = spawnSync(
    process.execPath,
    [prismaCli, ...args, "--schema=prisma/schema.prisma"],
    {
      cwd: serverDirectory,
      encoding: "utf8",
      env: process.env
    }
  );
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) {
    console.error("Failed to execute Prisma CLI:", result.error.message);
  }
  return result;
}

function listMigrations() {
  const migrationsDir = resolve(serverDirectory, "prisma", "migrations");
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

let migrate = runPrisma(["migrate", "deploy"]);

for (let attempt = 0; attempt < 3 && migrate.status !== 0; attempt++) {
  const combinedOutput = `${migrate.stdout || ""}\n${migrate.stderr || ""}`;

  if (combinedOutput.includes("P3005")) {
    const promptMigration = "20261229145000_add_prompt_engineering_assessment";
    const priorMigrations = listMigrations().filter((name) => name < promptMigration);
    console.log("Detected P3005 (existing schema without _prisma_migrations). Marking prior migrations as applied...");
    for (const name of priorMigrations) {
      runPrisma(["migrate", "resolve", "--applied", name]);
    }
    migrate = runPrisma(["migrate", "deploy"]);
    continue;
  }

  if (combinedOutput.includes("P3009")) {
    const match = /The `([^`]+)` migration started at .+ failed/.exec(combinedOutput);
    const failedMigration = match?.[1];
    if (!failedMigration) break;

    if (failedMigration.includes("_init")) {
      console.log(`Marking failed baseline migration ${failedMigration} as applied...`);
      runPrisma(["migrate", "resolve", "--applied", failedMigration]);
    } else {
      console.log(`Marking failed migration ${failedMigration} as rolled-back...`);
      runPrisma(["migrate", "resolve", "--rolled-back", failedMigration]);
    }
    migrate = runPrisma(["migrate", "deploy"]);
    continue;
  }

  break;
}

process.exit(migrate.status ?? 1);
