-- AUTH_DB only. A claimed slot is permanent, even if its account is disabled.
CREATE TABLE space_invitations (
 space_id TEXT PRIMARY KEY NOT NULL,
 id TEXT UNIQUE NOT NULL,
 email TEXT UNIQUE,
 code_hash TEXT UNIQUE NOT NULL,
 expires_at INTEGER NOT NULL,
 revoked_at INTEGER,
 claimed_at INTEGER,
 claim_nonce TEXT UNIQUE
);

