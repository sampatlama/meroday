// Reads the local stack's URL and PUBLISHABLE key. No secret keys are used by these tests:
// everything runs as ordinary signed-in users, exactly like the app.
const { execFileSync } = require('node:child_process');

module.exports = async () => {
  let output;
  try {
    output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' });
  } catch {
    throw new Error('Local Supabase is not running. Start it with `npm run db:start:full`.');
  }
  const env = Object.fromEntries(
    output
      .split('\n')
      .map((line) => /^([A-Z_]+)="?([^"]*)"?$/.exec(line.trim()))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  if (!env.API_URL || !(env.PUBLISHABLE_KEY || env.ANON_KEY) || !env.MAILPIT_URL) {
    throw new Error('Local Supabase must run with Auth and Mailpit (`npm run db:start:full`).');
  }
  process.env.IT_SUPABASE_URL = env.API_URL;
  process.env.IT_SUPABASE_KEY = env.PUBLISHABLE_KEY || env.ANON_KEY;
  process.env.IT_MAILPIT_URL = env.MAILPIT_URL;
};
