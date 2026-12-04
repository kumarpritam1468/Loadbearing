# System Design Simulator: Build Plan

A canvas where you draw a system (load balancer, services, queue, cache, database), give each box a capacity and latency, and press play. Simulated requests flow through as animated particles. Queues fill, latency climbs, and the bottleneck turns red. Change a setting, run it again, and compare.

**North star:** the simulation is the product. Drawing tools exist so you can feed it. When a feature competes for time, the one that makes the simulation more accurate, faster or easier to understand wins.

Companion documents:
- [RUN_GUIDE.md](RUN_GUIDE.md): how to install, run, test and deploy the project at its current state.
- [KNOWLEDGE_BASE.md](KNOWLEDGE_BASE.md): the concepts, formulas, design decisions and lessons behind it.

---

## 0. Standing rules (apply to every step)

> **Rule: after every step, update `RUN_GUIDE.md` and `KNOWLEDGE_BASE.md` as required.**
>
> - **RUN_GUIDE.md**: add or change any command, script, environment variable, port, service, prerequisite, dependency version, deploy step or troubleshooting fix the step introduced. Remove anything that no longer works. Move sections from *(planned)* to *(working)* once they've been verified.
> - **KNOWLEDGE_BASE.md**: add the concepts you had to learn, formulas you implemented, design decisions (as an ADR entry), gotchas you hit, and references you used.
> - If a step needs no doc change, record "docs: no change" in the progress log so it was a decision rather than something forgotten.
> - A step is not done until its docs are updated.

**Definition of done for every step:**
1. Code builds; `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
2. The step's "Done when" checks pass.
3. `RUN_GUIDE.md` and `KNOWLEDGE_BASE.md` are updated (see the rule above).
4. The progress tracker (section 6) is ticked and a one-line log entry is added.
5. The owner reviews, stages and commits the work, with a message that names the step, e.g. `step 1.3: service and database nodes`. Assistants do not run `git add` or `git commit` unless asked.

**Working habits**
- Keep steps small (0.5–3 days). If a step grows past that, split it and update this plan.
- Engine first, pixels second. Every simulation behaviour gets a unit test before it gets an animation.
- Same seed + same diagram = same results. Never use `Math.random()` inside the engine.

---

## 1. Scope

### MVP (weeks 1–10)
- Six box types: **Client** (traffic source), **Load Balancer**, **Service**, **Cache**, **Queue**, **Database**.
- Discrete-event simulation in a Web Worker with timeouts, retries, bounded queues and back-pressure.
- Animated particles on a fast canvas layer; nodes show utilisation and queue fill; bottleneck turns red.
- Live charts: throughput, p50/p95/p99 latency, error rate. Compare run A against run B.
- Five built-in scenarios with goals.
- Save and share by link (read-only view + fork).
- Deployed, with a landing page and a 30-second demo GIF.

### After MVP
- Export to Docker Compose and Terraform that actually run.
- Rough monthly AWS cost estimate.
- Live collaboration (Yjs CRDTs).
- Accounts, interview-prep tier, team plan.

### Out of scope for MVP
Accounts/auth, export, cost, collaboration, mobile editing.

---

## 2. Architecture

```
┌──────────────────────────── Browser ─────────────────────────────┐
│                                                                  │
│  Next.js app (apps/web)                                          │
│  ┌────────────┐  ┌──────────────────────────┐  ┌──────────────┐  │
│  │ Palette    │  │ React Flow (nodes/edges) │  │ Inspector    │  │
│  └────────────┘  │ + <canvas> particle layer│  └──────────────┘  │
│                  └────────────▲─────────────┘                    │
│  Zustand store ◄──────────────┤ snapshots + hop events (~15 Hz)  │
│        │ commands             │                                  │
│        ▼                      │                                  │
│  ┌─────────────────────────────────────────┐                     │
│  │ Web Worker: packages/sim-engine         │                     │
│  │ event heap · nodes · metrics · RNG      │                     │
│  └─────────────────────────────────────────┘                     │
└───────────────┬──────────────────────────────────────────────────┘
                │ REST (save / load / fork)
        ┌───────▼────────┐      ┌──────────────┐
        │ NestJS API     │─────►│ PostgreSQL   │
        │ (apps/api)     │      │ diagrams     │
        └────────────────┘      │ (JSONB)      │
                                └──────────────┘
