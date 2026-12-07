import Link from 'next/link';
import type { ReactNode } from 'react';
import { describeGoal, SCENARIOS } from '@sds/scenarios';
import { APP_NAME } from '@sds/shared';
import { HeroDiagram } from '@/components/landing/hero-diagram';
import { LogoMark } from '@/components/logo';

const SIM = '/sim';
const scenarioHref = (id: string) => `${SIM}?scenario=${id}`;

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#scenarios', label: 'Scenarios' },
  { href: '#engine', label: 'Under the hood' },
  { href: '#share', label: 'Sharing' },
];

const TERMS = [
  'Load balancers',
  'Services',
  'Caches',
  'Queues',
  'Databases',
  'Timeouts',
  'Retries',
  'Back-pressure',
  'p99 latency',
  'Little’s law',
  'Erlang C',
  'Bottlenecks',
];

const STATS = [
  { value: '6', label: 'Box types, each a small queueing model' },
  { value: '5', label: 'Broken systems to fix, with goals and hints' },
  { value: '≤ 2%', label: 'Off the queueing-theory answer, at up to 90% load' },
  { value: '60 fps', label: 'With about 2,600 requests moving on screen' },
];

const STEPS = [
  {
    title: 'Draw',
    text: 'Drag boxes onto the canvas and connect them. Each box gets the numbers that matter: workers, queue size, latency, hit ratio, connection pool. Connections that make no sense are refused, with the reason.',
    items: [
      'Client, load balancer, service, cache, queue and database',
      'Latency as a distribution, not a single number',
      'Timeouts, retries and backoff on the client',
    ],
  },
  {
    title: 'Run',
    text: 'Press play. Requests flow through as moving dots while every box reports how busy it is. When a box cannot keep up, its queue fills, it turns red, and it is named as the bottleneck.',
    items: [
      'Utilisation rings and queue bars on every box',
      'Live throughput, p50 / p95 / p99 and error-rate charts',
      'Plain-English notes on what is going wrong, and why',
    ],
  },
  {
    title: 'Fix and compare',
    text: 'Change a setting while it runs, or add a replica with one click. Finished runs are kept, so you can lay the new run over the old one and see exactly what the change bought you.',
    items: [
      'Run A against run B, on the same charts',
      'A table of the differences in latency, throughput and errors',
      'Same seed, same run: comparisons are fair',
    ],
  },
];

const VALIDATION = [
  ['M/M/1', '0.5', '20.00', '20.16', '0.8%'],
  ['M/M/1', '0.8', '50.00', '49.46', '1.1%'],
  ['M/M/1', '0.9', '100.00', '98.04', '2.0%'],
  ['M/M/4', '0.5', '10.87', '10.85', '0.2%'],
  ['M/M/4', '0.8', '17.46', '17.42', '0.2%'],
  ['M/M/4', '0.9', '29.69', '29.75', '0.2%'],
];

const ENGINE = [
  {
    title: 'Checked against the maths',
    text: 'Waiting times match the M/M/1 and M/M/c formulas within 2% at 50%, 80% and 90% load. Little’s law holds within 1%, and a cache cuts database load by exactly the share it answers.',
    extra: 'table',
  },
  {
    title: 'Off the main thread',
    text: 'The simulation runs in a Web Worker and sends short “hop” events, not positions. At 10,000 requests a second the page holds 60 fps with the main thread busy 17% of the time (Apple M4).',
  },
  {
    title: 'Repeatable',
    text: 'Every random number comes from a seeded generator. The same diagram and seed give the same run, in the browser and in the command-line runner, so a surprising result can be reproduced and explained.',
  },
  {
    title: 'Honest about its limits',
    text: 'Each box is a simplified model, and the simplifications are written down: health checks, sticky sessions and user think time, for example, are not modelled.',
  },
];

const STACK = [
  'TypeScript',
  'Next.js',
  'React Flow',
  'Canvas 2D',
  'Web Workers',
  'uPlot',
  'Zustand',
  'zod',
  'Route handlers',
  'Prisma',
  'PostgreSQL',
];

