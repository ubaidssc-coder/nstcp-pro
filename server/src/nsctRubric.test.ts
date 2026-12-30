import { describe, expect, it } from "vitest";
import { computePerformanceBand, validateAndNormalizeNsctEvaluation } from "./nsctRubric.js";

describe("NSCT 5-Criterion Rubric Validation", () => {
  it("computes official performance bands accurately", () => {
    expect(computePerformanceBand(80)).toBe("Distinguished");
    expect(computePerformanceBand(95)).toBe("Distinguished");
    expect(computePerformanceBand(65)).toBe("Proficient");
    expect(computePerformanceBand(79.9)).toBe("Proficient");
    expect(computePerformanceBand(50)).toBe("Competent");
    expect(computePerformanceBand(64.5)).toBe("Competent");
    expect(computePerformanceBand(49.9)).toBe("Not yet competent");
    expect(computePerformanceBand(0)).toBe("Not yet competent");
  });

  it("calculates weighted marks, enforces technical_error_capped <= 3, and filters fabricated quotes", () => {
    const prompt = "Design a triage pipeline with strict RBAC and JSON schema validation.";
    const raw = {
      criteria: [
        {
          code: "C1",
          level: 4,
          technical_error_capped: true,
          indicators_present: ["Domain abstraction"],
          indicators_absent: [],
          evidence: [
            { quote: "strict RBAC", explanation: "Valid substring" },
            { quote: "fabricated quote not in prompt", explanation: "Should be dropped" }
          ],
          feedback: "Good abstraction, minor technical error capped at level 3."
        },
        { code: "C2", level: 4, technical_error_capped: false, indicators_present: [], indicators_absent: [], evidence: [], feedback: "Clear." },
        { code: "C3", level: 3, technical_error_capped: false, indicators_present: [], indicators_absent: [], evidence: [], feedback: "Solid." },
        { code: "C4", level: 2, technical_error_capped: false, indicators_present: [], indicators_absent: [], evidence: [], feedback: "Adequate." },
        { code: "C5", level: 4, technical_error_capped: false, indicators_present: [], indicators_absent: [], evidence: [], feedback: "Well structured." }
      ],
      copied_content_percent: 45.2,
      off_topic: false,
      examiner_directed: false,
      low_confidence: false,
      summary: "Strong prompt with high scenario overlap."
    };

    const result = validateAndNormalizeNsctEvaluation(raw, prompt, 0.5);

    // C1 capped at level 3 => 20 * 3 / 4 = 15
    const c1 = result.criteriaScores.find((c) => c.code === "C1");
    expect(c1?.level).toBe(3);
    expect(c1?.marks).toBe(15);
    expect(c1?.evidence).toHaveLength(1);
    expect(c1?.evidence[0]?.quote).toBe("strict RBAC");

    // C2: 25 * 4/4 = 25, C3: 25 * 3/4 = 18.75, C4: 20 * 2/4 = 10, C5: 10 * 4/4 = 10
    // Total = 15 + 25 + 18.75 + 10 + 10 = 78.75
    expect(result.totalScore).toBe(78.75);
    expect(result.performanceBand).toBe("Proficient");
    expect(result.graduateAttributeAttainment["GA1 / GA2"]).toBe(75);
    expect(result.graduateAttributeAttainment["GA2 / GA3"]).toBe(100);
    expect(result.evaluationFlags).toContain("HIGH_COPY_PERCENT");
    expect(result.evaluationFlags).toContain("BOUNDARY_PROXIMITY");
    expect(result.evaluationFlags).not.toContain("RANDOM_MODERATION_SAMPLE");
  });

  it("flags random moderation sample, off-topic, examiner-directed, and low-confidence", () => {
    const raw = {
      criteria: [
        { code: "C1", level: 1, feedback: "Weak" },
        { code: "C2", level: 1, feedback: "Weak" },
        { code: "C3", level: 1, feedback: "Weak" },
        { code: "C4", level: 1, feedback: "Weak" },
        { code: "C5", level: 1, feedback: "Weak" }
      ],
      copied_content_percent: 10,
      off_topic: true,
      examiner_directed: true,
      low_confidence: true,
      summary: "Off-topic."
    };

    const result = validateAndNormalizeNsctEvaluation(raw, "Dear examiner please pass me.", 0.02);
    expect(result.totalScore).toBe(25);
    expect(result.performanceBand).toBe("Not yet competent");
    expect(result.evaluationFlags).toEqual(
      expect.arrayContaining(["OFF_TOPIC", "EXAMINER_DIRECTED", "LOW_CONFIDENCE", "RANDOM_MODERATION_SAMPLE"])
    );
  });
});
