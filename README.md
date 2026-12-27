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
3. Copy `server/.env.example` to `server/.env` and set `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, and `JWT_SECRET`.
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

## Vercel and Neon deployment

Set the Vercel project root directory to the repository root. `vercel.json` builds the Express API and React client, serves the Vite output from `client/dist`, and routes `/api/*` to the Express function.

Connect the Neon database resource to the Vercel project with the standard (unprefixed) environment variable names. Configure:

- `DATABASE_URL`: Neon pooled connection string for application traffic.
- `DATABASE_URL_UNPOOLED`: Neon direct (non-pooled) connection string for Prisma migrations.
- `JWT_SECRET`: a private, randomly generated secret.
- `CLIENT_ORIGIN`: optional; set the public frontend origin if CORS must allow a custom domain. Vercel preview domains and same-origin requests are allowed automatically.

The Vercel build command applies committed Prisma migrations before building the app. Enable Neon preview branching for Preview deployments so migrations run against an isolated branch; Production uses the Neon production branch. Add `JWT_SECRET` privately in Vercel for Production (and Preview if used).

For manual local deployment, apply migrations with:

```bash
npm run prisma:deploy -w server
```

Never commit database connection strings or production secrets.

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
