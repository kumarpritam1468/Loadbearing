# Run Guide

How to install, run, test and deploy the System Design Simulator **as it exists right now**.

> **Maintenance rule (from [PLAN.md](PLAN.md) §0):** update this guide at the end of every step that adds or changes a command, script, environment variable, port, service, prerequisite, version, deploy step or troubleshooting fix. Mark each section *(planned)* until it has been run and verified, then change it to *(working)*. Delete instructions that no longer work.

**Current state (2026-12-04):** Phases 0 to 2 are built. The engine runs from the command line and the web app is a diagram editor; the editor cannot run a simulation yet (Play, Pause and Reset are disabled). Next step is **3.1, worker host**. Sections marked *(planned)* have not been verified.

---

## 1. Prerequisites *(working)*

| Tool | Version | Check | Notes |
|------|---------|-------|-------|
| Node.js | 24+ (`.nvmrc`) | `node -v` | `nvm use` / `fnm use` are optional if your Node is already 24+ |
| pnpm | 10.26.2 (`packageManager`) | `pnpm -v` | `corepack enable` installs the pinned version |
| Docker Desktop | recent | `docker compose version` | Needed for Postgres from step 0.3 |
| Git | any recent | `git --version` | |
| Terraform | later (Phase 8) | `terraform -version` | Not needed for the MVP |

Verified with:
```
node:   24.9.0
pnpm:   10.26.2
docker: 29.10.1 (compose 5.8.1)
```
TypeScript is held at 6.0.x: typescript-eslint does not support 7 yet.

---

## 2. First-time setup *(working, except the Prisma line)*

```bash
git clone <repo-url> system-design-simulator   # no remote yet
cd system-design-simulator
nvm use                    # optional, reads .nvmrc
corepack enable            # pins pnpm
pnpm install
cp apps/web/.env.example apps/web/.env.local
cp apps/api/.env.example apps/api/.env
pnpm db:up                 # starts Postgres 17 + Adminer, waits until healthy
# pnpm --filter api prisma migrate dev           # from step 6.1
pnpm dev
```

Open http://localhost:3000.

---

## 3. Daily development *(working)*

```bash
pnpm db:up        # if you need the API/database
pnpm dev          # builds libraries, then runs web, api and library watchers
```

Run a single workspace:
```bash
pnpm --filter web dev
pnpm --filter api dev                  # build the libraries first (pnpm build)
pnpm --filter @sds/sim-engine exec vitest   # watch mode
```

---

## 4. Scripts *(working unless the step is later than 1.8)*

| Command | What it does | Added in |
|---------|--------------|----------|
| `pnpm dev` | Web + API in watch mode | 0.2 |
| `pnpm build` | Build every workspace | 0.1 |
| `pnpm lint` | ESLint across the repo | 0.1 |
| `pnpm typecheck` | `tsc --noEmit` across the repo | 0.1 |
| `pnpm test` | Unit tests (Vitest everywhere; web tests cover the store, persistence and form fields) | 0.2 |
| `pnpm format` | Prettier write | 0.1 |
| `pnpm db:up` / `pnpm db:down` | Start / stop local Postgres + Adminer | 0.3 |
| `pnpm db:reset` | Drop and recreate the local DB, rerun migrations | 6.1 |
| `pnpm sim:run <file> [--duration 60s] [--seed 42] [--warmup 5s] [--json]` | Run a diagram headless and print a summary | 1.8 |
| `pnpm sim:bench` | Engine throughput benchmark (events/sec) | 1.8 |
| `pnpm test:e2e` | Playwright end-to-end tests | 7.1 |

---

## 5. Services and ports *(working)*

| Service | URL | Started by |
|---------|-----|------------|
| Web (Next.js) | http://localhost:3000 | `pnpm dev` |
| API (NestJS) | http://localhost:4000 | `pnpm dev` |
| API health | http://localhost:4000/health | |
| PostgreSQL | `localhost:5432` | `pnpm db:up` |
| Adminer (DB UI) | http://localhost:8080 | `pnpm db:up` |

---

## 6. Environment variables *(planned)*

### apps/web (`.env.local`)
| Variable | Example | Purpose | Added in |
|----------|---------|---------|----------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | Where the web app calls the API | 6.3 |

### apps/api (`.env`)
| Variable | Example | Purpose | Added in |
|----------|---------|---------|----------|
| `PORT` | `4000` | API port | 0.2 |
| `DATABASE_URL` | `postgresql://sds:sds@localhost:5432/sds` | Prisma connection | 0.3 / 6.1 |
| `WEB_ORIGIN` | `http://localhost:3000` | CORS allow-list | 6.2 |

Never commit `.env` files. Keep `.env.example` in sync whenever you add a variable.

---

## 7. Database *(start/stop working; Prisma commands planned for step 6.1)*

```bash
pnpm db:up                                    # start
pnpm db:down                                  # stop (data kept in a Docker volume)
docker compose -f infra/docker-compose.yml down -v   # stop and DELETE all local data
pnpm --filter api prisma migrate dev --name <change>   # create a migration
pnpm --filter api prisma studio               # browse data
```

Adminer login: system `PostgreSQL`, server `postgres`, user `sds`, password `sds`, database `sds`. These are local-only credentials; both ports bind to `127.0.0.1`.

---

## 8. Testing *(unit and validation suites working; API e2e and Playwright planned)*

