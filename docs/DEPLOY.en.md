# Deploy and recover SongJian

[中文](DEPLOY.md) · [Local installation](../README.en.md)

Start with synthetic records on a separate Cloudflare account. The trial verified recovery using separate deployment scripts. A separate two-bucket test verified direct rclone backup, restore and download checks on R2. The full custom-domain sequence below still needs a cloud trial.

## Prepare an instance

Use Node.js 24, npm, tar, an unused hostname on a Cloudflare zone, R2 and a token scoped to the target account and zone for D1, R2, Workers and custom domains. Use a verified release ZIP containing one top-level SongJian/ directory. The installer executes code from the archive. Keep secrets and local state outside the archive.

From the extracted root, supply CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, SONGJIAN_DOMAIN (lowercase hostname), SONGJIAN_OWNER_EMAIL, SONGJIAN_BOOTSTRAP_PASSWORD (random, at least 15 characters) and SONGJIAN_SOURCE_ARCHIVE (absolute path to the ZIP) through a private environment. SONGJIAN_SLOTS defaults to zero. Email registration requires spare slots and a separately configured Access policy and callback. Set ACCESS_TEAM_DOMAIN and ACCESS_AUD for that integration. AI and voice services are optional.

    node cloud.mjs plan

This prints counts only. Check quotas and billing before proceeding. Allow two Workers, three D1 databases and one R2 bucket plus one database and bucket per invitation slot. Recovery requires another set of resources.

    node cloud.mjs init --remote

Keep .local/cloud.json and its matching ZIP private. If interrupted, check the resources already created and retry from the same directory. Clear the bootstrap password from the environment after success. Never run two operations on one instance concurrently.

## Capacity and upgrades

Set SONGJIAN_MAX_SLOTS and SONGJIAN_SPARE (default 1) before scheduling node cloud.mjs scale --remote from the same directory. Claimed slots are retained. The code limit of 62 slots does not guarantee account capacity.

Configure an [rclone remote](https://developers.cloudflare.com/r2/examples/rclone/) for the target R2 account. For object-only credentials, set `no_check_bucket = true` and ensure the token covers the destination bucket as well. Set SONGJIAN_RCLONE to its name without a colon. Choose a new protected path outside the repository for SONGJIAN_SNAPSHOT before each operation. Stop writes and background jobs yourself, then set SONGJIAN_WRITES_PAUSED=1. The script only checks the flag.

Run one command at a time. For an upgrade point SONGJIAN_SOURCE_ARCHIVE to the new release. For rollback first verify schema compatibility and set SONGJIAN_SCHEMA_COMPATIBLE=1.

    node cloud.mjs backup --remote
    node cloud.mjs upgrade --remote
    node cloud.mjs rollback --remote

Store each snapshot encrypted. It contains D1 exports, checked objects, release code and checksums. Save secrets and tunnel settings separately. Upgrade and rollback create backups. Rollback changes code only. If an operation fails, keep writes paused and check both Workers and migrations. Verify login, isolation and files before resuming jobs and clearing the pause flag.

## Restore to a new hostname

In a fresh directory use the original owner email, target account credentials and rclone configuration. Point SONGJIAN_SNAPSHOT to a trusted existing snapshot. Set both SONGJIAN_DOMAIN and SONGJIAN_RECOVERY_DOMAIN to the new, unused hostname.

    node cloud.mjs restore --remote

Restore creates new resources and clears existing website sessions. Reapply secrets and access rules. Check records, attachments, login and account isolation before directing traffic to the new instance.
