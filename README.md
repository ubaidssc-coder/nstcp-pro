# NSCT PRO

NSCT PRO is a full-stack, PostgreSQL-backed national skill competency test preparation platform.

## Stack

- React 19, Vite, TypeScript, Tailwind CSS
- Node.js, Express, TypeScript
- PostgreSQL and Prisma
- JWT authentication, bcrypt password hashing
- Zod validation, Recharts, React Hook Form

## Local setup

1. Install Node.js 20+ and PostgreSQL.
2. Run `npm install`.
3. Copy `server/.env.example` to `server/.env` and set `DATABASE_URL` and `JWT_SECRET`.
4. Copy `client/.env.example` to `client/.env.local`.
5. Run `npm run prisma:migrate -w server`.
6. Run `npm run prisma:seed -w server`.
7. Run `npm run dev`.

The frontend is available at `http://localhost:5173` and the API at `http://localhost:4000`.

Demo accounts:

- Administrator: `admin@nsct.test` / `Admin123!`
- Student: `student@nsct.test` / `Student123!`

## Database migrations

```bash
npm run prisma:generate -w server
npm run prisma:migrate -w server
npm run prisma:seed -w server
```

## API overview

- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/subjects?page=1&pageSize=20`
- `GET /api/subjects/:subjectId/topics`
- `POST /api/practice/start`
- `POST /api/practice/submit`
- `GET /api/dashboard`
- `POST /api/admin/subjects`
- `POST /api/admin/questions`
- `POST /api/admin/questions/:questionId/publish`
- `GET /api/admin/analytics`

Each newly created practice session randomly selects and orders its questions and shuffles the answer options. Correct-answer tracking is based on option IDs, so the shuffled display order does not affect scoring.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for module boundaries, database strategy, security, roadmap and implementation phases.

## Tests

```bash
npm test
npm run build
```
