import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME } from '@sds/shared';
import './globals.css';

export const metadata: Metadata = { title: APP_NAME };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-neutral-950 text-neutral-100">{children}</body>
    </html>
  );
}
