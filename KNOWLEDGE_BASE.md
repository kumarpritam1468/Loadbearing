# Knowledge Base

What you need to understand to build the System Design Simulator, and what you learn while building it: concepts, formulas, modelling choices, design decisions, gotchas and references.

> **Maintenance rule (from [PLAN.md](PLAN.md) §0):** update this file at the end of every step. Add concepts you had to learn, formulas you implemented, decisions you made (as ADRs in §12), gotchas you hit (§13) and references you used (§14). When reality differs from what's written here, fix the text, don't just append. Add a line to the changelog (§15).

---

## Contents
1. Glossary
2. Queueing theory essentials
3. Discrete-event simulation (DES)
4. How each component is modelled
5. Overload: back-pressure, timeouts, retries
6. Measuring: percentiles, histograms, utilisation
7. Randomness and distributions
8. Browser performance: Web Workers and canvas
9. Frontend stack notes
10. Backend stack notes
11. Later phases: export, cost, collaboration
12. Decision log (ADRs)
13. Gotchas and lessons learned
14. References
15. Changelog

---

## 1. Glossary

| Term | Meaning |
|------|---------|
| λ (lambda) | Arrival rate, requests per second. |
| μ (mu) | Service rate of one worker, requests per second. μ = 1 / mean service time. |
| c | Number of parallel workers (threads, connections, consumers, replicas). |
| ρ (rho) | Utilisation = λ / (c·μ). Fraction of time workers are busy. Must be < 1 for a stable queue. |
| W | Mean time in system (waiting + service), i.e. latency. |
| Wq | Mean time spent waiting in the queue. |
| L, Lq | Mean number in system / in queue. |
| Throughput | Completed requests per second (including failures that completed). |
| Goodput | Successful requests per second. Retries and failed work don't count. |
| p50/p95/p99 | Latency percentiles: 50%/95%/99% of requests finished within this time. |
| Back-pressure | A full component refusing or slowing new work so overload doesn't spread unbounded. |
| Bottleneck | The component that limits the system's throughput; usually the one with highest ρ. |
| Hop | One traversal of one edge by a request or response; the unit the renderer animates. |
| Sim time | Simulated clock (ms). Advances independently of wall-clock time. |
| Warm-up | Initial period excluded from statistics because queues start empty. |
| Metastable failure | A system that stays broken after the trigger is gone, usually because retries keep load above capacity. |

---

## 2. Queueing theory essentials

### 2.1 Utilisation is everything
ρ = λ / (c·μ). As ρ → 1, waiting time grows without bound, and not linearly. For an M/M/1 queue, mean latency as a multiple of service time τ:

| ρ | 0.5 | 0.7 | 0.8 | 0.9 | 0.95 | 0.99 |
|---|-----|-----|-----|-----|------|------|
| W / τ | 2 | 3.3 | 5 | 10 | 20 | 100 |

This table is the single most important idea the product teaches. A box at 90% busy isn't "fine with 10% spare"; its latency is already 10× its service time.

### 2.2 Little's Law
**L = λ · W**. Holds for any stable system regardless of distributions. Use it to sanity-check the engine: time-averaged number in system must equal throughput × mean latency.

### 2.3 M/M/1 (Poisson arrivals, exponential service, one server)
- W = 1 / (μ − λ)
- Wq = ρ / (μ − λ)
- L = ρ / (1 − ρ)

### 2.4 M/M/c (c servers) and Erlang C
Let a = λ/μ (offered load) and ρ = a/c.

```
              (a^c / c!) · (1 / (1 − ρ))
P(wait) = ─────────────────────────────────────────
          Σ_{k=0}^{c−1} a^k / k!  +  (a^c / c!) · (1 / (1 − ρ))

Wq = P(wait) / (c·μ − λ)
W  = Wq + 1/μ
```
Implement with logs or iteratively to avoid overflow for large c.

### 2.5 Kingman's formula (G/G/1 approximation)
Wq ≈ (ρ / (1 − ρ)) · ((Ca² + Cs²) / 2) · τ

Ca, Cs = coefficients of variation (std/mean) of inter-arrival and service times. Takeaway: variability multiplies waiting. Bursty traffic or erratic service times hurt as much as high utilisation.

