// Intentionally empty by default.
// Add Drizzle tables here when the site actually needs a database.
// See examples/d1/db/schema.ts for an opt-in example.
import { sqliteTable, text, integer, real, index, primaryKey, uniqueIndex } from 'drizzle-orm/sqlite-core';
export const dailyShares=sqliteTable('daily_shares',{id:text('id').primaryKey(),requestId:text('request_id').notNull().unique(),requestHash:text('request_hash').notNull(),snapshot:text('snapshot').notNull(),createdAt:text('created_at').notNull(),expiresAt:text('expires_at'),revokedAt:text('revoked_at')},table=>[index('daily_shares_created').on(table.createdAt)]);
export const trainingDocuments=sqliteTable('training_documents',{id:text('id').primaryKey(),kind:text('kind').notNull(),value:text('value').notNull(),revision:integer('revision').notNull().default(1),mutation:text('mutation').notNull(),updatedAt:text('updated_at').notNull()});
export const exerciseJobs=sqliteTable('exercise_jobs',{id:text('id').primaryKey(),imageId:text('image_id'),notes:text('notes').notNull(),state:text('state').notNull().default('queued'),result:text('result'),error:text('error'),lease:text('lease'),leaseUntil:integer('lease_until'),attempts:integer('attempts').notNull().default(0),createdAt:integer('created_at').notNull()});
export const favoriteFoods = sqliteTable('favorite_foods', { id: text('id').primaryKey(), food: text('food').notNull(), createdAt: text('created_at').notNull() });
export const mealGoals = sqliteTable('meal_goals', { id: text('id').primaryKey(), value: text('value').notNull() });
export const photographySettings = sqliteTable('photography_settings', { id: text('id').primaryKey(), value: text('value').notNull() });
export const photographyVideos = sqliteTable('photography_videos', { id: text('id').primaryKey(), key: text('key').notNull(), mime: text('mime').notNull(), bytes: integer('bytes').notNull() });
export const photographyVideoUploads=sqliteTable('photography_video_uploads',{id:text('id').primaryKey(),uploadId:text('upload_id').notNull(),key:text('key').notNull(),mime:text('mime').notNull(),bytes:integer('bytes').notNull(),state:text('state').notNull(),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull()});
export const photographyVideoParts=sqliteTable('photography_video_parts',{id:text('id').notNull(),part:integer('part').notNull(),bytes:integer('bytes').notNull(),sha:text('sha').notNull(),etag:text('etag').notNull()},t=>[primaryKey({columns:[t.id,t.part]})]);
export const photographyVideoJobs=sqliteTable('photography_video_jobs',{id:text('id').primaryKey(),state:text('state').notNull().default('queued'),legacy:integer('legacy').notNull().default(0),attempts:integer('attempts').notNull().default(0),lease:text('lease'),leaseUntil:integer('lease_until'),originalSha:text('original_sha'),archivedAt:text('archived_at'),originalBytes:integer('original_bytes'),error:text('error'),createdAt:integer('created_at').notNull(),updatedAt:integer('updated_at').notNull()});
export const photographyVideoArtifacts=sqliteTable('photography_video_artifacts',{id:text('id').notNull(),lease:text('lease').notNull(),kind:text('kind').notNull(),key:text('key').notNull(),sha:text('sha').notNull(),bytes:integer('bytes').notNull()},t=>[primaryKey({columns:[t.id,t.lease,t.kind]})]);
export const videoStorageStatus=sqliteTable('video_storage_status',{id:text('id').primaryKey(),lastSeen:integer('last_seen').notNull(),ready:integer('ready').notNull(),freeBytes:integer('free_bytes').notNull(),version:integer('version').notNull()});
export const mealPresets = sqliteTable('meal_presets', { id: text('id').primaryKey(), value: text('value').notNull(), createdAt: text('created_at').notNull() });
export const foodPortions = sqliteTable('food_portions', { foodId: text('food_id').primaryKey(), value: text('value').notNull() });
export const records = sqliteTable('records', {
 id: text('id').primaryKey(), kind: text('kind').notNull(), title: text('title').notNull(), date: text('date').notNull(), status: text('status').notNull().default('计划中'), detail: text('detail').notNull().default('{}'), imageId: text('image_id'), published: integer('published').notNull().default(0), createdAt: text('created_at').notNull(),
});
export const files = sqliteTable('files', {
 id: text('id').primaryKey(), key: text('key').notNull(), mime: text('mime').notNull(),
 originalSha: text('original_sha'), originalBytes: integer('original_bytes'),
 displayKey: text('display_key'), displaySha: text('display_sha'), displayBytes: integer('display_bytes'),
 archivedSha: text('archived_sha'), archivedAt: text('archived_at'), cloudOriginal: integer('cloud_original').notNull().default(1),
});
export const analysisJobs = sqliteTable('analysis_jobs', {
 id: text('id').primaryKey(), imageId: text('image_id').notNull(), state: text('state').notNull().default('queued'), attempts: integer('attempts').notNull().default(0), leaseToken: text('lease_token'), leaseUntil: integer('lease_until'), error: text('error'), createdAt: text('created_at').notNull(), updatedAt: text('updated_at').notNull(),
});
export const bridgeStatus = sqliteTable('bridge_status', { id: text('id').primaryKey(), lastSeen: integer('last_seen').notNull(), ready: integer('ready').notNull().default(0), capabilities: text('capabilities').notNull().default('{}') });
export const foodLabelJobs = sqliteTable('food_label_jobs', {
 id:text('id').primaryKey(),objectKey:text('object_key'),state:text('state').notNull().default('uploading'),attempts:integer('attempts').notNull().default(0),
 leaseToken:text('lease_token'),leaseUntil:integer('lease_until'),result:text('result'),error:text('error'),createdAt:integer('created_at').notNull(),expiresAt:integer('expires_at').notNull(),
}, table=>[index('food_label_expiry_idx').on(table.expiresAt),index('food_label_queue_idx').on(table.state,table.createdAt)]);
export const foodLabelStatus = sqliteTable('food_label_status', {id:text('id').primaryKey(),lastSeen:integer('last_seen').notNull(),ready:integer('ready').notNull().default(0),version:integer('version').notNull().default(1)});
export const photoStorage = sqliteTable('photo_storage', {
 id: text('id').primaryKey(), origin: text('origin'), enabled: integer('enabled').notNull().default(0),
 archiveEnabled: integer('archive_enabled').notNull().default(0), lastSeen: integer('last_seen'),
 ready: integer('ready').notNull().default(0), freeBytes: integer('free_bytes'),
 autoReleaseEnabled:integer('auto_release_enabled').notNull().default(0),autoReleaseBackupConfirmedAt:text('auto_release_backup_confirmed_at'),autoReleaseCursor:text('auto_release_cursor'),autoReleaseLeaseToken:text('auto_release_lease_token'),autoReleaseLeaseUntil:integer('auto_release_lease_until'),autoReleaseLastRun:text('auto_release_last_run'),autoReleaseLastReleased:integer('auto_release_last_released').notNull().default(0),autoReleaseLastError:text('auto_release_last_error'),
});

