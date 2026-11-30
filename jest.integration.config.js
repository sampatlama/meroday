// Integration tests against the LOCAL Supabase stack (npm run db:start:full).
// They exercise the app's real data-access code with real Supabase Auth.
module.exports = {
  preset: 'jest-expo/node',
  rootDir: __dirname,
  testMatch: ['<rootDir>/tests/integration/**/*.test.ts'],
  globalSetup: '<rootDir>/tests/integration/globalSetup.js',
  testTimeout: 30000,
  maxWorkers: 1,
};