### 2.6 Capacity planning
Workers needed for a target utilisation: c ≥ λ / (μ · ρ_target). Example: 10,000 RPS, 20 ms service time (μ = 50/s), target ρ = 0.7 → c ≥ 10000 / (50 · 0.7) ≈ 286 workers.

### 2.7 Caches
With hit ratio h:
- Load reaching the backend = (1 − h) · λ
- Mean latency ≈ h · L_hit + (1 − h) · (L_hit + L_backend)
- A cache moving h from 0.9 to 0.99 cuts backend load by 10×. Hit ratio changes at the top end matter enormously.

### 2.8 Fan-out and tail latency
If a request calls N backends in parallel and waits for all, its latency is the max of N samples. The chance at least one is slower than the backend's p99 is 1 − 0.99^N (N = 100 → 63%). Fan-out turns rare tail latency into common latency.

---

## 3. Discrete-event simulation (DES)

### 3.1 The idea
Instead of ticking time forward in fixed steps, keep a priority queue of future events ordered by time. Repeatedly pop the earliest event, jump the clock to its time, and handle it (which usually schedules more events). Nothing happens between events, so nothing is simulated there.

```
while heap not empty and heap.peek().time <= until:
    e = heap.pop()
    now = e.time
    handle(e)            # may call schedule(now + delay, newEvent)
```

### 3.2 Events
An event is `{ time, seq, run }`, where `run` is a closure. There is no central switch over event types: arrivals, hops, service completions, timeouts, retries and window closes each schedule their own function (`kernel.ts`).

### 3.3 Implementation notes
- **Binary min-heap** keyed by `(time, seq)`. The `seq` counter breaks ties so same-time events run in schedule order; without it, results depend on heap internals and determinism breaks.
- **Cancelled events** (e.g. a timeout for a request that already finished): don't search the heap. Mark the event cancelled and skip it when popped (lazy deletion).
- **Poisson arrivals**: schedule the next arrival when handling the current one, with an exponential inter-arrival gap. Don't pre-generate all arrivals.
- **Floating point time**: use ms as `number`. Don't compare times with `===` in logic that matters; use the heap order.

### 3.4 Running against the wall clock (worker)
Each tick: `simTarget = simNow + wallDelta × speed`, capped (e.g. at 250 ms of sim time per tick) so a slow frame or a background tab doesn't trigger a huge catch-up ("spiral of death"). If the engine can't keep up, it reports "running slower than real time" instead of freezing.

### 3.5 Statistics hygiene
- Discard a warm-up period before summarising.
- One run is one sample. For validation tests, run long (or several seeds) so averages settle.
- Fixed seeds in tests; vary seeds only in dedicated statistical tests.

---

### 3.6 Engine API (step 1.8, `packages/sim-engine`)
```ts
const sim = new Simulation(diagramJson, { seed, recordHops });
sim.advance(toMs);     // run events up to this simulated time
sim.drainHops();       // { edgeId, tStart, tEnd, direction, status }[] since the last call
sim.getSnapshot();     // latest 1 s window: per-box stats and health, global, bottleneck
sim.getSummary();      // totals after warm-up
sim.history;           // global stats per window (last 3,600)
sim.applyPatch({ nodeId, params });            // live change, validated
sim.applyPatch({ edgeId, networkLatency });
sim.reset();           // back to t = 0, keeping patches
```
Adding or removing boxes or edges needs a new `Simulation`. `advance` ignores `durationMs`; the caller decides when to stop. The hop buffer holds 200,000 entries; beyond that they are counted in `droppedHops`.

### 3.7 Request lifecycle
```
client ──hop──► box.receive ──► (queue for a worker) ──► service time ──► call outputs
   ▲                                                                          │
   └──── hop (response, same edge) ◄──── reply(ok | rejected | error) ◄───────┘
   timeout fires first? the attempt is marked abandoned; downstream work carries on
```

### 3.8 Benchmark (step 1.8)
10,000 RPS through 5 hops, Apple M4, Node 24: 4.4M events for 30 s of simulated time in 0.93 s (**≈ 4.7M events/s, 32× real time**), with or without hop recording. Per-event closures and heap operations are the main costs. A slower laptop or a browser worker will do less, but there is a wide margin.

---

## 4. How each component is modelled

Defaults below come from the schema. Each component lists what it **does not** model so the simplifications are honest.

