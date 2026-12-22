# NSCT PRO Architecture and Roadmap

## System boundaries

- `client/`: public site, authenticated student experience, practice engine and administration UI.
- `server/`: REST API, JWT/RBAC authorization, server-side scoring and PostgreSQL persistence.
- `server/prisma/`: normalized relational schema and repeatable seed data.

## Core data flows

1. Students register or authenticate through the API.
2. The API loads configurable syllabus subjects and topics.
3. Practice and examination engines receive only the question statement and options.
4. The server validates every submitted option against the persisted answer key.
5. Quiz and answer records are created in a database transaction with topic progress updates.
6. Dashboard analytics read historical records; progress is never reconstructed only in browser storage.

## Security

- Passwords use bcrypt cost 12.
- JWT bearer sessions are verified on protected routes.
- Role authorization protects administration endpoints.
- Zod validates registration, login, practice and submission payloads.
- Helmet, CORS and API rate limits provide baseline HTTP protection.
- Prisma parameterization prevents SQL injection.

## Database strategy

Principal entities include users, profiles, universities, degree programmes, syllabus versions, sections, subjects, topics, subtopics, questions, options, reviews, quizzes, attempts, answers, mocks, progress records, recommendations and audit logs. Every attempt retains historical answers.

Examination submission must use a server transaction; the implementation updates attempt status and answer records atomically.

## Implementation roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Architecture, design system and Prisma schema | Complete |
| 2 | Authentication and RBAC | Complete |
| 3 | Subjects, topics and syllabus administration | Baseline complete |
| 4 | MCQ CRUD, review and publication | Baseline complete |
| 5 | Practice and timed examination engine | Practice complete; mock blueprint APIs can extend the existing attempt models |
| 6 | Persistent dashboard progress | Complete |
| 7 | Administrator dashboard and analytics | Baseline complete |
| 8 | Rule-based recommendations | Topic weakness endpoint complete |
| 9 | Security, tests and performance | In progress |
| 10 | Deployment documentation | Complete |

## Next production milestones

1. Add dedicated quiz and mock examination blueprint repositories.
2. Add CSV import, PDF/CSV exports and institutional reporting.
3. Add email verification and password-reset providers.
4. Add question duplicate detection and independent key validation workflows.
5. Add Playwright end-to-end coverage and CI/CD.
6. Add observability, managed secrets and database backup policies.