```

**Key decisions** (record each as an ADR in the knowledge base at the step where it's made):
- **Monorepo** (pnpm workspaces + Turborepo) so web, api and engine share one schema.
- **Engine is a pure TypeScript package with no DOM dependencies.** It runs in Node for tests and a CLI, and in a Web Worker in the browser.
- **React Flow for editing; a separate `<canvas>` for particles.** React Flow handles tens of nodes well as DOM. Thousands of particles must not be DOM nodes.
- **The worker sends hop events, not particle positions.** A hop is `{edgeId, tStart, tEnd, status}`. The main thread interpolates positions every frame, which keeps messages small and the animation smooth.
- **Seeded PRNG** for repeatable runs and comparisons.
- **Zod schema in `packages/shared`** is the single source of truth for the diagram format, used by the editor, the engine and API validation.
- **Postgres stores diagrams as JSONB** with a `schemaVersion`, so the format can evolve without migrations for every field.

---

## 3. Repository layout (target)

```
system-design-simulator/
├── apps/
│   ├── web/                 # Next.js (App Router), React, Framer Motion, Zustand, React Flow
│   └── api/                 # NestJS + Prisma
├── packages/
│   ├── shared/              # zod schemas, types, constants, schema migrations
│   ├── sim-engine/          # pure TS discrete-event simulator + CLI
│   ├── scenarios/           # built-in scenario JSON + loader
│   └── config/              # shared tsconfig / eslint presets
├── infra/
│   └── docker-compose.yml   # local Postgres (+ Adminer)
├── .github/workflows/ci.yml
├── PLAN.md
├── RUN_GUIDE.md
└── KNOWLEDGE_BASE.md
```

---

## 4. Step-by-step plan (MVP)

Each step lists: **Goal**, **Tasks**, **Done when**, **Docs** (what to add to RUN_GUIDE / KB). The docs line is the minimum; the standing rule still applies.

### Phase 0: Foundations (week 1)

#### Step 0.1: Monorepo skeleton
- **Goal:** an empty but working workspace.
- **Tasks:** `git init`; pnpm workspace; Turborepo with `build`, `dev`, `lint`, `typecheck`, `test` pipelines; base `tsconfig` (strict); ESLint + Prettier; `.nvmrc`; `.editorconfig`; `.gitignore`.
- **Done when:** `pnpm install && pnpm lint && pnpm typecheck` succeed on an empty repo.
- **Docs:** RUN_GUIDE → prerequisites with exact versions, install steps, root scripts table. KB → ADR-001 (monorepo).

#### Step 0.2: Scaffold apps and packages
- **Goal:** all four workspaces exist and start.
- **Tasks:** `apps/web` (Next.js, TypeScript, Tailwind, Framer Motion); `apps/api` (NestJS, `/health` endpoint); `packages/shared` and `packages/sim-engine` as TS libraries with Vitest. Web imports a constant from `shared` to prove cross-package imports work.
- **Done when:** `pnpm dev` serves web on :3000 and api on :4000; `curl localhost:4000/health` returns ok.
- **Docs:** RUN_GUIDE → ports table, `pnpm dev` / per-app commands. KB → note on how Next.js transpiles workspace packages (`transpilePackages`).

#### Step 0.3: Local infrastructure
- **Goal:** Postgres available locally in one command.
- **Tasks:** `infra/docker-compose.yml` with Postgres and Adminer; `.env.example` for each app; scripts `db:up`, `db:down`.
- **Done when:** `pnpm db:up` starts Postgres and Adminer opens on :8080.
- **Docs:** RUN_GUIDE → Docker steps, env var table, DB reset. KB → none required beyond gotchas.

#### Step 0.4: Continuous integration
- **Goal:** every push is checked.
- **Tasks:** GitHub Actions: install with cache, lint, typecheck, test, build.
- **Done when:** a pull request shows a green check.
- **Docs:** RUN_GUIDE → "what CI runs and how to reproduce it locally".

#### Step 0.5: Diagram schema
- **Goal:** one definition of what a diagram is.
- **Tasks:** in `packages/shared`, zod schemas for `Diagram { schemaVersion, nodes, edges, settings }`, a discriminated union of the six node kinds with their parameters (see KB §4), edge (`from`, `to`, `networkLatency`), and simulation settings (`seed`, `durationMs`, `speed`). Export inferred TS types. Write 3 fixture diagrams.
- **Done when:** fixtures validate; an invalid fixture fails with a readable error.
- **Docs:** KB → data model section, ADR-006 (zod as source of truth).

### Phase 1: Simulation engine (weeks 1–3)

All of this is in `packages/sim-engine`, with no DOM, React or timers. Pure functions plus a class or two, fully unit tested.

#### Step 1.1: DES kernel
- **Goal:** a clock, an event queue and randomness.
- **Tasks:** binary min-heap keyed by `(time, seq)` so ties are FIFO; `Simulation.schedule(at, event)`; `runUntil(tMs)`; seeded PRNG (mulberry32 or xoshiro128**); distributions: constant, uniform, exponential, normal (truncated at 0), lognormal parameterised by mean and p99 or std.
- **Done when:** heap property tests pass; same seed gives identical sequences; 100k samples of each distribution hit the expected mean within 2%.
- **Docs:** KB → DES basics, PRNG choice (ADR-005), distribution formulas.

#### Step 1.2: Requests and routing
- **Goal:** requests travel through the graph and back.
- **Tasks:** `Request { id, rootId, createdAt, deadline, attempt, path[] }`; node interface `onArrive(req)` / `onResponse(req, outcome)`; per-edge network latency; responses unwind along the path, adding latency at each hop; emit hop events for the renderer.
- **Done when:** a Client → Service → Database chain with constant latencies gives exactly the expected end-to-end latency.
- **Docs:** KB → request lifecycle diagram, hop event format.

#### Step 1.3: The six node types
- **Goal:** every box behaves like its real counterpart, simplified.
- **Tasks:**
  - **Client:** arrival process (Poisson at λ RPS; traffic profiles come in 5.1), timeout, retry policy.
  - **Service:** `c` workers, FIFO queue with `maxQueue`, service-time distribution, `replicas`, ordered list of downstream calls.
  - **Database:** connection pool size, separate read/write latency, read ratio, queue for waiting connections.
  - **Load Balancer:** round-robin, random, least-connections, power-of-two-choices; small fixed overhead.
  - **Cache:** hit ratio, hit latency; on a miss, forward downstream and return the combined latency.
  - **Queue (async):** producer gets an immediate ack; consumers (`c`) pull messages; `maxDepth`; reports consumer lag.
- **Done when:** each node has unit tests for its happy path and its overload path.
- **Docs:** KB → §4 "how each component is modelled" (parameters, simplifications, what is not modelled).

#### Step 1.4: Failure behaviour
- **Goal:** overload looks like real overload.
- **Tasks:** bounded queues reject with 503 (back-pressure); client deadlines abandon requests (work downstream may continue and is counted as wasted); retries with exponential backoff and full jitter, capped attempts; retry amplification visible in metrics.
- **Done when:** a test shows a retry storm: at 90% load with aggressive retries and a short timeout, goodput collapses; with a longer timeout, a retry cap and jittered backoff it recovers. (Revised in 1.4: backoff and jitter alone do not rescue sustained load.)
- **Docs:** KB → back-pressure, timeouts, retry storms, metastable failure, backoff formula.

#### Step 1.5: Metrics
- **Goal:** numbers you can trust.
- **Tasks:** fixed windows (default 1 s of sim time); per node: arrivals, completions, rejections, timeouts, time-weighted average queue length, utilisation (busy time / (c × window)), log-bucketed latency histogram → p50/p95/p99; global: end-to-end latency percentiles, throughput, goodput, error rate. Warm-up period excluded from summaries.
- **Done when:** percentiles from the histogram are within 1 bucket of exact percentiles on a test set.
- **Docs:** KB → percentiles, why you never average percentiles, time-weighted averages, warm-up.

#### Step 1.6: Validate against queueing theory
- **Goal:** prove the engine is right. This is what makes the project credible.
- **Tasks:** long-run tests (fixed seed) comparing simulated results with M/M/1 (`W = 1/(μ−λ)`), M/M/c (Erlang C) and Little's Law (`L = λW`); cache test (DB load = `(1−h)·λ`).
- **Done when:** all within ±5% at ρ = 0.5, 0.8, 0.9.
- **Docs:** KB → formulas and the validation table with actual results.

#### Step 1.7: Bottleneck detection
- **Goal:** one clear answer to "what's breaking?"
- **Tasks:** per-node health: ok (ρ < 0.7), warm (0.7–0.85), hot (≥ 0.85), critical (≥ 0.95, a queue growing for N windows, or any rejections). The bottleneck is the critical node with the highest ρ on the path of failing requests. Hysteresis so colours don't flicker.
- **Done when:** in the fixture "DB undersized", the DB is flagged within 3 windows and nothing else is.
- **Docs:** KB → bottleneck rules and thresholds (ADR if thresholds change).

#### Step 1.8: Engine API, CLI and benchmark
- **Goal:** a stable interface for the worker, and a way to debug without the UI.
- **Tasks:** `createSimulation(diagram, seed)`, `advance(toMs)`, `drainHops()`, `getSnapshot()`, `applyPatch(patch)` (live parameter changes), `reset()`. CLI `pnpm sim:run <diagram.json> --duration 60s --seed 42` printing a per-node summary table. Benchmark events/sec.
- **Done when:** the CLI runs fixtures; benchmark result recorded; 10k RPS through a 5-hop path simulates faster than real time.
- **Docs:** RUN_GUIDE → CLI usage, benchmark command. KB → benchmark numbers and what limits them.

### Phase 2: Editor (weeks 3–4)

#### Step 2.1: App shell
- **Goal:** the layout everything lives in.
- **Tasks:** palette (left), canvas (centre), inspector (right), run bar (top: play/pause/reset/speed/seed), metrics drawer (bottom). Zustand store. Framer Motion for panel and drawer transitions. Dark theme first (looks good in the GIF).
- **Done when:** panels open/close smoothly; layout holds at 1280×720.
- **Docs:** KB → store shape and state ownership (what lives in React state, what lives in the worker).

#### Step 2.2: Graph editing
- **Goal:** draw a system.
- **Tasks:** React Flow (`@xyflow/react`) with a custom node component for each type; drag from palette; connect with rules (Client has no inputs, Database has no outputs, etc.); delete; multi-select; undo/redo; snap to grid.
- **Done when:** you can draw the URL-shortener diagram in under a minute; invalid connections are refused with a hint.
- **Docs:** KB → ADR-003 (React Flow + canvas), connection rules.

#### Step 2.3: Inspector
- **Goal:** edit a box's numbers.
- **Tasks:** forms generated from the zod schema per node type; units shown (ms, RPS, %); sensible defaults; inline validation.
- **Done when:** every parameter of every node type is editable and validated.
- **Docs:** KB → default values and why they were chosen.

#### Step 2.4: Local persistence
- **Goal:** don't lose work before the backend exists.
- **Tasks:** autosave to localStorage; import/export JSON.
- **Done when:** reload restores the diagram; exported JSON re-imports exactly.
- **Docs:** RUN_GUIDE → how to clear local state when debugging.

### Phase 3: Running it (weeks 4–5)

#### Step 3.1: Worker host
- **Goal:** the engine runs off the main thread.
- **Tasks:** `sim.worker.ts` loaded with `new Worker(new URL(...), { type: 'module' })`; typed message protocol (`init`, `play`, `pause`, `setSpeed`, `patch`, `reset` → `snapshot`, `hops`, `error`); worker advances sim time by wall-clock delta × speed, capped per tick (no spiral of death); posts at ~15 Hz.
- **Done when:** a 10k RPS scenario runs with the main thread idle > 80% of the time (Chrome Performance panel).
- **Docs:** KB → worker protocol, clock model, ADR-004 (hop events). RUN_GUIDE → how to debug the worker in DevTools.

#### Step 3.2: Particle layer
- **Goal:** requests you can see.
- **Tasks:** a `<canvas>` overlay kept in sync with React Flow's pan/zoom; edge paths turned into cached lookup tables for position-at-t; particle pool in typed arrays; one `requestAnimationFrame` loop; batch draws by colour; devicePixelRatio scaling; sample particles so live count stays under a cap (default 3,000); colour by status (ok / retry / failed).
- **Done when:** 3,000 live particles at 60 fps on a mid-range laptop.
- **Docs:** KB → canvas performance techniques, sampling formula.

#### Step 3.3: Live node visuals
- **Goal:** the bottleneck turns red.
- **Tasks:** utilisation ring, queue fill bar, health colour (green → amber → red), pulsing bottleneck, rejected-request "sparks". Update nodes from the store using selectors/refs so React doesn't re-render the whole graph 15 times a second.
- **Done when:** the "DB undersized" fixture visibly turns the DB red within 3 seconds of play.
- **Docs:** KB → React render-throttling notes.

#### Step 3.4: Change things while it runs
- **Goal:** the core loop: change a setting, see the effect.
- **Tasks:** inspector edits send `patch` to the worker; "+ replica" quick action on Service and Database; adding/removing nodes while running triggers a clean restart with the same seed.
- **Done when:** raising DB pool size mid-run clears the red within a few windows.
- **Docs:** KB → which changes patch live vs require restart.

#### Step 3.5: Performance pass
- **Goal:** smooth on ordinary hardware.
- **Tasks:** profile; remove per-frame allocations; measure. If Canvas 2D can't hold 60 fps at the cap, move the particle layer to PixiJS/WebGL (record as an ADR).
- **Done when:** targets in 3.1 and 3.2 hold together with charts open.
- **Docs:** KB → profiling results, before/after numbers.

### Phase 4: Insight (week 6)

#### Step 4.1: Live charts
- **Tasks:** throughput, p50/p95/p99 latency and error rate over time, using uPlot (built for streaming data). Per-node mini sparkline in the inspector.
- **Done when:** charts update at the snapshot rate without dropping frames.
- **Docs:** KB → ADR-009 (charting library).

#### Step 4.2: Compare runs
- **Tasks:** save each run's summary and time series; overlay run A and run B; a summary table of deltas (p99, throughput, errors, cost-free "capacity used").
- **Done when:** "no cache" vs "cache 80%" shows the p99 drop on one chart.
- **Docs:** KB → what a run record contains.

#### Step 4.3: Insight cards
- **Tasks:** rule-based plain-English explanations, e.g. "Database at 97% utilisation, queue growing by 120 req/s. A cache with an 80% hit rate would cut its load to about 2,000 RPS." Use the formulas from the KB.
- **Done when:** each of the five scenarios triggers at least one correct card.
- **Docs:** KB → the rule list.

### Phase 5: Scenarios (week 7)

#### Step 5.1: Scenario format and traffic profiles
- **Tasks:** scenario = diagram + traffic profile (steady, ramp, spike, step) + goals (e.g. "p99 < 200 ms and errors < 1% for 60 s") + guide text. Validate with zod.
- **Docs:** KB → scenario format.

#### Step 5.2: Five built-in scenarios
1. **URL shortener at 10k RPS**: read-heavy; the database melts.
2. **Add a cache**: same system; tune the hit ratio and watch DB load fall.
3. **Absorb a spike with a queue**: order processing; the queue soaks up a burst; watch consumer lag.
4. **Retry storm**: short timeouts and aggressive retries cause a collapse; fix with a realistic timeout, a retry cap and jittered backoff. (See KB §5.6: also add a traffic spike, where backoff matters.)
5. **Scale out behind a load balancer**: one hot instance; compare round-robin with least-connections.
- **Done when:** each scenario fails its goal as shipped and passes after the intended fix.
- **Docs:** KB → for each scenario, the lesson and the numbers behind it.

#### Step 5.3: Scenario picker and guided mode
- **Tasks:** picker on the start screen; goal checker with pass/fail badge; step-by-step hints.
- **Docs:** RUN_GUIDE → how to add a new scenario.

### Phase 6: Backend and sharing (weeks 7–8)

#### Step 6.1: Diagrams API
- **Tasks:** Prisma + Postgres; `Diagram` table (`id`, `slug`, `title`, `graph JSONB`, `schemaVersion`, `editTokenHash`, `forkedFrom`, timestamps). Endpoints: `POST /diagrams`, `GET /diagrams/:slug`, `PUT /diagrams/:slug` (edit token required), `POST /diagrams/:slug/fork`. Validate bodies with the shared zod schema. Unit + e2e tests (Nest testing module + test DB).
- **Done when:** e2e tests pass against Docker Postgres.
- **Docs:** RUN_GUIDE → migrations, seed, API test commands. KB → ADR-007 (JSONB), ADR-008 (anonymous edit tokens).

#### Step 6.2: Hardening
- **Tasks:** unguessable slugs (nanoid), edit tokens stored hashed, payload size limit, rate limiting (`@nestjs/throttler`), CORS restricted to the web origin, structured logging.
- **Docs:** KB → sharing security model.

#### Step 6.3: Web integration
- **Tasks:** Save / Share buttons; `/d/[slug]` read-only view with "Fork to edit"; edit token kept in localStorage; schema-version migration on load; error and loading states.
- **Done when:** a link opened in a private window shows the diagram and can run the simulation.
- **Docs:** RUN_GUIDE → env vars connecting web to api.

#### Step 6.4: Share previews
- **Tasks:** Open Graph image per diagram via Next.js `ImageResponse`.
- **Docs:** none expected; record "docs: no change" if so.

### Phase 7: Ship (weeks 9–10)

#### Step 7.1: End-to-end tests
- **Tasks:** Playwright golden path: open scenario 1 → play → DB turns red → add cache → p99 drops → share → open link.
- **Docs:** RUN_GUIDE → e2e commands, how to run headed/debug.

#### Step 7.2: Deploy
- **Tasks:** web to Vercel; api as a Docker image to Fly.io, Render or Railway; Postgres on Neon or Supabase; migrations run on deploy; `/health` checks; production env vars.
- **Done when:** the public URL works end to end.
- **Docs:** RUN_GUIDE → deploy section, production env vars, rollback.

#### Step 7.3: Landing page, README and demo GIF
- **Tasks:** landing page explaining the idea in one screen; README with the GIF; 30-second GIF storyboard: draw 3 boxes (5 s) → play, DB turns red (8 s) → add cache, red clears, p99 chart drops (12 s) → share link (5 s).
- **Docs:** RUN_GUIDE → how to record and regenerate the GIF.

#### Step 7.4: Observability (optional)
- **Tasks:** Sentry for errors; privacy-friendly analytics (Plausible or PostHog).
- **Docs:** RUN_GUIDE → env vars; KB → what is tracked and why.

#### Step 7.5: Launch checklist
- Accessibility pass (keyboard, contrast, reduced motion respected), mobile shows a read-only view, 404/500 pages, favicon, meta tags, KB and RUN_GUIDE reviewed end to end.

---

## 5. After the MVP

### Phase 8: Infrastructure export
- **8.1 Docker Compose export.** Map boxes to images: LB → nginx or HAProxy; Cache → Redis; Queue → RabbitMQ (or Redpanda); Database → Postgres; Service → a small "fake service" image you build that sleeps according to the box's latency distribution and calls its downstreams. That image is what makes the export *actually run*.
- **8.2 Terraform (AWS) export.** ALB, ECS Fargate services, ElastiCache, SQS, RDS; VPC module; variables for sizes.
- **8.3 Verification in CI.** `docker compose config` and a smoke `docker compose up` that sends load; `terraform fmt -check`, `terraform validate`, `tflint`.
- **Docs:** RUN_GUIDE → how to run an export locally. KB → mapping table, Terraform basics, ADRs.

### Phase 9: Cost estimate
- **9.1** A build-time script pulls AWS Price List data for chosen regions and reduces it to a small pricing table (the raw files are huge).
- **9.2** Map box capacity to instance sizes (e.g. required vCPU from RPS × service time) and show monthly cost (730 h) with assumptions listed.
- **9.3** Clear disclaimer: estimate only.
- **Docs:** RUN_GUIDE → refreshing pricing data. KB → pricing model, sizing formulas.

### Phase 10: Live collaboration
- **10.1** Diagram state moves into a Yjs document (`Y.Map` of nodes and edges); the Zustand store becomes a view of it.
- **10.2** WebSocket provider (Hocuspocus or y-websocket) hosted next to the API; Yjs updates persisted to Postgres.
- **10.3** Presence: cursors and selections via awareness.
- **10.4** Each participant runs their own simulation locally with a shared seed, so results match without streaming simulation state.
- **Docs:** RUN_GUIDE → running the collaboration server. KB → CRDTs, Yjs model, ADR.

### Phase 11: Accounts and money
- Auth (Auth.js or Clerk), workspaces, Stripe.
- **Interview-prep tier:** graded challenges ("design X to hold 50k RPS under $Y/month"), more scenarios, saved history.
- **Team plan:** shared workspaces, comments, architecture review mode.

---

## 6. Progress tracker

| Step | Title | Status | Docs updated |
|------|-------|--------|--------------|
| 0.1 | Monorepo skeleton | ☑ | ☑ |
| 0.2 | Scaffold apps and packages | ☑ | ☑ |
| 0.3 | Local infrastructure | ☑ | ☑ |
| 0.4 | Continuous integration | ☑ | ☑ |
| 0.5 | Diagram schema | ☑ | ☑ |
| 1.1 | DES kernel | ☑ | ☑ |
| 1.2 | Requests and routing | ☑ | ☑ |
| 1.3 | The six node types | ☑ | ☑ |
| 1.4 | Failure behaviour | ☑ | ☑ |
| 1.5 | Metrics | ☑ | ☑ |
| 1.6 | Validate against queueing theory | ☑ | ☑ |
| 1.7 | Bottleneck detection | ☑ | ☑ |
| 1.8 | Engine API, CLI and benchmark | ☑ | ☑ |
| 2.1 | App shell | ☑ | ☑ |
| 2.2 | Graph editing | ☑ | ☑ |
| 2.3 | Inspector | ☑ | ☑ |
| 2.4 | Local persistence | ☑ | ☑ |
| 3.1 | Worker host | ☐ | ☐ |
| 3.2 | Particle layer | ☐ | ☐ |
| 3.3 | Live node visuals | ☐ | ☐ |
| 3.4 | Change things while it runs | ☐ | ☐ |
| 3.5 | Performance pass | ☐ | ☐ |
| 4.1 | Live charts | ☐ | ☐ |
| 4.2 | Compare runs | ☐ | ☐ |
| 4.3 | Insight cards | ☐ | ☐ |
| 5.1 | Scenario format and traffic profiles | ☐ | ☐ |
| 5.2 | Five built-in scenarios | ☐ | ☐ |
| 5.3 | Scenario picker and guided mode | ☐ | ☐ |
| 6.1 | Diagrams API | ☐ | ☐ |
| 6.2 | Hardening | ☐ | ☐ |
| 6.3 | Web integration | ☐ | ☐ |
| 6.4 | Share previews | ☐ | ☐ |
| 7.1 | End-to-end tests | ☐ | ☐ |
| 7.2 | Deploy | ☐ | ☐ |
| 7.3 | Landing page, README and demo GIF | ☐ | ☐ |
| 7.4 | Observability (optional) | ☐ | ☐ |
| 7.5 | Launch checklist | ☐ | ☐ |

### Progress log
One line per completed step: date, step, what changed, docs touched.

```
YYYY-MM-DD  step X.Y  <summary>  docs: RUN_GUIDE(<sections>) KB(<sections>) | docs: no change
2026-12-04  step 0.1  pnpm + Turborepo workspace, shared TS/ESLint/Prettier config  docs: RUN_GUIDE(1) KB(ADR-001)
2026-12-04  step 0.2  web, api (/health), shared and sim-engine scaffolded  docs: RUN_GUIDE(3,4,5) KB(9)
2026-12-04  step 0.3  Postgres 17 + Adminer via compose, env examples  docs: RUN_GUIDE(2,5,7) KB: no change
2026-12-04  step 0.4  CI workflow written, passes locally; not yet run on GitHub  docs: RUN_GUIDE(8)
2026-12-04  step 0.5  diagram schema, 3 fixtures, 12 tests  docs: KB(4,ADR-006); RUN_GUIDE: no change
2026-12-04  step 1.1  heap, kernel, seeded streams, distributions  docs: KB(3,7,ADR-002,ADR-005); RUN_GUIDE: no change
2026-12-04  step 1.2  request model, links, hop events  docs: KB(4)
2026-12-04  step 1.3  six node types  docs: KB(4)
2026-12-04  step 1.4  timeouts, retries, back-pressure; retry-storm findings  docs: KB(5.6,13); PLAN 1.4 and 5.2 revised
2026-12-04  step 1.5  windowed metrics and log histogram  docs: KB(6,13); RUN_GUIDE: no change
2026-12-04  step 1.6  M/M/1, M/M/4, Little and cache checks, all within 2%  docs: KB(6); RUN_GUIDE(8)
2026-12-04  step 1.7  health levels, hysteresis, deepest-critical bottleneck rule  docs: KB(5.7,ADR-010); RUN_GUIDE: no change
2026-12-04  step 1.8  engine API, sim:run CLI, benchmark  docs: RUN_GUIDE(intro,2,4,9,14) KB(3.6-3.8)
2026-12-04  step 0.4  first GitHub Actions run passed  docs: RUN_GUIDE(8)
2026-12-04  step 2.1  editor layout, Zustand store, sliding panels  docs: RUN_GUIDE(intro) KB(9)
2026-12-04  step 2.2  React Flow canvas, palette, connection rules, undo/redo  docs: RUN_GUIDE(10) KB(9,13,ADR-003)
2026-12-04  step 2.3  inspector generated from the zod schemas  docs: KB(4,9)
2026-12-04  step 2.4  autosave, import/export  docs: RUN_GUIDE(10,14) KB(9)
```

---

## 7. Risks and how to handle them

| Risk | Mitigation |
|------|-----------|
| Engine results look plausible but are wrong | Step 1.6 validation against closed-form queueing results before any UI work. |
| Canvas can't keep up with particle count | Particles are sampled and capped; PixiJS/WebGL fallback in 3.5. |
| React re-renders tank frame rate | Snapshots go through store selectors/refs; particles never touch React. |
| Scope creep (export, collab, cost) | Out of scope until Phase 7 ships. The north star decides ties. |
| The simulation becomes a black box to users | Insight cards (4.3) and KB-backed explanations show the formulas. |
| Competitors (Eraser, Cloudcraft) draw diagrams well | Don't compete on drawing. Compete on running the diagram. |
