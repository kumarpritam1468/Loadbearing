'use client';

import { useReactFlow } from '@xyflow/react';
import { useEffect, useRef, useState } from 'react';
import { controller, useSim } from '@/lib/sim/controller';
import { ParticlePool } from '@/lib/sim/particles';

/** Indexed by hop status: ok, retry, failed. */
const COLORS = ['#38bdf8', '#fbbf24', '#f87171'];
const SAMPLES = 64;
const SIZE = 8;
/** A frame gap longer than this (a hidden tab) does not move particles further. */
const MAX_STEP_MS = 100;

interface Path {
  element: SVGPathElement;
  d: string;
  /** x, y pairs evenly spaced along the edge, in canvas coordinates. */
  points: Float32Array;
}

function sprite(color: string, ratio: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.ceil(SIZE * ratio);
  const context = canvas.getContext('2d')!;
  context.fillStyle = color;
  context.beginPath();
  context.arc(canvas.width / 2, canvas.height / 2, canvas.width / 2, 0, Math.PI * 2);
  context.fill();
  return canvas;
}

/** Look up the drawn edge, resampling only when its shape changes. */
function pathFor(root: Element, id: string, cache: Map<string, Path>): Path | undefined {
  let path = cache.get(id);
  const element = path?.element.isConnected
    ? path.element
    : root.querySelector<SVGPathElement>(
        `.react-flow__edge[data-id="${CSS.escape(id)}"] path.react-flow__edge-path`,
      );
  if (!element) return undefined;
  const d = element.getAttribute('d') ?? '';
  if (path?.element === element && path.d === d) return path;

  const points = new Float32Array((SAMPLES + 1) * 2);
  const length = element.getTotalLength();
  for (let i = 0; i <= SAMPLES; i++) {
    const p = element.getPointAtLength((length * i) / SAMPLES);
    points[i * 2] = p.x;
    points[i * 2 + 1] = p.y;
  }
  path = { element, d, points };
  cache.set(id, path);
  return path;
}

/** Requests drawn as dots over the canvas. Nothing here goes through React per frame. */
export function ParticleLayer() {
  const ref = useRef<HTMLCanvasElement>(null);
  const meter = useRef<HTMLDivElement>(null);
  const { getViewport } = useReactFlow();
  const [showMeter] = useState(() => new URLSearchParams(window.location.search).has('perf'));

  useEffect(() => {
    const canvas = ref.current!;
    const context = canvas.getContext('2d')!;
    const root = canvas.parentElement!;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const pool = new ParticlePool();
    const paths = new Map<string, Path>();
    let edges: string[] = [];
    /** This frame's path for each edge; reused so that drawing allocates as little as possible. */
    const current: (Path | undefined)[] = [];
    let ratio = 0;
    let sprites: HTMLCanvasElement[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let previous = 0;
    /** Particle clock: stops while the simulation is paused. */
    let clock = 0;
    let frames = 0;
    let meterAt = 0;

    const resize = () => {
      ratio = window.devicePixelRatio || 1;
      width = root.clientWidth;
      height = root.clientHeight;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      sprites = COLORS.map((color) => sprite(color, ratio));
    };

    const draw = () => {
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (!pool.count) return;
      const { x, y, zoom } = getViewport();
      context.setTransform(ratio * zoom, 0, 0, ratio * zoom, ratio * x, ratio * y);
      for (let i = 0; i < edges.length; i++) current[i] = pathFor(root, edges[i]!, paths);
      // One pass per colour; responses are smaller and sit just below requests.
      for (let status = 0; status < COLORS.length; status++) {
        const image = sprites[status]!;
        for (let i = 0; i < pool.count; i++) {
          const flags = pool.flags[i]!;
          if (flags >> 1 !== status) continue;
          const t = (clock - pool.start[i]!) / pool.travel[i]!;
          const path = current[pool.edge[i]!];
          if (t < 0 || !path) continue;
          const response = flags & 1;
          const at = (response ? 1 - t : t) * SAMPLES;
          const k = Math.min(SAMPLES - 1, at | 0);
          const f = at - k;
          const p = path.points;
          const size = response ? SIZE * 0.6 : SIZE;
          context.drawImage(
            image,
            p[k * 2]! + (p[k * 2 + 2]! - p[k * 2]!) * f - size / 2,
            p[k * 2 + 1]! + (p[k * 2 + 3]! - p[k * 2 + 1]!) * f - size / 2 + (response ? 4 : -2),
            size,
            size,
          );
        }
      }
    };

    const loop = (time: number) => {
      const step = previous ? Math.min(MAX_STEP_MS, time - previous) : 0;
      previous = time;
      const { status } = useSim.getState();
      if (status !== 'paused') clock += step;
      pool.expire(clock);
      draw();
      if (meter.current) {
        frames++;
        if (time - meterAt >= 500) {
          const fps = Math.round((frames * 1000) / (time - meterAt));
          meter.current.textContent = `${fps} fps · ${pool.count} particles`;
          frames = 0;
          meterAt = time;
        }
      }
      // Sleep when there is nothing left to move.
      if (status === 'playing' || pool.count) frame = requestAnimationFrame(loop);
      else {
        frame = previous = 0;
        if (meter.current) meter.current.textContent = `idle · ${pool.count} particles`;
      }
    };
    const wake = () => {
      frame ||= requestAnimationFrame(loop);
    };
    const clear = () => {
      pool.clear();
      paths.clear();
      wake();
    };

    const observer = new ResizeObserver(() => {
      resize();
      wake();
    });
    observer.observe(root);
    resize();

    const unhop = controller.onHops((hops, edgeIds) => {
      if (reduced.matches || document.hidden) return;
      edges = edgeIds;
      pool.add(hops, clock);
      wake();
    });
    const unsubscribe = useSim.subscribe((s, before) => {
      if (s.run !== before.run) clear();
      else if (s.status !== before.status) wake();
    });

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      unhop();
      unsubscribe();
    };
  }, [getViewport]);

  return (
    <>
      <canvas
        ref={ref}
        aria-hidden
        className="pointer-events-none absolute inset-0 z-[5] h-full w-full"
      />
      {showMeter && (
        <div
          ref={meter}
          className="pointer-events-none absolute right-2 bottom-2 z-10 rounded bg-neutral-900/90 px-2 py-1 font-mono text-xs"
        />
      )}
    </>
  );
}
