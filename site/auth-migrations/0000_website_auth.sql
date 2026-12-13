-- Dedicated AUTH_DB only. Never apply to an owner's or friend's personal DB.
CREATE TABLE auth_accounts (
 space_id TEXT PRIMARY KEY NOT NULL,
 email TEXT NOT NULL UNIQUE,
 email_verified_at INTEGER NOT NULL,
 password_hash TEXT,
 credential_version INTEGER NOT NULL DEFAULT 0,
 created_at INTEGER NOT NULL
);
CREATE TABLE auth_sessions (
 token_hash TEXT PRIMARY KEY NOT NULL,
 space_id TEXT NOT NULL,
 credential_version INTEGER NOT NULL,
 method TEXT NOT NULL CHECK(method IN ('email','password')),
 created_at INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX auth_sessions_space ON auth_sessions(space_id,created_at);
CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
CREATE TABLE auth_flows (
 token_hash TEXT PRIMARY KEY NOT NULL,
 intent TEXT NOT NULL CHECK(intent IN ('login','password')),
 return_path TEXT NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE TABLE auth_grants (
 token_hash TEXT PRIMARY KEY NOT NULL,
 session_hash TEXT NOT NULL,
 space_id TEXT NOT NULL,
 credential_version INTEGER NOT NULL,
 expires_at INTEGER NOT NULL,
 consumed_at INTEGER
);
CREATE INDEX auth_grants_expiry ON auth_grants(expires_at);
CREATE TABLE auth_limits (
 id TEXT PRIMARY KEY NOT NULL,
 bucket INTEGER NOT NULL,
 count INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
