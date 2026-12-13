-- Additive only. Existing runs retain their original upload/resume behavior.
ALTER TABLE health_column_runs ADD COLUMN admission_manifest_sha TEXT
 CHECK (admission_manifest_sha IS NULL OR
 (length(admission_manifest_sha)=64 AND admission_manifest_sha NOT GLOB '*[^0-9a-f]*'));
