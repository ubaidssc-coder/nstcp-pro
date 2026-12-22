import { describe, expect, it } from "vitest";
import { parseMcqText } from "./mcqImport.js";

describe("parseMcqText", () => {
  it("parses marked answers, CRLF files, and optional explanations", () => {
    const questions = parseMcqText([
      "Q12. What is the result?",
      "A) One",
      "B) Two @",
      "C) Three",
      "D) Four",
      "Explanation: Two is the correct result."
    ].join("\r\n"));

    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({
      questionNumber: "12",
      statement: "What is the result?",
      explanation: "Two is the correct result.",
      options: [
        { label: "A", text: "One", isCorrect: false },
        { label: "B", text: "Two", isCorrect: true },
        { label: "C", text: "Three", isCorrect: false },
        { label: "D", text: "Four", isCorrect: false }
      ]
    });
  });

  it("rejects a question without exactly one marked correct answer", () => {
    expect(() => parseMcqText([
      "Q1. Pick one.",
      "A) One",
      "B) Two",
      "C) Three",
      "D) Four"
    ].join("\n"))).toThrow("must mark exactly one correct option");
  });

  it("rejects content that does not start with a question header", () => {
    expect(() => parseMcqText("Some text")).toThrow('Expected a question header');
  });
});