| Box | Defaults |
|---|---|
| Client | 100 RPS, timeout 2 s, 0 retries, backoff 100 ms to 5 s, full jitter |
| Load balancer | round-robin, 0.5 ms overhead |
| Service | 10 workers, 1 replica, queue 100 per replica, exponential 20 ms |
| Cache | hit ratio 0.8, hit latency 1 ms, no ops limit |
| Queue | depth 10,000, 10 consumers, exponential 50 ms, ack 2 ms |
| Database | 20 connections, 1 replica, read exp 5 ms, write exp 15 ms, 90% reads, 100 waiting per replica |
| Edge | 1 ms each way |

A client or cache has at most one output. A service or queue calls **all** its outputs in order and stops at the first failure. A load balancer picks **one**. Replicas of a service or database pool their workers behind one shared queue.

### Client (traffic source)
- Params: `rps`, traffic profile (steady / ramp / spike / step), `timeoutMs`, retry policy (`maxRetries`, `baseBackoffMs`, `maxBackoffMs`, `jitter`).
- Behaviour: Poisson arrivals at the current rate; starts a timeout per attempt; retries on timeout or 5xx.
- Not modelled: user think time, sessions, closed-loop clients.

### Load Balancer
- Params: `policy` (round-robin, random, least-connections, power-of-two-choices), `overheadMs`.
- Behaviour: chooses one downstream per request. Infinite capacity in the MVP.
- Note: power-of-two-choices (pick 2 at random, send to the less loaded) gets most of least-connections' benefit with almost no coordination cost.
- Not modelled: health checks, sticky sessions, connection limits.

### Service
- Params: `workers` (c), `replicas`, `maxQueue`, service-time distribution, downstream calls (sequential in MVP).
- Behaviour: FIFO queue; a worker is held for its own processing **and** while waiting for downstream calls (this is why slow databases exhaust app threads).
- Not modelled: CPU vs I/O split, GC pauses, autoscaling (later).

### Cache
- Params: `hitRatio`, `hitLatency`, `capacity` (optional ops/sec limit).
- Behaviour: hit → respond after hit latency; miss → forward downstream, then respond.
- Not modelled: eviction, warm-up of cold caches, thundering herd on expiry (candidate scenario later).

### Queue (async broker)
- Params: `maxDepth`, `consumers`, consumer service-time distribution, downstream.
- Behaviour: producer receives an ack immediately (fast latency for the caller); consumers pull and process; depth and consumer lag are the key metrics. When full, rejects (back-pressure to producer).
- Not modelled: partitions, ordering, redelivery, dead-letter queues.

### Database
- Params: `connections` (pool size), `readLatency`, `writeLatency`, `readRatio`, `maxWaiting`.
- Behaviour: requests wait for a free connection; each holds one for its read/write duration.
- Not modelled: locks, replication lag, query plans. Read replicas = more connections for reads (later).

### Edges
- Param: `networkLatencyMs` (distribution). Responses travel the same edge back.

---

### Data model (step 0.5, `packages/shared/src/diagram.ts`)
`Diagram = { schemaVersion: 1, nodes[], edges[], settings }`. A node is `{ id, label?, position, type, params }`; an edge is `{ id, from, to, networkLatency }`; settings are `{ seed, durationMs, speed, warmupMs, windowMs }`. Every parameter has a default, so `{ id, type }` is a valid node. Durations are distributions: `constant`, `uniform`, `exponential`, `normal`, `lognormal` (mean plus std **or** p99).

Rules enforced by the schema: unique ids; edges point at existing nodes; clients take no input; databases give no output; clients and caches have at most one output; no duplicate connection; no cycles; at most 200 nodes and 1,000 edges. Outputs of a node are used in the order edges appear in `edges`.

---

## 5. Overload: back-pressure, timeouts, retries

### 5.1 Unbounded queues hide problems
With an unbounded queue, an overloaded component just gets slower forever; latency grows linearly with time. A bounded queue fails fast (503), which is information the caller can act on. The simulator should make the difference visible.

### 5.2 Timeouts
When a client times out, the work it started usually keeps running downstream. That's **wasted work**: the system spends capacity on answers nobody is waiting for. Track it as a metric.

### 5.3 Retries and amplification
- With failure probability p per attempt and up to r retries, expected attempts = (1 − p^(r+1)) / (1 − p).
- Retries at several layers multiply: 3 retries at each of 3 layers can turn one request into 4³ = 64 backend calls.
- Retry storm: overload → timeouts → retries → more load → more timeouts. The system can stay down after the original spike ends (metastable failure).

