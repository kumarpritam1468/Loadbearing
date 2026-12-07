import type { Metadata } from 'next';
import { APP_NAME } from '@sds/shared';
import { SharedViewer } from '@/components/shared-viewer';
import { loadPreview } from '@/lib/preview';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const preview = await loadPreview((await params).slug);
  const title = preview ? `${preview.title} · ${APP_NAME}` : APP_NAME;
  const description = 'Run this system design and watch where it breaks.';
  return {
    title,
    description,
    openGraph: { title, description },
    twitter: { card: 'summary_large_image' },
    // Links are unlisted: whoever has one may look, search engines should not.
    robots: { index: false },
  };
}

export default async function SharedPage({ params }: Props) {
  const { slug } = await params;
  return <SharedViewer key={slug} slug={slug} />;
}
