import base from '@sds/config/eslint';

export default [
  ...base,
  {
    files: ['src/**/*.ts'],
    rules: {
      // Runs must be repeatable: all randomness comes from the seeded generator.
      'no-restricted-properties': ['error', { object: 'Math', property: 'random' }],
    },
  },
];
