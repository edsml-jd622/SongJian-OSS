ALTER TABLE open_gym_mobile_devices ADD COLUMN label TEXT;
-- Upgrade only unexpired, non-revoked devices. Credential version is still checked on every request.
UPDATE open_gym_mobile_devices SET expires_at=9007199254740991
WHERE revoked_at IS NULL AND expires_at>CAST((julianday('now')-2440587.5)*86400000 AS INTEGER);
