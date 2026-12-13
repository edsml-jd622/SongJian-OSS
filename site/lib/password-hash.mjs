import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// OWASP's 16 MiB scrypt profile; fixed cost also prevents DB-controlled costs.
const options = { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 };
const derive = (password, salt) => new Promise((resolve, reject) => scrypt(password, salt, 32, options, (error, key) => error ? reject(error) : resolve(key)));
const pattern = /^scrypt\$16384\$8\$5\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{43})$/;
// A nonexistent account still performs the same expensive password derivation.
const dummy = 'scrypt$16384$8$5$' + Buffer.alloc(16).toString('base64url') + '$' + Buffer.alloc(32).toString('base64url');
export function validPassword(password) {
 return typeof password === 'string' && [...password].length >= 15 && [...password].length <= 128 && new TextEncoder().encode(password).length <= 512;
}
export async function hashPassword(password) {
 if (!validPassword(password)) throw Error('密码须为15–128个字符。');
 const salt = randomBytes(16), value = await derive(password, salt);
 return `scrypt$16384$8$5$${salt.toString('base64url')}$${value.toString('base64url')}`;
}
export async function verifyPassword(password, stored) {
 const match = pattern.exec(typeof stored === 'string' ? stored : '') ?? pattern.exec(dummy);
 const bounded = typeof password === 'string' && new TextEncoder().encode(password).length <= 512 ? password : '';
 const actual = await derive(bounded, Buffer.from(match[1], 'base64url'));
 const equal = timingSafeEqual(actual, Buffer.from(match[2], 'base64url'));
 return !!stored && pattern.test(stored) && validPassword(password) && equal;
}
