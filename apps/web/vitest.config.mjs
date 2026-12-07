import { fileURLToPath } from 'node:url';

export default {
  // Some tests run whole simulations, which take much longer on a CI runner.
  test: { testTimeout: 30_000 },
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
};
