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
3. Copy `server/.env.example` to `server/.env` and replace its placeholders with your PostgreSQL connection strings and a private `JWT_SECRET`. Never commit `server/.env`.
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

The Prisma schema at `server/prisma/schema.prisma` reads `DATABASE_URL` for application connections and `DATABASE_URL_UNPOOLED` for migrations. Backend startup loads `server/.env` relative to the server files, regardless of the process working directory; process environment variables take precedence. If `server/.env` is absent, a root `.env` is used as a fallback.

Use this format in the backend environment, replacing every placeholder with values from your PostgreSQL provider:

```dotenv
DATABASE_URL="postgresql://USERNAME:PASSWORD@HOST:5432/DATABASE_NAME?schema=public"
DATABASE_URL_UNPOOLED="postgresql://USERNAME:PASSWORD@HOST:5432/DATABASE_NAME?schema=public"
```

Do not use `localhost` unless PostgreSQL is running on the same machine as the backend. The repository cannot determine whether your EC2 database is local, RDS, Neon, or another external service; use the actual endpoint and credentials assigned to your deployment.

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

## AWS EC2 deployment

The frontend uses `VITE_API_URL` when it points to a non-local API. A Vite dev server opened through the EC2 public IP derives the API host from the page hostname, even if an old local `.env.local` still points to `localhost`. For a production Vite build, set the public API URL at build time:

```bash
VITE_API_URL="http://52.64.182.140:4000/api" npm run build -w client
```

Keep PostgreSQL credentials and `JWT_SECRET` only in the backend environment (`server/.env` or the backend service configuration). On EC2, configure `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `JWT_SECRET`, `CLIENT_ORIGIN=http://52.64.182.140:5173`, and `PORT=4000`. `CLIENT_ORIGIN` also accepts comma-separated origins for local development. The API health check at `/api/health` executes a database query to verify connectivity.

From the repository root on EC2, create the backend environment file only if it does not already exist:

```bash
if [ ! -f server/.env ]; then cp server/.env.example server/.env; fi
nano server/.env
```

Replace the placeholders with the real values from your database provider. Do not copy local-development credentials to EC2. Then validate the schema, check the database/migration state, and apply pending migrations:

```bash
npm install
npm run prisma:generate -w server
npm exec -w server -- prisma migrate status --schema prisma/schema.prisma
npm run prisma:deploy -w server
```

`prisma migrate status` checks connectivity and migration state; `prisma migrate deploy` applies only pending committed migrations and does not reset tables or delete records. If status reports an existing database with an untracked/baseline schema, stop and reconcile its migration history before deploying. The project has an initial migration at `server/prisma/migrations/20261222214000_init`; do not use `db push` or reset commands against a database containing data.

The backend, build, seed, and migration scripts load the server environment relative to their own file locations, so they work when invoked from the repository root. To run the current Vite development setup, start both services with:

```bash
npm run dev
```

### Reset an existing admin password

If an admin is locked out, run this one-time server-side command on the deployment host. It changes only the password of an existing, active administrator; it does not create accounts, enable accounts, or grant roles. By default it targets `admin@nsct.test`; set `ADMIN_RESET_EMAIL` in the shell first to target a different existing administrator.

Enter a new, unique password at the hidden prompt. The value is passed only to the command environment and is not written to the repository or `.env`:

```bash
read -r -s -p "New admin password: " ADMIN_RESET_PASSWORD
printf '\n'
export ADMIN_RESET_PASSWORD
npm run admin:reset-password -w server
reset_status=$?
unset ADMIN_RESET_PASSWORD
if [ "$reset_status" -ne 0 ]; then echo "Admin password reset failed."; fi
```

The command loads `server/.env` (or the root `.env` fallback) and must use the same database as the running backend. It requires a password of at least 16 characters. If the account is missing, inactive, or not already an administrator, it stops without changing the account. Never commit or send the password through chat.

For a production build, pass the public API URL at build time, then run the compiled backend and serve `client/dist` with a production web server:

```bash
VITE_API_URL="http://52.64.182.140:4000/api" npm run build
npm run start -w server
```

Allow inbound TCP traffic to ports `5173` and `4000` in the EC2 security group; restrict access to port `4000` to trusted sources where possible.

Test the API and database from the instance with:

```bash
curl http://127.0.0.1:4000/api/health
curl http://52.64.182.140:4000/api/health
curl -i -X POST http://127.0.0.1:4000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{}"
```

The login test should reach the route and return `400` for the intentionally invalid body, rather than `404`.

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