export const photoReleaseJobs = sqliteTable('photo_release_jobs', {
 fileId:text('file_id').primaryKey(),originalKey:text('original_key').notNull(),originalSha:text('original_sha').notNull(),displayKey:text('display_key').notNull(),displaySha:text('display_sha').notNull(),claimToken:text('claim_token').notNull(),state:text('state').notNull().default('prepared'),preparedAt:text('prepared_at').notNull(),lastAttemptAt:integer('last_attempt_at'),deletedAt:text('deleted_at'),
},table=>[index('photo_release_pending_idx').on(table.state,table.preparedAt)]);

export const healthDevices = sqliteTable('health_devices', {
 id: text('id').primaryKey(), label: text('label').notNull(), tokenHash: text('token_hash').notNull().unique(),
 revoked: integer('revoked').notNull().default(0), createdAt: text('created_at').notNull(),
 lastSeen: text('last_seen'), rateWindow: integer('rate_window').notNull().default(0), rateCount: integer('rate_count').notNull().default(0),
});
export const healthBatches = sqliteTable('health_batches', {
 id: text('id').primaryKey(), deviceId: text('device_id').notNull(), payloadHash: text('payload_hash').notNull(),
 rawPayload: text('raw_payload').notNull(), kind: text('kind').notNull(), schemaVersion: text('schema_version').notNull(),
 queryStart: text('query_start').notNull(), queryEnd: text('query_end').notNull(), receivedAt: text('received_at').notNull(),
 exportedAt: text('exported_at').notNull(), state: text('state').notNull(), writeNonce: text('write_nonce').notNull(),
 sampleCount: integer('sample_count').notNull(), acceptedCount: integer('accepted_count').notNull().default(0), duplicateCount: integer('duplicate_count').notNull().default(0),
}, table => [index('health_batches_received_idx').on(table.receivedAt)]);
export const healthSamples = sqliteTable('health_samples', {
 id: text('id').primaryKey(), firstBatchId: text('first_batch_id').notNull(), metric: text('metric').notNull(),
 rawSample: text('raw_sample').notNull(), startUtc: text('start_utc'), endUtc: text('end_utc'),
 unit: text('unit'), source: text('source'), identityQuality: text('identity_quality').notNull(),
 qualityFlags: text('quality_flags').notNull(), receivedAt: text('received_at').notNull(),
}, table => [index('health_samples_metric_idx').on(table.metric), index('health_samples_batch_idx').on(table.firstBatchId)]);

