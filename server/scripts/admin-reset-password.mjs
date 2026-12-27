import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

const adminEmail = process.env.ADMIN_RESET_EMAIL || "admin@nsct.test";
const adminPassword = process.env.ADMIN_RESET_PASSWORD;

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is required. Configure server/.env or the backend environment.");
  process.exit(1);
}
if (!adminPassword || [...adminPassword].length < 16) {
  console.error("Set ADMIN_RESET_PASSWORD to a new password of at least 16 characters.");
  process.exit(1);
}

const prisma = new PrismaClient();

try {
  const user = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!user) {
    throw new Error(`No account found for ${adminEmail}. Verify the database and account email.`);
  }
  if (!user.active) {
    throw new Error("The account is inactive. No changes were made.");
  }
  if (!["SUPER_ADMIN", "ADMINISTRATOR", "CONTENT_MANAGER"].includes(user.role)) {
    throw new Error("The account does not have an administrator role. No changes were made.");
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash }
  });

  console.log("Password reset for the existing active admin account.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Admin password reset failed.");
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
