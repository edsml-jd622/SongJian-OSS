-- Independent mobile credentials; never website sessions or Apple Health tokens.
CREATE TABLE open_gym_mobile_pairs (id INTEGER PRIMARY KEY CHECK(id=1), code_hash TEXT NOT NULL, credential_version INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE open_gym_mobile_attempts (id INTEGER PRIMARY KEY CHECK(id=1), minute INTEGER NOT NULL, attempts INTEGER NOT NULL);
CREATE TABLE open_gym_mobile_devices (id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, credential_version INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL, revoked_at INTEGER, last_seen INTEGER, received_at INTEGER, shape TEXT);
-- A first mobile write retains the previous opaque profile for recovery.
CREATE TABLE open_gym_mobile_backups (device_id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY(device_id,part));
