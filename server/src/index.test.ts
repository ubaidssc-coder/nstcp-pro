import { createHash } from "node:crypto";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import app, { prisma, resolveTrustProxyHops } from "./index";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("NSCT API", () => {
  it("trusts one proxy hop on Vercel unless explicitly configured", () => {
    expect(resolveTrustProxyHops({ VERCEL: "1" })).toBe(1);
    expect(resolveTrustProxyHops({ VERCEL: "1", TRUST_PROXY_HOPS: "2" })).toBe(2);
    expect(resolveTrustProxyHops({})).toBeUndefined();
  });

  it("reports application health", async () => {
    const response = await request(app).get("/api/health");
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
  });

  it("rejects invalid registration data", async () => {
    const response = await request(app).post("/api/auth/register").send({ email: "invalid", password: "1" });
    expect(response.status).toBe(400);

    const loginResponse = await request(app).post("/api/auth/login").send({});
    expect(loginResponse.status).toBe(400);
  });

  it("rejects malformed admin password recovery data", async () => {
    const response = await request(app).post("/api/auth/admin/reset-password").send({
      email: "admin@example.test",
      recoveryCode: "not-a-recovery-code",
      newPassword: "short"
    });

    expect(response.status).toBe(400);
    expect(response.body.error).toBe("Invalid or expired recovery code or reset request.");
  });

  it("resets an active admin password and consumes the recovery code", async () => {
    const recoveryCode = "ab".repeat(32);
    const tokenHash = createHash("sha256").update(recoveryCode).digest("hex");
    const transaction = {
      adminPasswordResetToken: {
        findUnique: vi.fn().mockResolvedValue({
          id: "reset-1",
          userId: "admin-1",
          tokenHash,
          expiresAt: new Date(Date.now() + 60_000),
          usedAt: null,
          user: {
            id: "admin-1",
            email: "admin@example.test",
            role: "SUPER_ADMIN",
            active: true
          }
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        deleteMany: vi.fn().mockResolvedValue({ count: 0 })
      },
      user: { update: vi.fn().mockResolvedValue({}) }
    };
    vi.spyOn(prisma, "$transaction").mockImplementation((async (callback: unknown) => {
      if (typeof callback !== "function") throw new Error("Expected an interactive transaction.");
      return callback(transaction);
    }) as never);

    const response = await request(app).post("/api/auth/admin/reset-password").send({
      email: "ADMIN@example.test",
      recoveryCode,
      newPassword: "A-new-secure-password-123"
    });

    expect(response.status).toBe(200);
    expect(transaction.adminPasswordResetToken.findUnique).toHaveBeenCalledWith({
      where: { tokenHash },
      include: { user: true }
    });
    expect(transaction.adminPasswordResetToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "reset-1", usedAt: null })
    }));
    expect(transaction.user.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "admin-1" },
      data: { passwordHash: expect.any(String) }
    }));
  });

  it("allows the EC2 frontend origin for API requests", async () => {
    const response = await request(app)
      .options("/api/auth/login")
      .set("Origin", "http://52.64.182.140:5173")
      .set("Access-Control-Request-Method", "POST");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://52.64.182.140:5173");
  });

  it("protects the content administration endpoints", async () => {
    const responses = await Promise.all([
      request(app).get("/api/admin/catalog"),
      request(app).get("/api/admin/subjects/subject-1/questions"),
      request(app).get("/api/admin/questions/review"),
      request(app).patch("/api/admin/questions/question-1").send({}),
      request(app).delete("/api/admin/questions/question-1"),
      request(app).post("/api/admin/topics").send({}),
      request(app).post("/api/admin/questions/import").send({}),
      request(app).post("/api/admin/examinations").send({}),
      request(app).get("/api/admin/examination-results"),
      request(app).get("/api/examinations/exam-1"),
      request(app).post("/api/examinations/exam-1/start"),
      request(app).post("/api/examinations/attempts/attempt-1/submit").send({})
    ]);

    expect(responses.map((response) => response.status)).toEqual(Array(12).fill(401));
  });

  it("protects the NSCT examination scheduling and sitting endpoints", async () => {
    const responses = await Promise.all([
      request(app).get("/api/admin/nsct-examinations/overview"),
      request(app).get("/api/admin/nsct-examinations"),
      request(app).post("/api/admin/nsct-examinations").send({}),
      request(app).get("/api/nsct-examinations"),
      request(app).post("/api/nsct-examinations/exam-1/start"),
      request(app).post("/api/nsct-examinations/attempts/attempt-1/submit").send({})
    ]);

    expect(responses.map((response) => response.status)).toEqual(Array(6).fill(401));
  });
});