### 5.4 Exponential backoff with full jitter
`delay = random(0, min(maxBackoff, base × 2^attempt))`. The randomness spreads retries out so they don't arrive in synchronised waves.

### 5.5 Other defences (candidates after MVP)
Retry budgets (retries ≤ 10% of requests), circuit breakers, load shedding by priority, adaptive concurrency limits.

---

### 5.6 Measured in this engine (step 1.4)
Setup: 360 RPS into 4 workers × 10 ms exponential service (capacity 400 RPS, ρ = 0.9), queue 200, 60 s, seed 1.

| Client policy | Goodput (RPS) | Failed requests |
|---|---|---|
| timeout 60 ms, 5 immediate retries | 3 | 99.3% |
| timeout 60 ms, 5 retries with backoff + jitter | 3 | 99.2% |
| timeout 60 ms, 1 immediate retry | 3 | 99.3% |
| timeout 60 ms, no retries | 305 | 15.0% |
| timeout 1000 ms, 5 immediate retries | 359 | 0.0% |
| timeout 1000 ms, 2 retries with backoff + jitter | 359 | 0.0% |

Lessons: the trigger is a timeout shorter than ordinary tail latency. Any retrying then pushes load past capacity, the queue stays full, and almost every answer arrives after the client has gone. Backoff delays retries but does not reduce how many there are, so under *sustained* load it does not help. It should matter after a *temporary* spike; test that once traffic profiles exist (step 5.1).

---

### 5.7 Health colours and the bottleneck (step 1.7, `health.ts`)
Per window: **critical** if utilisation ≥ 0.95, or anything was rejected, or the average queue has grown 3 windows running and exceeds the worker count; **hot** ≥ 0.85; **warm** ≥ 0.7; else **ok**. A box gets worse immediately and improves only after 2 calmer windows (hysteresis). Clients are always ok.

**Bottleneck** = a critical box with no critical box anywhere below it; among several, the highest utilisation. A load balancer has no capacity model, so it is never flagged. A run summary reports the box flagged in the most windows.

---

## 6. Measuring: percentiles, histograms, utilisation

- **Never average percentiles.** The average of two p99s is not the p99 of the combined data. Merge histograms, then read the percentile.
- **In this engine:** windows of 1 s (sim time); summaries include only windows that start at or after warm-up. Client counters describe whole requests (latency = end to end, successes only, including retries); other boxes count attempts, and their latency is time from arrival to reply. `wasted` counts work finished for an attempt the client had abandoned.
- **Log-bucketed histograms** (5% growth here, from 0.01 ms) keep relative error bounded across µs to minutes in a few hundred buckets. Libraries to study: HdrHistogram, t-digest, DDSketch.
- **Time-weighted averages** for queue length: weight each value by how long it held, not by how many times it was sampled.
- **Utilisation** per window = busy worker-time / (c × window length).
- **Throughput vs goodput**: show both; the gap between them is how much capacity is wasted on failures and retries.
- **Coordinated omission**: load generators that wait for a response before sending the next request under-report latency. The simulator's open-loop Poisson clients avoid this; worth explaining to users.

### Validation results (step 1.6, 2026-12-04)
`packages/sim-engine/test/validation.test.ts`: 10 ms exponential service, seed 1, 4,000 s simulated, 20 s warm-up.

| Model | ρ | Theory W (ms) | Simulated W (ms) | Error |
|-------|---|---------------|------------------|-------|
| M/M/1 | 0.5 | 20.00 | 20.16 | 0.8% |
| M/M/1 | 0.8 | 50.00 | 49.46 | 1.1% |
| M/M/1 | 0.9 | 100.00 | 98.04 | 2.0% |
| M/M/4 | 0.5 | 10.87 | 10.85 | 0.2% |
| M/M/4 | 0.8 | 17.46 | 17.42 | 0.2% |
| M/M/4 | 0.9 | 29.69 | 29.75 | 0.2% |

Little's law (L = λW) held within 1% in all six runs. Cache backend load matched (1 − h)·λ within 2%. Utilisation matched ρ within 2%.

