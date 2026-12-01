// Unit, component and navigation tests (jest-expo). Integration tests use
// jest.integration.config.js (local Supabase stack); PDF fixture tests run in Deno
// (npm run test:pdf), the same runtime as the Edge Function.
module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/tests/integration/'],
};
