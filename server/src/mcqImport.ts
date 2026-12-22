export type ImportedMcq = {
  statement: string;
  options: Array<{ label: string; text: string; isCorrect: boolean }>;
  explanation?: string;
  questionNumber: string;
  lineNumber: number;
};

export function parseMcqText(content: string): ImportedMcq[] {
  const lines = content.replace(/\r/g, "").split("\n");
  const blocks: Array<{ number: string; lineNumber: number; lines: string[] }> = [];
  let current: (typeof blocks)[number] | undefined;

  for (const [index, line] of lines.entries()) {
    const header = /^Q(\d+)\.\s*(.+)$/i.exec(line.trim());
    if (header) {
      if (current) blocks.push(current);
      current = { number: header[1], lineNumber: index + 1, lines: [header[2].trim()] };
    } else if (current) {
      current.lines.push(line);
    } else if (line.trim()) {
      throw new Error(`Expected a question header such as "Q1. ..." on line ${index + 1}`);
    }
  }
  if (current) blocks.push(current);
  if (!blocks.length) throw new Error("The selected file contains no questions");
  if (blocks.length > 500) throw new Error("Import at most 500 questions at a time");

  return blocks.map((block) => {
    const optionRows: Array<{ label: string; text: string; isCorrect: boolean }> = [];
    const statementLines: string[] = [];
    const explanationLines: string[] = [];
    let explanationStarted = false;

    for (const line of block.lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^Explanation:\s*/i.test(trimmed)) {
        explanationStarted = true;
        explanationLines.push(trimmed.replace(/^Explanation:\s*/i, "").trim());
        continue;
      }
      if (explanationStarted) {
        explanationLines.push(trimmed);
        continue;
      }

      const option = /^([A-D])\)\s*(.+?)\s*$/i.exec(trimmed);
      if (option) {
        const markedCorrect = /@\s*$/.test(option[2]);
        const text = option[2].replace(/\s*@\s*$/, "").trim();
        if (!text) throw new Error(`Question ${block.number} has an empty option`);
        optionRows.push({ label: option[1].toUpperCase(), text, isCorrect: markedCorrect });
      } else if (optionRows.length) {
        throw new Error(`Question ${block.number} has unexpected content after its options`);
      } else {
        statementLines.push(trimmed);
      }
    }

    const statement = statementLines.join(" ").trim();
    const labels = optionRows.map((option) => option.label).sort();
    if (!statement) throw new Error(`Question ${block.number} has no question text`);
    if (optionRows.length !== 4 || labels.join("") !== "ABCD") {
      throw new Error(`Question ${block.number} must contain exactly one each of options A, B, C and D`);
    }
    if (optionRows.filter((option) => option.isCorrect).length !== 1) {
      throw new Error(`Question ${block.number} must mark exactly one correct option with @`);
    }

    return {
      statement,
      options: optionRows,
      explanation: explanationLines.join(" ").trim() || undefined,
      questionNumber: block.number,
      lineNumber: block.lineNumber
    };
  });
}
