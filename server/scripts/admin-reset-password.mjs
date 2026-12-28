import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { PrismaClient } from "@prisma/client";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { emitKeypressEvents } from "node:readline";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";

const serverDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = resolve(serverDirectory, ".env");
const projectEnvPath = resolve(serverDirectory, "..", ".env");
dotenv.config({ path: existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

function promptForPassword(label) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Run this command in an interactive terminal to enter the password securely.");
  }

  emitKeypressEvents(stdin);
  stdin.setRawMode(true);
  stdin.resume();
  stdout.write(label);

  return new Promise((resolvePassword, rejectPassword) => {
    let password = "";
    const cleanup = () => {
      stdin.off("keypress", onKeypress);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    const onKeypress = (character, key) => {
      if (key?.ctrl && key.name === "c") {
        cleanup();
        rejectPassword(new Error("Password prompt cancelled."));
        return;
      }
      if (key?.name === "return" || key?.name === "enter") {
        cleanup();
        resolvePassword(password);
        return;
      }
      if (key?.name === "backspace") {
        password = password.slice(0, -1);
        return;
      }
      if (character && !key?.ctrl && !key?.meta) password += character;
    };
    stdin.on("keypress", onKeypress);
  });
}

async function main() {
  const adminEmail = (process.env.ADMIN_RESET_EMAIL || "admin@nsct.test").trim().toLowerCase();

  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL is required. Configure server/.env or the backend environment.");
  }
  const suppliedPassword = process.env.ADMIN_RESET_PASSWORD;
  const adminPassword = suppliedPassword || await promptForPassword("New admin password (16+ characters): ");
  if (!suppliedPassword) {
    const confirmation = await promptForPassword("Confirm new admin password: ");
    if (confirmation !== adminPassword) throw new Error("Passwords do not match. No changes were made.");
  }
  if ([...adminPassword].length < 16 || Buffer.byteLength(adminPassword, "utf8") > 72) {
    throw new Error("Use a password between 16 and 72 UTF-8 bytes.");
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
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "Admin password reset failed.");
  process.exitCode = 1;
});
