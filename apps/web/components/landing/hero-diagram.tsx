import { CATALOG } from '@/lib/catalog';
import type { NodeType } from '@sds/shared';

const W = 186;
const H = 74;
const FLOW = '#4cc9f0';
const HEAT = '#ff6b3d';
const WARM = '#f5b74a';

interface Box {
  id: string;
  kind: NodeType;
  title: string;
  detail: string;
  x: number;
  y: number;
  /** Utilisation, 0 to 1; no ring when absent. */
  busy?: number;
  hot?: boolean;
}

/** The first built-in scenario, frozen at the moment the database gives out. */
const BOXES: Box[] = [
  { id: 'client', kind: 'client', title: 'Client', detail: '10,000 RPS', x: 14, y: 143 },
  { id: 'lb', kind: 'loadBalancer', title: 'Load Balancer', detail: 'round-robin', x: 236, y: 143 },
  { id: 'api1', kind: 'service', title: 'API 1', detail: '400 workers', x: 480, y: 38, busy: 0.77 },
  {
    id: 'api2',
    kind: 'service',
    title: 'API 2',
    detail: '400 workers',
    x: 480,
    y: 248,
    busy: 0.78,
  },
  {
    id: 'db',
    kind: 'database',
    title: 'Database',
    detail: '50 connections',
    x: 740,
    y: 143,
    busy: 1,
    hot: true,
  },
];

const mid = (b: Box) => b.y + H / 2;
const box = (id: string) => BOXES.find((b) => b.id === id)!;
const curve = (x1: number, y1: number, x2: number, y2: number) => {
  const c = (x1 + x2) / 2;
  return `C${c} ${y1} ${c} ${y2} ${x2} ${y2}`;
};

/** Each route runs the whole way, through the boxes, so a dot never jumps. */
function route(via: Box) {
  const [client, lb, db] = [box('client'), box('lb'), box('db')];
  return [
    `M${client.x + W} ${mid(client)}`,
    `L${lb.x + W} ${mid(lb)}`,
    curve(lb.x + W, mid(lb), via.x, mid(via)),
    `L${via.x + W} ${mid(via)}`,
    curve(via.x + W, mid(via), db.x, mid(db)),
    `L${db.x + 40} ${mid(db)}`,
  ].join(' ');
}

const ROUTES = [route(box('api1')), route(box('api2'))];
const DOTS = 14;
const DURATION = 2.8;

function Ring({ x, y, value, color }: { x: number; y: number; value: number; color: string }) {
  const r = 13;
  const length = 2 * Math.PI * r;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r={r} fill="none" stroke="rgb(243 240 234 / 0.1)" strokeWidth="3.5" />
      <circle
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="3.5"
        strokeDasharray={`${length * value} ${length}`}
        transform="rotate(-90)"
        strokeLinecap="round"
      />
      <text y="3.5" textAnchor="middle" fontSize="9" fill="#f3f0ea" className="font-mono">
        {Math.round(value * 100)}
      </text>
    </g>
  );
}

export function HeroDiagram() {
  return (
    <svg
      viewBox="0 0 940 360"
      className="h-auto w-full"
      role="img"
      aria-label="A client sends 10,000 requests a second through a load balancer and two services to one database. The database is 100% busy and marked as the bottleneck."
    >
      {/* Connections */}
      {ROUTES.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="rgb(243 240 234 / 0.22)" strokeWidth="1.5" />
      ))}

      {/* Requests: drawn under the boxes, so they disappear into them */}
      {ROUTES.map((d, r) => (
        <g key={r} className="particle">
          <path id={`route-${r}`} d={d} fill="none" stroke="none" />
          {Array.from({ length: DOTS }, (_, i) => {
            const failed = (i + r * 3) % 5 === 0;
            return (
              <circle key={i} r="3.5" fill={failed ? HEAT : FLOW}>
                <animateMotion
                  dur={`${DURATION}s`}
                  begin={`-${((i + r / 2) * DURATION) / DOTS}s`}
                  repeatCount="indefinite"
                >
                  <mpath href={`#route-${r}`} />
                </animateMotion>
              </circle>
            );
          })}
        </g>
      ))}

      {/* Boxes */}
      {BOXES.map((b) => {
        const { icon, color } = CATALOG[b.kind];
        const ring = b.busy === undefined ? null : b.hot ? HEAT : b.busy > 0.7 ? WARM : FLOW;
        return (
          <g key={b.id} className={b.hot ? 'hot-box' : undefined}>
            <rect
              x={b.x}
              y={b.y}
              width={W}
              height={H}
              rx="12"
              fill="#121214"
              stroke={
                b.hot ? HEAT : ring === WARM ? 'rgb(245 183 74 / 0.6)' : 'rgb(243 240 234 / 0.2)'
              }
              strokeWidth={b.hot ? 2 : 1.25}
            />
            <rect x={b.x + 12} y={b.y + 14} width="26" height="26" rx="6" fill={color} />
            <text
              x={b.x + 25}
              y={b.y + 31}
              textAnchor="middle"
              fontSize="10"
              fontWeight="700"
              fill="#0b0b0c"
            >
              {icon}
            </text>
            <text x={b.x + 47} y={b.y + 26} fontSize="14" fontWeight="600" fill="#f3f0ea">
              {b.title}
            </text>
            <text x={b.x + 47} y={b.y + 42} fontSize="10.5" fill="#a9a59d" className="font-mono">
              {b.detail}
            </text>
            {ring && <Ring x={b.x + W - 24} y={b.y + 27} value={b.busy!} color={ring} />}
            {b.hot && (
              <>
                {/* Queue full */}
                <rect x={b.x + 12} y={b.y + 55} width={W - 24} height="5" rx="2.5" fill={HEAT} />
                <rect x={b.x + 12} y={b.y - 11} width="84" height="18" rx="5" fill={HEAT} />
                <text
                  x={b.x + 54}
                  y={b.y + 2}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="700"
                  letterSpacing="1"
                  fill="#0b0b0c"
                  className="font-mono"
                >
                  BOTTLENECK
                </text>
              </>
            )}
            {!b.hot && b.busy !== undefined && (
              <rect
                x={b.x + 12}
                y={b.y + 55}
                width={W - 24}
                height="5"
                rx="2.5"
                fill="rgb(243 240 234 / 0.08)"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
}
