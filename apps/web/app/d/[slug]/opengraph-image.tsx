import { ImageResponse } from 'next/og';
import { APP_NAME, APP_TAGLINE } from '@sds/shared';
import { CATALOG } from '@/lib/catalog';
import { BOX, layout } from '@/lib/preview';
import { loadPreview } from '@/lib/server/preview';

export const alt = 'Diagram preview';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

const FRAME = { width: 1100, height: 440 };

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const preview = await loadPreview((await params).slug);
  const placed =
    preview && preview.diagram.nodes.length
      ? layout(preview.diagram, FRAME.width, FRAME.height)
      : null;
  const width = placed ? BOX.width * placed.scale : 0;
  const height = placed ? BOX.height * placed.scale : 0;

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '40px 50px',
        background: '#0a0a0a',
        color: '#f5f5f5',
      }}
    >
      <div style={{ display: 'flex', fontSize: 48 }}>
        {(preview?.title ?? APP_NAME).slice(0, 40)}
      </div>
      <div style={{ display: 'flex', fontSize: 24, color: '#a3a3a3' }}>
        {APP_NAME} · {APP_TAGLINE.toLowerCase()}
      </div>
      {placed && (
        <div style={{ display: 'flex', position: 'relative', marginTop: 24, ...FRAME }}>
          <svg
            width={FRAME.width}
            height={FRAME.height}
            style={{ position: 'absolute', left: 0, top: 0 }}
          >
            {preview!.diagram.edges.map((e) => {
              const from = placed.boxes.get(e.from)!;
              const to = placed.boxes.get(e.to)!;
              return (
                <line
                  key={e.id}
                  x1={from.x + width}
                  y1={from.y + height / 2}
                  x2={to.x}
                  y2={to.y + height / 2}
                  stroke="#737373"
                  strokeWidth="3"
                />
              );
            })}
          </svg>
          {[...placed.boxes.values()].map(({ node, x, y }) => (
            <div
              key={node.id}
              style={{
                position: 'absolute',
                left: x,
                top: y,
                width,
                height,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 10,
                border: `3px solid ${CATALOG[node.type].color}`,
                background: '#171717',
                fontSize: Math.max(10, 22 * placed.scale),
                overflow: 'hidden',
              }}
            >
              {(node.label || CATALOG[node.type].title).slice(0, 14)}
            </div>
          ))}
        </div>
      )}
    </div>,
    size,
  );
}
