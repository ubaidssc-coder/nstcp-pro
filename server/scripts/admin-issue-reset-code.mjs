import { createHash, randomBytes } from "node:crypto";
import dotenv from "dotenv";
import { PrismaClient, Role } from "@prisma/client";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required. Configure server/.env or the backend environment.");
  process.exit(1);
}

const adminEmail = (process.env.ADMIN_RESET_EMAIL || "admin@nsct.test").trim().toLowerCase();
const prisma = new PrismaClient();

try {
  const user = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!user) throw new Error(`No account found for ${adminEmail}. Verify the database and account email.`);
  if (!user.active) throw new Error("The account is inactive. No recovery code was issued.");
  if (![Role.SUPER_ADMIN, Role.ADMINISTRATOR, Role.CONTENT_MANAGER].includes(user.role)) {
    throw new Error("The account does not have an administrator role. No recovery code was issued.");
  }

  const recoveryCode = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(recoveryCode).digest("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  await prisma.$transaction([
    prisma.adminPasswordResetToken.deleteMany({ where: { userId: user.id } }),
    prisma.adminPasswordResetToken.create({
      data: { userId: user.id, tokenHash, expiresAt }
    })
  ]);

  console.log(`One-time admin recovery code (expires in 15 minutes):\n${recoveryCode}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Could not issue an admin recovery code.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
