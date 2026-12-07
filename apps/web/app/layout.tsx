import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { APP_NAME, APP_TAGLINE } from '@sds/shared';
import './globals.css';

const sans = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });
const mono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

const site = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  title: { default: `${APP_NAME} · ${APP_TAGLINE}`, template: `%s · ${APP_NAME}` },
  description: `Is your design load-bearing? ${APP_NAME} is a ${APP_TAGLINE.toLowerCase()}: draw load balancers, services, caches, queues and databases, press play and watch where it breaks.`,
  // Share-preview images need absolute URLs. Vercel works this out by itself.
  ...(site && { metadataBase: new URL(site) }),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="bg-neutral-950 font-sans text-neutral-100 antialiased">{children}</body>
    </html>
  );
}