const ARROW = (
  <svg viewBox="0 0 16 16" className="size-4" aria-hidden>
    <path d="M3 8h10M9 4l4 4-4 4" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

function Button({
  href,
  children,
  variant = 'solid',
}: {
  href: string;
  children: ReactNode;
  variant?: 'solid' | 'outline';
}) {
  const style =
    variant === 'solid'
      ? 'bg-paper text-ink hover:bg-white'
      : 'border border-line-strong text-paper hover:border-paper';
  return (
    <Link
      href={href}
      className={`group inline-flex items-center gap-2 rounded-full px-5 py-3 text-[15px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-flow ${style}`}
    >
      {children}
      <span className="transition-transform group-hover:translate-x-0.5">{ARROW}</span>
    </Link>
  );
}

function Eyebrow({ n, children }: { n: string; children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 font-mono text-xs tracking-[0.2em] text-mist uppercase">
      <span className="text-flow">{n}</span>
      <span className="h-px w-10 bg-line-strong" />
      {children}
    </p>
  );
}

function Section({
  id,
  n,
  label,
  title,
  intro,
  children,
}: {
  id: string;
  n: string;
  label: string;
  title: ReactNode;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 border-t border-line">
      <div className="mx-auto max-w-7xl px-6 py-24 md:px-10 md:py-32">
        <Eyebrow n={n}>{label}</Eyebrow>
        <h2 className="mt-8 max-w-4xl text-5xl leading-[0.98] font-semibold tracking-[-0.04em] text-balance md:text-7xl">
          {title}
        </h2>
        {intro && <p className="mt-6 max-w-2xl text-lg leading-relaxed text-paper-2">{intro}</p>}
        <div className="mt-16">{children}</div>
      </div>
    </section>
  );
}

function Header() {
  return (
    <header className="fixed inset-x-0 top-0 z-30 border-b border-line bg-ink/75 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3 md:px-10">
        <Link
          href="/"
          className="flex items-center gap-3 text-paper"
          aria-label={`${APP_NAME}, home`}
        >
          <LogoMark />
          <span className="hidden text-[15px] font-medium sm:inline">{APP_NAME}</span>
        </Link>
        <nav
          aria-label="Sections"
          className="flex items-center gap-1 rounded-full border border-line bg-ink-2/70 p-1 pl-2 backdrop-blur-md"
        >
          <ul className="hidden items-center md:flex">
            {NAV.map((item) => (
              <li key={item.href}>
                <a
                  href={item.href}
                  className="rounded-full px-3 py-1.5 text-sm text-paper-2 transition-colors hover:text-paper"
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          <Link
            href={SIM}
            className="rounded-full bg-paper px-4 py-1.5 text-sm font-medium text-ink hover:bg-white"
          >
            Open simulator
          </Link>
        </nav>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="blueprint pointer-events-none absolute inset-0" aria-hidden />
      <div
        className="pointer-events-none absolute -top-40 right-[-10%] h-[36rem] w-[36rem] rounded-full bg-flow/10 blur-[120px]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-7xl px-6 pt-32 md:px-10 md:pt-40">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="inline-flex items-center gap-2.5 rounded-full border border-line bg-paper/[0.03] px-4 py-2 text-sm text-paper-2">
            <span className="live-dot size-2 rounded-full bg-flow" aria-hidden />
            The simulation runs in your browser. No sign-up.
          </p>
          <p className="font-mono text-xs tracking-wide text-mist">Is your design load-bearing?</p>
        </div>

        <h1 className="mt-14 text-[clamp(3.25rem,9vw,8.75rem)] leading-[0.92] font-semibold tracking-[-0.05em]">
          Draw a system.
          <br />
          Press play.
          <br />
          <span className="text-heat">Watch it break.</span>
        </h1>

        <div className="mt-12 grid items-end gap-10 md:grid-cols-[1.2fr_1fr]">
          <p className="max-w-xl text-lg leading-relaxed text-paper-2 md:text-xl">
            {APP_NAME} is a system design simulator. Draw load balancers, services, caches, queues
            and databases, give each box a capacity, and send traffic through it. Queues fill,
            latency climbs and the bottleneck turns red. Change one thing and run it again.
          </p>
          <div className="flex flex-wrap items-center gap-3 md:justify-end">
            <Button href={SIM}>Open the simulator</Button>
            <Button href={scenarioHref(SCENARIOS[0]!.id)} variant="outline">
              Try a broken system
            </Button>
          </div>
        </div>

        <figure className="mt-20 overflow-hidden rounded-2xl border border-line bg-ink-2/80 shadow-2xl shadow-black/50">
          <div className="flex items-center justify-between gap-4 border-b border-line px-5 py-3 font-mono text-xs text-mist">
            <span className="flex items-center gap-2">
              <span className="size-2 rounded-full bg-heat" aria-hidden />
              url-shortener.json
            </span>
            <span className="hidden sm:inline">▶ playing · seed 42 · 19.7 / 60 s</span>
          </div>
          <div className="px-3 py-6 md:px-8 md:py-10">
            <HeroDiagram />
          </div>
          <figcaption className="grid grid-cols-2 border-t border-line font-mono text-xs md:grid-cols-4">
            {[
              ['p99 latency', '153 ms', 'text-heat'],
              ['errors', '42%', 'text-heat'],
              ['database', '100% busy', 'text-heat'],
              ['bottleneck', 'database', 'text-paper'],
            ].map(([label, value, tone]) => (
              <div key={label} className="border-line px-5 py-4 not-last:border-r">
                <div className="tracking-wide text-mist-2 uppercase">{label}</div>
                <div className={`mt-1 text-base ${tone}`}>{value}</div>
              </div>
            ))}
          </figcaption>
        </figure>
        <p className="mt-4 font-mono text-xs text-mist-2">
          The first built-in scenario, as the engine reports it. Your job: get p99 under 100 ms.
        </p>
      </div>

      <div className="relative mt-24 overflow-hidden border-y border-line py-5" aria-hidden>
        <div className="marquee flex w-max gap-10 font-mono text-sm tracking-[0.25em] whitespace-nowrap text-mist uppercase">
          {[...TERMS, ...TERMS].map((term, i) => (
            <span key={i} className="flex items-center gap-10">
              {term}
              <span className={i % 3 === 2 ? 'text-heat' : 'text-flow'}>●</span>
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

function Idea() {
  return (
    <section className="mx-auto max-w-7xl px-6 py-24 md:px-10 md:py-32">
      <Eyebrow n="01">The idea</Eyebrow>
      <div className="mt-8 grid gap-12 md:grid-cols-[1.4fr_1fr]">
        <h2 className="text-5xl leading-[0.98] font-semibold tracking-[-0.04em] text-balance md:text-7xl">
          Whiteboards never fall over. This one does.
        </h2>
        <p className="self-end text-lg leading-relaxed text-paper-2">
          System designs are usually argued with boxes and arrows that nobody tests. Here every box
          behaves like the real thing, simplified: a service has workers and a queue, a database has
          a connection pool, a client gives up and retries. Send more traffic than the design can
          carry and you see it, with numbers.
        </p>
      </div>
      <dl className="mt-20 grid border-t border-line sm:grid-cols-2 lg:grid-cols-4">
        {STATS.map((s) => (
          <div
            key={s.value}
            className="border-line py-8 pr-6 sm:not-last:border-r sm:[&:nth-child(n+2)]:pl-6"
          >
            <dt className="sr-only">{s.label}</dt>
            <dd className="text-5xl font-semibold tracking-[-0.04em]">{s.value}</dd>
            <dd className="mt-3 max-w-56 text-sm text-mist">{s.label}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function How() {
  return (
    <Section
      id="how"
      n="02"
      label="How it works"
      title="Three steps. Then do them again."
      intro="The loop is the point: change one setting, run it again, and see what moved."
    >
      <ol className="divide-y divide-line border-y border-line">
        {STEPS.map((step, i) => (
          <li
            key={step.title}
            className="grid gap-8 py-12 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
          >
            <div className="outline-numeral text-[clamp(5rem,12vw,10rem)] leading-none font-semibold tracking-[-0.06em]">
              {String(i + 1).padStart(2, '0')}
            </div>
            <div>
              <h3 className="text-3xl font-semibold tracking-[-0.03em] md:text-4xl">
                {step.title}
              </h3>
              <p className="mt-4 max-w-xl text-lg leading-relaxed text-paper-2">{step.text}</p>
              <p className="mt-8 font-mono text-xs tracking-[0.2em] text-mist uppercase">
                What you get
              </p>
              <ul className="mt-4 space-y-3">
                {step.items.map((item) => (
                  <li key={item} className="flex gap-4 text-paper">
                    <span className="mt-3 h-px w-4 shrink-0 bg-flow" aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function Scenarios() {
  return (
    <Section
      id="scenarios"
      n="03"
      label="Scenarios"
      title={
        <>
          Five broken systems. <span className="text-mist">Fix them.</span>
        </>
      }
      intro="Each one fails its goals as shipped. Goals are checked when the run finishes, and hints are there if you get stuck."
    >
      <ol className="border-t border-line">
        {SCENARIOS.map((s, i) => (
          <li key={s.id} className="border-b border-line">
            <Link
              href={scenarioHref(s.id)}
              className="group grid items-baseline gap-x-8 gap-y-3 py-8 transition-colors hover:bg-paper/[0.02] md:grid-cols-[4rem_minmax(0,1.2fr)_minmax(0,1fr)_auto]"
            >
              <span className="font-mono text-sm text-mist-2">
                {String(i + 1).padStart(2, '0')}
              </span>
              <span>
                <span className="block text-2xl font-semibold tracking-[-0.02em] transition-colors group-hover:text-flow md:text-3xl">
                  {s.title}
                </span>
                <span className="mt-2 block text-paper-2">{s.summary}</span>
              </span>
              <span className="flex flex-wrap gap-2">
                {s.goals.map((goal, g) => (
                  <span
                    key={g}
                    className="rounded-full border border-line px-3 py-1 font-mono text-xs text-mist"
                  >
                    {describeGoal(goal, s.diagram)}
                  </span>
                ))}
              </span>
              <span className="flex items-center gap-2 text-sm text-paper-2 group-hover:text-paper">
                Play {ARROW}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </Section>
  );
}

function ValidationTable() {
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-line">
      <table className="w-full font-mono text-xs tabular-nums">
        <caption className="sr-only">Average time in system, theory against simulation</caption>
        <thead className="text-mist-2">
          <tr className="border-b border-line">
            {['model', 'load', 'theory', 'simulated', 'off by'].map((h, i) => (
              <th
                key={h}
                scope="col"
                className={`px-4 py-2.5 font-normal ${i ? 'text-right' : 'text-left'}`}
              >
                {h}
                {(h === 'theory' || h === 'simulated') && ' (ms)'}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-paper-2">
          {VALIDATION.map((row) => (
            <tr key={row.join()} className="border-b border-line last:border-0">
              {row.map((cell, i) => (
                <td
                  key={i}
                  className={`px-4 py-2 ${i ? 'text-right' : 'text-left'} ${i === 4 ? 'text-flow' : ''}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Engine() {
  return (
    <Section
      id="engine"
      n="04"
      label="Under the hood"
      title="Numbers you can check."
      intro="The simulation is the product, so it was tested before anything was drawn."
    >
      <div className="border-t border-line">
        {ENGINE.map((item, i) => (
          <div
            key={item.title}
            className="grid gap-6 border-b border-line py-10 md:grid-cols-[4rem_minmax(0,1fr)_minmax(0,1.2fr)]"
          >
            <span className="font-mono text-sm text-mist-2">{String(i + 1).padStart(2, '0')}</span>
            <h3 className="text-2xl font-semibold tracking-[-0.03em] md:text-3xl">{item.title}</h3>
            <div>
              <p className="text-lg leading-relaxed text-paper-2">{item.text}</p>
              {item.extra === 'table' && <ValidationTable />}
            </div>
          </div>
        ))}
      </div>
      <ul className="mt-12 flex flex-wrap gap-2" aria-label="Built with">
        {STACK.map((tech) => (
          <li
            key={tech}
            className="rounded-full border border-line px-3.5 py-1.5 font-mono text-xs text-mist"
          >
            {tech}
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Share() {
  return (
    <Section id="share" n="05" label="Sharing" title="Send a link, not a screenshot.">
      <div className="grid items-center gap-12 md:grid-cols-2">
        <div className="space-y-5 text-lg leading-relaxed text-paper-2">
          <p>
            Save a design and share the link. Whoever opens it can run it, read-only, and fork their
            own copy to change.
          </p>
          <p>
            There are no accounts. The link is the access, and only the browser that made it can
            update it.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-ink-2 p-6" aria-hidden>
          <p className="font-mono text-xs tracking-[0.2em] text-mist-2 uppercase">Shared diagram</p>
          <p className="mt-4 text-2xl font-semibold tracking-[-0.02em]">My shortener</p>
          <p className="mt-2 truncate rounded-lg border border-line bg-ink px-3 py-2 font-mono text-sm text-paper-2">
            /d/UhzxG9KAZSySpo2bgw6Uw
          </p>
          <div className="mt-5 flex flex-wrap gap-2 text-sm">
            <span className="rounded-full border border-line-strong px-4 py-1.5">▶ Play</span>
            <span className="rounded-full border border-flow/60 px-4 py-1.5 text-flow">
              Fork to edit
            </span>
          </div>
        </div>
      </div>
    </Section>
  );
}

function Closing() {
  return (
    <section className="relative overflow-hidden border-t border-line">
      <div
        className="pointer-events-none absolute bottom-[-12rem] left-1/2 h-[28rem] w-[48rem] -translate-x-1/2 rounded-full bg-heat/10 blur-[120px]"
        aria-hidden
      />
      <div className="relative mx-auto max-w-7xl px-6 py-28 text-center md:px-10 md:py-40">
        <p className="font-mono text-xs tracking-[0.2em] text-mist uppercase">Your turn</p>
        <h2 className="mt-6 text-[clamp(3rem,8vw,7.5rem)] leading-[0.95] font-semibold tracking-[-0.05em]">
          Find the bottleneck.
        </h2>
        <div className="mt-12 flex flex-wrap justify-center gap-3">
          <Button href={SIM}>Open the simulator</Button>
          <Button href={scenarioHref(SCENARIOS[0]!.id)} variant="outline">
            Start with scenario 1
          </Button>
        </div>
        <p className="mt-8 font-mono text-xs text-mist-2">
          Best on a laptop or desktop. Editing needs a mouse or trackpad.
        </p>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-line">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-8 font-mono text-xs text-mist-2 md:px-10">
        <span className="flex items-center gap-3 text-mist">
          <LogoMark className="size-6" />
          {APP_NAME}
        </span>
        <span>Built with ❤️ by Pritam Kumar Manohari</span>
        <a href="#top" className="hover:text-paper">
          Back to top ↑
        </a>
      </div>
    </footer>
  );
}

export default function Landing() {
  return (
    <div id="top" className="min-h-dvh bg-ink text-paper selection:bg-flow/30">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-paper px-4 py-2 text-ink focus:not-sr-only focus:fixed focus:top-4 focus:left-4"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Idea />
        <How />
        <Scenarios />
        <Engine />
        <Share />
        <Closing />
      </main>
      <Footer />
    </div>
  );
}
