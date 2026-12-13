import { AsyncLocalStorage } from 'node:async_hooks';

// Only the verified standalone entry point may choose bindings. Never take a
// database, bucket, role, or space ID from a browser header or request body.
const context = new AsyncLocalStorage();
export const currentSpace = () => context.getStore() ?? null;
export const runWithSpace = (space, callback) => context.run(space, callback);
export const ownerSpace = env => ({
  id: 'owner', email: env.SONGJIAN_OWNER_EMAIL?.trim().toLowerCase() ?? '',
  owner: true, db: env.DB, bucket: env.BUCKET,
});

export function configuredSpaces(env) {
  const owner = ownerSpace(env);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(owner.email)) throw Error('Missing or invalid SONGJIAN_OWNER_EMAIL');
  if (!env.PRIVATE_SPACE_MEMBERS) return [owner];
  const members = JSON.parse(env.PRIVATE_SPACE_MEMBERS);
  if (!Array.isArray(members) || members.length > 70) throw Error('Invalid private space configuration');
  const ids = new Set(['owner']), emails = new Set([owner.email]), databases = new Set([env.DB]), buckets = new Set([env.BUCKET]);
  const bindings = new Set(['DB', 'BUCKET']);
  const spaces = members.map(member => {
    if (!member || typeof member !== 'object' || Object.keys(member).some(key => !['id', 'email', 'database', 'bucket'].includes(key)) ||
        !/^[a-z][a-z0-9-]{2,31}$/.test(member.id ?? '') || member.id === 'owner' ||
        typeof member.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email) || member.email !== member.email.trim().toLowerCase() ||
        !/^SPACE_[A-Z0-9_]+_DB$/.test(member.database ?? '') || !/^SPACE_[A-Z0-9_]+_BUCKET$/.test(member.bucket ?? '')) throw Error('Invalid private space member');
    const db = env[member.database], bucket = env[member.bucket];
    if (!db?.prepare || !bucket?.get || ids.has(member.id) || emails.has(member.email) ||
        bindings.has(member.database) || bindings.has(member.bucket) || databases.has(db) || buckets.has(bucket)) throw Error('Private space bindings must be distinct');
    ids.add(member.id); emails.add(member.email); bindings.add(member.database); bindings.add(member.bucket); databases.add(db); buckets.add(bucket);
    return { id: member.id, email: member.email, owner: false, db, bucket };
  });
  return [owner, ...spaces];
}

export function spaceForIdentity(spaces, identity) {
  return identity ? spaces.find(space => space.email === identity.email.toLowerCase()) ?? null : null;
}

export function ownerOnlyPath(path) {
  return /^\/space\/(photography|storage)(?:\/|$)/.test(path) ||
    /^\/api\/(photography|photo-storage|video-storage)(?:\/|$)/.test(path);
}

export function scopedEnvironment(base) {
  return new Proxy(base, { get(target, name) {
    const space = currentSpace();
    if (space && name === 'DB') return space.db;
    if (space && name === 'BUCKET') return space.bucket;
    // Friends keep originals in their own bucket; local archive settings and
    // secrets remain the site owner's responsibility.
    if (space && !space.owner && ['PHOTO_STORAGE_SECRET', 'VIDEO_STORAGE_SECRET'].includes(name)) return undefined;
    return Reflect.get(target, name);
  } });
}
