import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// The same files Next.js reads. Variables already set win.
for (const file of ['.env.local', '.env']) if (existsSync(file)) process.loadEnvFile(file);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Migrations need a direct connection; a pooled one is fine for the running app.
  // Empty is fine for `prisma generate`, which needs no database.
  datasource: { url: process.env.DIRECT_URL || process.env.DATABASE_URL || '' },
});
