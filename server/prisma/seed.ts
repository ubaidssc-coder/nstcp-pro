import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient, Difficulty, CognitiveLevel, VerificationStatus } from "@prisma/client";

const serverDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverEnvPath = path.resolve(serverDirectory, ".env");
const projectEnvPath = path.resolve(serverDirectory, "..", ".env");
dotenv.config({ path: fs.existsSync(serverEnvPath) ? serverEnvPath : projectEnvPath });

const prisma = new PrismaClient();

async function main() {
  const adminPassword = await bcrypt.hash("Admin123!", 12);
  await prisma.user.upsert({
    where: { email: "admin@nsct.test" },
    update: {},
    create: { email: "admin@nsct.test", passwordHash: adminPassword, fullName: "NSCT Administrator", role: "SUPER_ADMIN", emailVerified: true }
  });

  const studentPassword = await bcrypt.hash("Student123!", 12);
  await prisma.user.upsert({
    where: { email: "student@nsct.test" },
    update: {},
    create: {
      email: "student@nsct.test",
      passwordHash: studentPassword,
      fullName: "Demo Student",
      role: "STUDENT",
      emailVerified: true,
      studentProfile: { create: { currentSemester: 6, graduationYear: 2027 } }
    }
  });

  const syllabus = await prisma.syllabusVersion.upsert({
    where: { name_effectiveYear: { name: "NSCT 2026", effectiveYear: 2026 } },
    update: {},
    create: { name: "NSCT 2026", effectiveYear: 2026, active: true }
  });
  const coreSection = await prisma.section.upsert({
    where: { syllabusVersionId_name: { syllabusVersionId: syllabus.id, name: "Section I - Computing Core" } },
    update: {},
    create: { syllabusVersionId: syllabus.id, name: "Section I - Computing Core", sortOrder: 1 }
  });
  const supportingSection = await prisma.section.upsert({
    where: { syllabusVersionId_name: { syllabusVersionId: syllabus.id, name: "Supporting Preparation" } },
    update: {},
    create: { syllabusVersionId: syllabus.id, name: "Supporting Preparation", sortOrder: 2 }
  });

  const subjectNames = [
    "Programming Fundamentals", "Object-Oriented Programming", "Database Systems",
    "Data Structures", "Information Security / Cyber Security",
    "Artificial Intelligence and Machine Learning", "Computer Networks",
    "Software Engineering", "Operating Systems", "Analysis of Algorithms"
  ];
  const topicNames: Record<string, string[]> = {
    "Programming Fundamentals": ["Control Structures", "Functions", "Arrays"],
    "Object-Oriented Programming": ["Classes and Objects", "Inheritance", "Polymorphism"],
    "Database Systems": ["Relational Model", "SQL", "Transactions"],
    "Data Structures": ["Stacks and Queues", "Trees", "Graphs"],
    "Information Security / Cyber Security": ["CIA Triad", "Web Security", "Cryptography"],
    "Artificial Intelligence and Machine Learning": ["Search", "Model Evaluation", "Supervised Learning"],
    "Computer Networks": ["OSI Model", "Routing", "TCP/IP"],
    "Software Engineering": ["SDLC", "Requirements", "Design Patterns"],
    "Operating Systems": ["Processes", "CPU Scheduling", "Memory Management"],
    "Analysis of Algorithms": ["Complexity", "Divide and Conquer", "Greedy Algorithms"]
  };

  for (const [index, name] of subjectNames.entries()) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    const subject = await prisma.subject.upsert({
      where: { slug },
      update: { overview: `Preparation coverage for ${name}.` },
      create: {
        name,
        slug,
        overview: `Preparation coverage for ${name}.`,
        sectionId: coreSection.id,
        weightage: 10
      }
    });
    for (const topicName of topicNames[name]) {
      await prisma.topic.upsert({
        where: { subjectId_name: { subjectId: subject.id, name: topicName } },
        update: {},
        create: { subjectId: subject.id, name: topicName, objective: `Understand and apply ${topicName} concepts.` }
      });
    }
  }

  for (const name of ["Web Development", "Problem Solving and Analytical Skills"]) {
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
    await prisma.subject.upsert({
      where: { slug },
      update: { overview: `Supporting preparation for ${name}.` },
      create: { name, slug, overview: `Supporting preparation for ${name}.`, sectionId: supportingSection.id, weightage: 5 }
    });
  }

  const os = await prisma.subject.findUnique({ where: { slug: "operating-systems" } });
  const db = await prisma.subject.findUnique({ where: { slug: "database-systems" } });
  const algo = await prisma.subject.findUnique({ where: { slug: "analysis-of-algorithms" } });
  const questions = [
    {
      subject: os,
      topicName: "CPU Scheduling",
      statement: "Which scheduling algorithm can cause starvation for lower-priority processes?",
      options: ["Round robin", "Priority scheduling", "First-come, first-served", "Shortest remaining time"],
      correct: 1,
      explanation: "In priority scheduling, a continuously arriving stream of higher-priority processes can prevent a lower-priority process from receiving the CPU.",
      difficulty: "INTERMEDIATE" as Difficulty,
      cognitive: "APPLICATION" as CognitiveLevel
    },
    {
      subject: db,
      topicName: "SQL",
      statement: "Which SQL clause filters rows after aggregation has been performed?",
      options: ["WHERE", "HAVING", "GROUP BY", "ORDER BY"],
      correct: 1,
      explanation: "HAVING filters grouped results after aggregation, whereas WHERE filters individual rows before grouping.",
      difficulty: "INTERMEDIATE" as Difficulty,
      cognitive: "UNDERSTANDING" as CognitiveLevel
    },
    {
      subject: algo,
      topicName: "Complexity",
      statement: "An algorithm loops over n elements and, for each, performs a binary search over n elements. What is the resulting time complexity?",
      options: ["O(n)", "O(n log n)", "O(n squared)", "O(log n)"],
      correct: 1,
      explanation: "Each binary search costs O(log n), and the outer n iterations multiply this by n, producing O(n log n).",
      difficulty: "ADVANCED" as Difficulty,
      cognitive: "APPLICATION" as CognitiveLevel
    }
  ];

  for (const item of questions) {
    if (!item.subject) continue;
    const topic = await prisma.topic.findFirst({ where: { subjectId: item.subject.id, name: item.topicName } });
    const existing = await prisma.question.findFirst({ where: { statement: item.statement } });
    if (existing) continue;
    await prisma.question.create({
      data: {
        subjectId: item.subject.id,
        topicId: topic?.id,
        difficulty: item.difficulty,
        cognitiveLevel: item.cognitive,
        statement: item.statement,
        explanation: item.explanation,
        learningObjective: `Apply knowledge of ${item.topicName}.`,
        sourceReference: "Original NSCT PRO review-set question",
        verificationStatus: "PUBLISHED" as VerificationStatus,
        distractorExplanation: JSON.stringify({
          "0": "This choice describes a different scheduling or query behavior.",
          "2": "This choice does not directly explain the described condition.",
          "3": "This choice is not the correct general-case answer."
        }),
        options: {
          create: item.options.map((text, index) => ({ label: String.fromCharCode(65 + index), text, isCorrect: index === item.correct }))
        }
      }
    });
  }

  const mcqFiles = [
    { fileName: "Data_Structures_200_MCQs.txt", slug: "data-structures" },
    { fileName: "Analysis_of_Algorithms_200_MCQs.txt", slug: "analysis-of-algorithms" },
    { fileName: "AI_and_Machine_Learning_200_MCQs.txt", slug: "artificial-intelligence-and-machine-learning" },
    { fileName: "Computer_Networks_200_MCQs.txt", slug: "computer-networks" },
    { fileName: "Database_Systems_200_MCQs.txt", slug: "database-systems" },
    { fileName: "Software_Engineering_200_MCQs.txt", slug: "software-engineering" },
    { fileName: "Programming_Fundamentals_MCQs.txt", slug: "programming-fundamentals" },
    { fileName: "Object_Oriented_Programming_MCQs.txt", slug: "object-oriented-programming" },
    { fileName: "Information_Security_MCQs.txt", slug: "information-security-cyber-security" },
    { fileName: "Operating_Systems_MCQs.txt", slug: "operating-systems" },
    { fileName: "Web_Development_MCQs.txt", slug: "web-development" },
    { fileName: "Problem_Solving_and_Analytical_Skills_MCQs.txt", slug: "problem-solving-and-analytical-skills" }
  ];

  let importedCount = 0;
  for (const mcqFile of mcqFiles) {
    const subject = await prisma.subject.findUnique({ where: { slug: mcqFile.slug } });
    if (!subject) {
      console.warn(`Skipping ${mcqFile.fileName}: subject ${mcqFile.slug} was not found.`);
      continue;
    }

    const topics = await prisma.topic.findMany({
      where: { subjectId: subject.id },
      orderBy: { name: "asc" }
    });
    const mcqDir = fs.existsSync(path.resolve(process.cwd(), "mcqs"))
      ? path.resolve(process.cwd(), "mcqs")
      : path.resolve(process.cwd(), "..", "mcqs");
    const filePath = path.join(mcqDir, mcqFile.fileName);
    if (!fs.existsSync(filePath)) {
      console.warn(`Skipping ${mcqFile.fileName}: file not found.`);
      continue;
    }
    const text = fs.readFileSync(filePath, "utf8").replace(/\r/g, "");
    const questionMatches = [...text.matchAll(/^Q(\d+)\.\s*(.+)$/gm)];

    for (let questionIndex = 0; questionIndex < questionMatches.length; questionIndex++) {
      const match = questionMatches[questionIndex];
      const blockStart = match.index ?? 0;
      const nextStart = questionMatches[questionIndex + 1]?.index ?? text.length;
      const block = text.slice(blockStart, nextStart);
      const statement = match[2].trim();
      const optionMatches = [...block.matchAll(/^([A-D])\)\s*(.+?)\s*$/gm)];
      if (!statement || optionMatches.length !== 4) continue;

      const existing = await prisma.question.findFirst({ where: { statement } });
      if (existing) continue;

      let correctOptionIndex = -1;
      const options = optionMatches.map((optionMatch, index) => {
        const marked = /@\s*$/.test(optionMatch[2]);
        const optionText = optionMatch[2].replace(/\s*@\s*$/, "").trim();
        if (marked) correctOptionIndex = index;
        return { label: String.fromCharCode(65 + index), text: optionText, isCorrect: marked };
      });
      if (correctOptionIndex < 0) continue;

      const difficulty: Difficulty =
        questionIndex < 140 ? "INTERMEDIATE" :
        questionIndex < 190 ? "ADVANCED" :
        "EXPERT";
      const cognitive: CognitiveLevel =
        questionIndex % 3 === 0 ? "UNDERSTANDING" :
        questionIndex % 3 === 1 ? "APPLICATION" :
        "ANALYSIS";
      const topic = topics.length > 0 ? topics[questionIndex % topics.length] : undefined;

      await prisma.question.create({
        data: {
          subjectId: subject.id,
          topicId: topic?.id,
          difficulty,
          cognitiveLevel: cognitive,
          statement,
          explanation: `The marked option is the correct answer: ${options[correctOptionIndex].text}.`,
          learningObjective: `Apply and understand key concepts in ${subject.name}.`,
          sourceReference: `MCQ file: ${mcqFile.fileName}, Q${match[1]}`,
          verificationStatus: "PUBLISHED",
          distractorExplanation: "{}",
          options: { create: options }
        }
      });
      importedCount++;
    }
  }

  console.log(`Imported ${importedCount} MCQs from the mcqs folder.`);

  const programmeNames = [
    "BS Computer Science", "BS Software Engineering", "BS Artificial Intelligence",
    "BS Data Science", "BS Cyber Security", "BS Bioinformatics",
    "BS Information Systems", "BS Multimedia and Gaming",
    "BS Information Technology", "BS Computer Engineering"
  ];
  for (const name of programmeNames) {
    await prisma.degreeProgram.upsert({ where: { name }, update: {}, create: { name } });
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
