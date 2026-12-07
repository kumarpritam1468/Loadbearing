import type { Metadata } from 'next';
import { Editor } from '@/components/editor';

export const metadata: Metadata = { title: 'Simulator' };

export default function SimulatorPage() {
  return <Editor />;
}
