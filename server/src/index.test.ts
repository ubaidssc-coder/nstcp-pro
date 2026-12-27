import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "./index";

describe("NSCT API", () => {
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
});