```bash
pnpm test                               # all unit tests
pnpm build                              # engine tests need @sds/shared built first
pnpm --filter @sds/sim-engine test      # engine only (a few seconds; run constantly)
pnpm --filter @sds/sim-engine exec vitest run validation --disableConsoleIntercept   # prints theory vs simulated
pnpm --filter api test:e2e              # API against Docker Postgres (step 6.1)
pnpm test:e2e                           # Playwright (step 7.1)
pnpm test:e2e --headed --debug          # watch Playwright drive the browser
```

CI (`.github/workflows/ci.yml`) runs: install → format check → lint → typecheck → test → build. It passes locally and on GitHub (first run 2026-12-04). To reproduce CI locally:
```bash
pnpm install --frozen-lockfile && pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

---

## 9. Running the simulation without the UI *(working)*

```bash
pnpm sim:run packages/shared/fixtures/db-undersized.json --duration 60s --seed 42
```

| Flag | Meaning | Default |
|---|---|---|
| `--duration` | Simulated time (`500ms`, `60s`, `5m`) | the diagram's `durationMs` |
| `--seed` | Random seed | the diagram's `seed` |
| `--warmup` | Excluded from the summary | the diagram's `warmupMs` (5 s) |
| `--json` | Print the summary as JSON | off |

Paths are relative to the repository root. Fixtures: `simple-chain`, `url-shortener`, `db-undersized` in `packages/shared/fixtures/`. The output is a per-box table, overall throughput/goodput/errors/percentiles and the bottleneck. Client rows describe whole requests; other rows count attempts at that box.

Benchmark:
```bash
pnpm sim:bench
```

When the UI later shows something surprising, run the same diagram and seed here first: if the CLI agrees, the bug is in the engine; if not, it is in the worker or renderer.

---

## 10. Using and debugging the editor *(working; worker and frame-rate notes planned)*

| Action | How |
|---|---|
| Add a box | Drag it from the left panel, or click it |
| Connect | Drag from the dot on a box's right side to the dot on another's left |
| Edit | Click a box or connection; the inspector is on the right. Enter or leaving the field applies, Escape cancels |
| Select several | Shift-drag a rectangle, or ⌘/Ctrl-click |
| Delete | Backspace or Delete |
| Undo / redo | ⌘/Ctrl Z, ⌘/Ctrl Shift Z (outside text fields) |
| Try a sample | **Import** → a file in `packages/shared/fixtures/` |

**Local state:** the diagram autosaves to `localStorage` under `sds:diagram`. To start clean, press **Clear**, or run `localStorage.removeItem('sds:diagram')` in the console and reload. If a saved diagram can't be read, its text is kept under `sds:diagram-unreadable`. Undo history and panel layout are not saved.

Run the web app alone (the editor needs no API or database):
```bash
pnpm --filter @sds/shared build && pnpm --filter web dev
```

Planned for Phase 3:
- **Web Worker (step 3.1):** Chrome DevTools → Sources → the worker appears under "Threads".
- **Frame rate (step 3.2):** DevTools → Performance → record 5 s while playing.
- **Determinism:** set a fixed seed in the run bar to reproduce a bug exactly.

---

## 11. Adding a scenario *(planned, step 5.3)*

1. Add `packages/scenarios/<name>.json` (validated by the zod scenario schema).
2. Register it in `packages/scenarios/index.ts`.
3. Run `pnpm sim:run packages/scenarios/<name>.json` and check it fails its goal as shipped.
4. Apply the intended fix and check it passes.

---

## 12. Production build and deploy *(planned, step 7.2)*

```bash
pnpm build
pnpm --filter web start          # serve production web build locally
pnpm --filter api start:prod     # serve production api build locally
```

| Part | Host | Notes |
|------|------|-------|
| Web | Vercel | Root `apps/web`; set `NEXT_PUBLIC_API_URL` |
| API | Fly.io / Render / Railway (Docker) | Runs `prisma migrate deploy` on release; health check `/health` |
| DB | Neon / Supabase | Copy its connection string to `DATABASE_URL` |

Rollback: redeploy the previous build from the host's dashboard; migrations must be backwards compatible for one release.

---

## 13. Demo GIF *(planned, step 7.3)*

Storyboard and recording steps go here once decided (tool, resolution, frame rate, where the file lives).

---

## 14. Troubleshooting

Add an entry every time something costs you more than 10 minutes.

| Symptom | Cause | Fix |
|---------|-------|-----|
| `Cannot find module '@sds/shared'` when testing or typechecking one package | Libraries are consumed from `dist/` | `pnpm build` first (root `pnpm test` and `pnpm typecheck` do this for you) |
| `apps/web/AGENTS.md` appears or changes | `next dev` writes it | Keep it; deleting it only brings it back |
| `pnpm db:up` fails on port 5432 | Another Postgres is running | Stop it, or change the port in `infra/docker-compose.yml` and `DATABASE_URL` |

---

## 15. Changelog

| Date | Step | Change to this guide |
|------|------|----------------------|
| 2026-12-04 | — | Initial guide written from the plan (all sections planned). |
| 2026-12-04 | 2.1–2.4 | Editor usage and local state; CI confirmed on GitHub. |
| 2026-12-04 | 0.1–1.8 | Setup, scripts, ports, database, testing and CLI verified and updated. |
