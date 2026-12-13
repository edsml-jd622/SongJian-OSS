import { DurableObject } from 'cloudflare:workers';
import { hashPassword, verifyPassword } from './password-hash.mjs';

// Internal RPC only. Passwords never enter object storage or application logs.
// SQLite-backed namespace is available on Free; this object does not use SQL.
export class PasswordHasher extends DurableObject {
 async hash(password: string) {
  return this.ctx.blockConcurrencyWhile(() => hashPassword(password));
 }
 async verify(password: string, stored: string | null) {
  return this.ctx.blockConcurrencyWhile(() => verifyPassword(password, stored));
 }
}
