import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME } from '@sds/shared';
import './globals.css';

const site = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  title: APP_NAME,
  // Share-preview images need absolute URLs. Vercel works this out by itself.
  ...(site && { metadataBase: new URL(site) }),
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-neutral-950 text-neutral-100">{children}</body>
    </html>
  );
}