Note: Erlang C is computed through the Erlang B recursion `B(k) = a·B(k−1) / (k + a·B(k−1))`, then `P(wait) = B / (1 − ρ + ρ·B)`, which cannot overflow.

---

## 7. Randomness and distributions

- **Seeded PRNG**: `Math.random()` can't be seeded, so the engine uses mulberry32 and ESLint bans `Math.random` there. Each node and edge gets its own stream (FNV-1a hash of seed and id), so adding a box doesn't change the numbers the others draw. Same seed + same diagram → same run, which makes A/B comparisons fair and bugs reproducible.
- **Exponential** (rate r): `−ln(1 − U) / r`, where U is uniform on [0, 1).
- **Normal**: Box–Muller transform; negatives are resampled. Truncation raises the mean when std is large relative to the mean.
- **Lognormal** from a desired mean m and std s: `σ² = ln(1 + s²/m²)`, `μ = ln(m) − σ²/2`, sample `exp(μ + σ·Z)`. From mean m and p99 q instead: `σ = z − √(z² − 2·ln(q/m))` with z = 2.3263; this only has a solution when q/m ≤ 14.97, which the schema enforces. Real service latencies are usually closer to lognormal (long right tail) than exponential.
- **Poisson process**: exponential inter-arrival times; the count per second is Poisson-distributed.

---

## 8. Browser performance: Web Workers and canvas

