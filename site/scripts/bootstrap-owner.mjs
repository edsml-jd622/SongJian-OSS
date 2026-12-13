import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '../lib/password-hash.mjs';

async function bootstrap() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length && args[0] !== '--remote')) {
    throw Error('Usage: node --env-file-if-exists=.dev.vars scripts/bootstrap-owner.mjs [--remote]');
  }
  const email = process.env.SONGJIAN_OWNER_EMAIL?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw Error('Set SONGJIAN_OWNER_EMAIL to the address configured on the site.');
  }
  const passwordHash = await hashPassword(process.env.SONGJIAN_BOOTSTRAP_PASSWORD);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const now = Date.now();
  const sql = `INSERT INTO auth_accounts (space_id,email,email_verified_at,password_hash,created_at) VALUES ('owner',${quote(email)},${now},${quote(passwordHash)},${now});`;
  const folder = await mkdtemp(join(tmpdir(), 'songjian-owner-'));
  try {
    const file = join(folder, 'owner.sql');
    await writeFile(file, sql, { mode: 0o600, flag: 'wx' });
    const cli = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));
    const env = { ...process.env };
    delete env.SONGJIAN_BOOTSTRAP_PASSWORD;
    const result = spawnSync(process.execPath, [cli, 'd1', 'execute', 'AUTH_DB', args[0] ?? '--local', '--file', file], {
      env, encoding: 'utf8', windowsHide: true,
    });
    if (result.status !== 0) throw Error('Owner setup failed. Apply AUTH_DB migrations and check whether an owner already exists.');
    console.log('Owner account created.');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

bootstrap().catch(error => { console.error(error.message); process.exitCode = 1; });