export const healthColumnRuns = sqliteTable('health_column_runs', {
 id: text('id').primaryKey(), deviceId: text('device_id').notNull(), createdAt: text('created_at').notNull(),
 manifestSha: text('manifest_sha'), manifestKey: text('manifest_key'), state: text('state').notNull().default('receiving'),
 admissionManifestSha: text('admission_manifest_sha'),
}, table => [index('health_column_runs_device_idx').on(table.deviceId, table.state)]);
export const healthColumnFiles = sqliteTable('health_column_files', {
 deviceId: text('device_id').notNull(), snapshotId: text('snapshot_id').notNull(), runId: text('run_id').notNull(),
 kind: text('kind').notNull(), sha: text('sha').notNull(), objectKey: text('object_key').notNull(), bytes: integer('bytes').notNull(), metadata: text('metadata').notNull(), metric: text('metric').notNull(),
}, table => [primaryKey({ columns: [table.deviceId, table.snapshotId, table.kind] }), uniqueIndex('health_column_files_metric_unique').on(table.deviceId, table.runId, table.metric, table.kind)]);
export const healthColumnParts = sqliteTable('health_column_parts', {
 deviceId: text('device_id').notNull(), snapshotId: text('snapshot_id').notNull(), runId: text('run_id').notNull(),
 mappingKey: text('mapping_key').notNull(), mappingSha: text('mapping_sha').notNull(), batchIndex: text('batch_index').notNull(),
 batchCount: integer('batch_count').notNull(), sampleCount: integer('sample_count').notNull(), skippedCount: integer('skipped_count').notNull(),
 nextBatch: integer('next_batch').notNull().default(0), acceptedCount: integer('accepted_count').notNull().default(0), duplicateCount: integer('duplicate_count').notNull().default(0),
}, table => [primaryKey({ columns: [table.deviceId, table.snapshotId] })]);

export const openGymState=sqliteTable('open_gym_state',{id:text('id').primaryKey(),state:text('state').notNull(),revision:integer('revision').notNull().default(0),writeId:text('write_id').notNull(),updatedAt:text('updated_at').notNull()});
export const openGymStateChunks=sqliteTable('open_gym_state_chunks',{writeId:text('write_id').notNull(),part:integer('part').notNull(),data:text('data').notNull()},t=>[primaryKey({columns:[t.writeId,t.part]})]);
export const openGymLinks=sqliteTable('open_gym_links',{workoutId:text('workout_id').primaryKey(),recordId:text('record_id').notNull().unique(),legacy:integer('legacy').notNull().default(0)});
export const openGymMedia=sqliteTable('open_gym_media',{hash:text('hash').primaryKey(),mime:text('mime').notNull(),bytes:integer('bytes').notNull(),objectKey:text('object_key').notNull(),createdAt:text('created_at').notNull()});
export const openGymLegacyImport=sqliteTable('open_gym_legacy_import',{id:integer('id').primaryKey(),importedAt:text('imported_at').notNull()});