### Web Workers
- Load with `new Worker(new URL('./sim.worker.ts', import.meta.url), { type: 'module' })` so the bundler handles it.
- `postMessage` copies data (structured clone). Send compact batches; for large numeric data, use typed arrays and transfer their `ArrayBuffer`s (zero-copy).
- `SharedArrayBuffer` requires cross-origin isolation headers (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`). Avoid unless profiling proves it's needed; it complicates third-party embeds.
- Comlink is an option for RPC-style calls; a hand-written typed message union is simpler to reason about for streaming.

### Hop events instead of positions
The worker emits `{edgeId, tStart, tEnd, status}`. The renderer computes position = point on edge path at `(now − tStart) / (tEnd − tStart)`. The worker stays ignorant of pixels, and messages scale with request rate, not frame rate.

### Particle sampling
At 10k RPS with 5 hops and ~100 ms per hop, thousands of requests are in flight. Show a fraction: `sampleRate = min(1, cap / expectedLiveHops)`, and always show failures and retries (they're the interesting ones).

### Canvas 2D techniques
- One `requestAnimationFrame` loop; no React in the hot path.
- Store particles in typed arrays (struct-of-arrays) with a free list; no per-frame allocations, so no GC pauses.
- Batch by colour: set `fillStyle` once per colour, draw all particles of that colour.
- Small `fillRect`s or a pre-rendered sprite via `drawImage` are faster than `arc` + `fill` per particle.
- Scale the canvas by `devicePixelRatio` for sharp output.
- Precompute each edge path into a lookup table of points (e.g. 64 samples) instead of evaluating Bézier curves per particle.
- `rAF` pauses in background tabs; the worker's tick cap (§3.4) prevents a burst on return.
- If Canvas 2D isn't enough: PixiJS (WebGL) handles tens of thousands of sprites, or `OffscreenCanvas` to render in a worker.

---

## 9. Frontend stack notes

- **Next.js (App Router):** the editor is a client component (`'use client'`); landing and share pages can be server components.
- **Workspace packages** are compiled to `dist/` with `tsc` and consumed as ordinary ESM, so Next.js needs no `transpilePackages` and the api needs no bundler. Turborepo builds them first (`dependsOn: ^build`).
- **API without the Nest CLI:** plain `tsc` emits decorator metadata (`emitDecoratorMetadata`); tests import from `dist/` because Vitest's transformer does not emit it.
- **React Flow (`@xyflow/react`):** custom node types, `isValidConnection` for rules, viewport transform available via hooks/`onMove` to keep the particle canvas aligned.
- **Zustand:** one store for diagram + UI state; subscribe with selectors so a snapshot update only re-renders what changed. High-frequency values (utilisation per node) can be read through refs or `subscribe` without React renders.
- **Framer Motion:** panels, drawers, node state transitions, insight cards. Respect `prefers-reduced-motion`.
- **uPlot:** small and fast for streaming time series; Recharts is simpler but re-renders more.

### State ownership (steps 2.1 to 2.4)
| State | Lives in | Saved | Undoable |
|---|---|---|---|
| Boxes, connections, settings (including seed and speed) | Zustand store (`lib/store.ts`) | `localStorage` | yes |
| Selection | on the React Flow elements in the store | no | no |
| Open panels, hint message | store | no | no |
| Half-typed field text | local React state (`components/inputs.tsx`) | no | no |
| Viewport (pan, zoom) | React Flow | no | no |
| Simulation state (Phase 3) | the worker; the store will hold only snapshots | no | no |

- The store keeps React Flow's node shape; `lib/diagram.ts` converts to and from the shared `Diagram`, validating both ways.
- The store never holds an invalid diagram: connections are checked by `connectionError` (in `packages/shared`, next to the schema) and fields by their zod schema before they are applied.
- Undo stores whole-graph snapshots (up to 100). Arrays are replaced, not mutated, so unchanged boxes are shared. A drag records one step when it ends; a typed value records one step when applied.
- The page renders nothing until `localStorage` has been read, which avoids a server/client mismatch.
- The inspector derives its controls from `z.toJSONSchema` of each parameter schema. A new parameter appears automatically; add its label and unit to `META` in `lib/fields.ts` (a test fails if you forget). Ratios are shown as percentages.

### Connection rules (step 2.2)
Refused, with the reason shown: into a client; out of a database; a second output from a client or cache; a duplicate; a self-connection; anything that would make a loop.

---

## 10. Backend stack notes

- **NestJS:** modules (`DiagramsModule`), controllers, providers; global validation pipe using the shared zod schemas; `@nestjs/throttler` for rate limits.
- **Prisma:** schema in `apps/api/prisma/schema.prisma`; `migrate dev` locally, `migrate deploy` in production. `Json` type maps to Postgres `jsonb`.
- **Diagram storage:** whole graph as JSONB with `schemaVersion`. On load, run migrations in `packages/shared` to upgrade old versions.
- **Sharing security model (step 6.2):**
  - Slugs are random (nanoid, ~21 chars) so links can't be guessed or enumerated.
  - The creator gets an edit token once; the DB stores only its hash (SHA-256 is fine for high-entropy random tokens).
  - Everyone else gets read-only access and can fork.
  - Limit payload size and number of nodes; validate every write.

---

## 11. Later phases: export, cost, collaboration

### Docker Compose export (Phase 8)
| Box | Image | Notes |
|-----|-------|-------|
| Load Balancer | nginx or HAProxy | Generated upstream config |
| Service | custom "fake service" image | Sleeps per latency distribution, calls downstreams; configured by env vars |
| Cache | redis | |
| Queue | rabbitmq (or redpanda) | |
| Database | postgres | |

### Terraform basics (Phase 8)
Providers, resources, variables, outputs, modules; `terraform init / fmt / validate / plan / apply`; state files hold secrets and must never be committed. Validate generated code with `terraform validate` and `tflint` in CI.

### AWS cost estimate (Phase 9)
- AWS Price List data (bulk offer files or the Price List Query API) is very large; preprocess to a small table of the instance types and regions you support.
- Monthly cost ≈ hourly price × 730 × count, plus storage and data transfer assumptions. Always show the assumptions.

### CRDTs and Yjs (Phase 10)
- A CRDT lets replicas edit concurrently and merge without a central lock, always converging to the same state.
- Yjs: `Y.Doc` containing `Y.Map`s/`Y.Array`s; providers sync over WebSocket; awareness carries cursors and selections; updates are binary and can be persisted.
- Plan: the Yjs doc becomes the source of truth for the diagram; the Zustand store observes it. Simulation stays local per user with a shared seed.

---

## 12. Decision log (ADRs)

Format: **ADR-NNN: title.** Status (Proposed / Accepted / Superseded by NNN). Context. Decision. Consequences. Date.

Proposed decisions from the plan, to be accepted (or changed) at the step named:

- **ADR-001: pnpm workspaces + Turborepo monorepo.** Accepted, step 0.1 (2026-12-04). Shared ESLint and tsconfig presets live in `packages/config`. *Context:* web, api and engine share types and schema. *Decision:* one repo, shared packages. *Consequences:* one install, cached builds.
- **ADR-002: Engine is pure TypeScript with no DOM.** Accepted, step 1.1 (2026-12-04). *Consequences:* testable in Node, runnable in a worker and a CLI.
- **ADR-003: React Flow for editing, separate canvas for particles.** Accepted for editing, step 2.2 (2026-12-04); the particle canvas is still to be built in 3.2.
- **ADR-004: Worker emits hop events; renderer interpolates.** Proposed, step 3.1.
- **ADR-005: Seeded PRNG (mulberry32), one stream per component, no `Math.random()` in engine.** Accepted, step 1.1 (2026-12-04).
- **ADR-006: Zod schemas in `packages/shared` are the source of truth.** Accepted, step 0.5 (2026-12-04). Types are inferred from the schemas. Diagrams must be acyclic because a request cycle would never end.
- **ADR-007: Diagrams stored as JSONB with `schemaVersion`.** Proposed, step 6.1.
- **ADR-008: Anonymous sharing with hashed edit tokens for MVP; accounts later.** Proposed, step 6.1.
- **ADR-009: uPlot for streaming charts.** Proposed, step 4.1.

---

- **ADR-010: Blame the deepest critical component.** Accepted, step 1.7 (2026-12-04). *Context:* the plan said "highest ρ on the path of failing requests", but a slow database also saturates the services waiting on it, which can show equal or higher ρ. *Decision:* ignore critical boxes that have a critical box downstream. *Consequences:* upstream boxes still turn red (truthfully), but only the root cause is named. Weakness: if the downstream box is merely hot, the upstream one is blamed.

---

## 13. Gotchas and lessons learned

Add an entry whenever something surprised you or cost real time.

```
### <short title> (step X.Y, YYYY-MM-DD)
What happened:
Why:
Fix / lesson:
```

### Backoff did not fix the retry storm (step 1.4, 2026-12-04)
What happened: the plan expected jittered backoff to restore goodput; it did not.
Why: backoff changes when retries happen, not how many, and the 60 ms timeout kept producing them.
Fix / lesson: see §5.6. Check scenario claims against the engine before writing the lesson text.

### React Flow 13 changed the change handlers (step 2.2, 2026-12-04)
What happened: `applyNodeChanges` / `applyEdgeChanges` and the `colorMode` prop no longer exist, although some doc comments in the package still show them.
Fix / lesson: `onNodesChange` receives a changeset; use `changes.applyTo(nodes)`. Dark mode is `forceColorMode="dark"`. Check the installed types, not memory.

### Imported diagrams landed off-screen (step 2.4, 2026-12-04)
Fix / lesson: unit tests passed; only a browser run showed it. Fit the view after import and on restore.

### Cache utilisation was 0 in summaries (step 1.5, 2026-12-04)
What happened: the ops-limit utilisation was applied to live snapshots only.
Fix / lesson: snapshots and summaries now share one `nodeStats` function.

---

## 14. References

Queueing and performance
- Mor Harchol-Balter, *Performance Modeling and Design of Computer Systems* (queueing theory for engineers).
- Neil Gunther, *Guerrilla Capacity Planning*.
- Marc Brooker, AWS Builders' Library articles on timeouts, retries, backoff and jitter.
- "Metastable Failures in Distributed Systems" (Bronson et al., HotOS 2021).
- Jeff Dean & Luiz Barroso, "The Tail at Scale" (CACM 2013).
- Gil Tene, talks on latency measurement and coordinated omission; HdrHistogram.

Simulation
- Averill Law, *Simulation Modeling and Analysis* (DES, output analysis, warm-up).

Frontend
- React Flow docs (custom nodes, viewport), MDN on Web Workers, Transferable objects, OffscreenCanvas and Canvas optimisation, PixiJS docs, uPlot README.

Backend and infra
- NestJS docs, Prisma docs, Terraform docs, AWS Price List API docs.

Collaboration
- Yjs docs; Martin Kleppmann's talks and papers on CRDTs.

Product context
- Eraser and Cloudcraft (diagramming tools to differentiate from).

---

## 15. Changelog

| Date | Step | Change to this file |
|------|------|---------------------|
| 2026-12-04 | — | Initial knowledge base: theory, modelling outline, proposed ADRs. |
| 2026-12-04 | 2.1–2.4 | State ownership, connection rules, ADR-003, React Flow 13 gotchas. |
| 2026-12-04 | 0.1–1.8 | Data model, engine API, benchmark, validation results, retry findings, ADR-001/002/005/006/010. |
