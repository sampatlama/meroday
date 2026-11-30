// Writes .env.local for the app from the running LOCAL Supabase stack.
// Only the API URL and the publishable key are written; secret keys never are.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const output = execFileSync('npx', ['supabase', 'status', '-o', 'env'], { encoding: 'utf8' });
const env = Object.fromEntries(
  output
    .split('\n')
    .map((line) => /^([A-Z_]+)="?([^"]*)"?$/.exec(line.trim()))
    .filter(Boolean)
    .map((m) => [m[1], m[2]]),
);

const url = env.API_URL;
const key = env.PUBLISHABLE_KEY || env.ANON_KEY;
if (!url || !key || key.startsWith('sb_secret_')) {
  console.error('Local Supabase is not running. Start it with `npm run db:start:full`.');
  process.exit(1);
}

writeFileSync(
  '.env.local',
  `# Local Supabase stack (from \`supabase status\`). Public values only. Not committed.\n` +
    `EXPO_PUBLIC_SUPABASE_URL=${url}\nEXPO_PUBLIC_SUPABASE_KEY=${key}\n`,
);
console.log(`Wrote .env.local for ${url}`);
