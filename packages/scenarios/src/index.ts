import addACache from './data/add-a-cache.json' with { type: 'json' };
import absorbASpike from './data/absorb-a-spike.json' with { type: 'json' };
import retryStorm from './data/retry-storm.json' with { type: 'json' };
import scaleOut from './data/scale-out.json' with { type: 'json' };
import urlShortener from './data/url-shortener.json' with { type: 'json' };
import { scenarioSchema, type Scenario } from './schema.js';

export * from './goals.js';
export * from './schema.js';

/** In the order they are meant to be played. Invalid data fails at load, and in tests. */
export const SCENARIOS: Scenario[] = [
  urlShortener,
  addACache,
  absorbASpike,
  retryStorm,
  scaleOut,
].map((raw) => scenarioSchema.parse(raw));
