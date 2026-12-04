import { APP_NAME } from '@sds/shared';
import { Title } from './title';

export default function Home() {
  return (
    <main className="grid min-h-screen place-content-center text-center">
      <Title text={APP_NAME} />
      <p className="mt-2 text-neutral-400">Draw a system, then run traffic through it.</p>
    </main>
  );
}
