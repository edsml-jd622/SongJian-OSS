# SongJian

Track meals, workouts, journals, spending and trips on a site you host. Invite family members to separate private spaces.

[Alpha release notes](docs/releases/v0.1.0-alpha.md) · [中文](README.md) · [Security](SECURITY.md)

[Interactive demo (download and open locally)](demo/public/index.html) · [Cloud deployment and recovery](docs/DEPLOY.en.md) · [Direct API and budgets (Chinese)](docs/API-COSTS.md)

![Desktop overview with the daily calendar and personal records in Chinese](docs/demo/overview1280.png)

| Log a meal | Track a workout | Invite family |
| --- | --- | --- |
| Scale a saved recipe by weight or mark an untracked day when portions are hard to estimate. | Record sets in openGym and sync workouts across browsers. | Share a food library while keeping personal records in separate spaces. |

[Mobile overview](docs/demo/overview390.png) · [Mobile meals](docs/demo/meal390.png) · [Desktop meals](docs/demo/meal1280.png)

[Offline preview (open after downloading)](docs/demo/index.html#en) · [Preview video](docs/demo/SongJian.webm)

[Operations](docs/OPERATIONS.md)

A self-hosted personal dashboard for meals, exercise, journals, expenses, subscriptions and travel. The web app runs on Cloudflare Workers. Each private space uses its own D1 database and R2 bucket. Authentication and the shared food catalog use separate databases. For AI features, choose direct API access with a spending budget or run the optional [subscription bridge](ai-bridge/) on an always-on computer. The app works without either.

## Try it locally

Use Node.js 24 and npm in a fresh checkout. Run these commands from the repository root.

```sh
node manage.mjs install
node manage.mjs demo
```

Open http://127.0.0.1:18787/login with the synthetic email and random password printed in the terminal. Keep the password private. After stopping the demo, run `node manage.mjs restart` from the repository root. The same password and port 18787 apply. The demo command only initializes a clean checkout. Use a separate checkout for deployment. The demo does not need a Cloudflare account or model key.

On Windows install Node.js 24 with npm, reopen PowerShell and check `node -v` and `npm.cmd -v` on PATH. Use npm.cmd if npm.ps1 is blocked. In site run `npm run build` and `npm run typecheck` to verify the build.

Only the owner is initialized. Two logins as that owner share data. A separate account needs its own D1 and R2 bindings in both Workers, an invitation and verified email. See [operations](docs/OPERATIONS.md).

Stop the local server before running `node manage.mjs backup ../snapshot-01` from the repository root. Choose a new external directory. Encrypt the snapshot including its sessions and keep site/.dev.vars, bindings and the matching source separately under encryption. In a clean copy of that version run `node manage.mjs install`, restore the settings and site/.dev.vars and ensure site/.wrangler/state is absent. Run `node manage.mjs restore ../snapshot-01` with the same trusted snapshot, then `node manage.mjs restart`. Sign in with the original account and verify records and attachments.

## License and exercise media

SongJian code is licensed under [GNU AGPL v3](LICENSE). Third-party materials retain their own terms. [Optional exercise media guide](docs/OPENGYM-MEDIA.md).

## Scope

This alpha includes the browser version of openGym. Native binaries, third-party character art, speech recognition models, hosted credentials and personal files are excluded. Some interface text is Chinese only. For registration, configure an Access email callback and pre-provision isolated space slots. Verify all external services before enabling them. See [third-party notices](THIRD_PARTY_NOTICES.md) and [license](LICENSE).

Includes 5,854 food items. Images are decoded on-device. Barcode lookups send the code to Open Food Facts. [Sources and licenses](site/public/food-sources.txt)

## My space and preference sync

Search settings in My space. Language, reduced motion, navigation and theme sync per account. The public package includes the classic theme. Voice services and push notifications require separate setup. Basic settings work without AI. Changes made while offline stay in browser storage until you reconnect, focus the page or the next foreground check runs. If two devices edit the same setting, choose the cloud or local value. Clearing browser storage discards unsent changes.

Before upgrading, back up your installation and apply the application database migrations through 0039 to every member database, using the instructions for your deployment. This migration does not apply to the authentication or shared food databases.

## openGym development tests

After installing both frontends, run these commands from the SongJian root. The first checks the SongJian adapter. For the full suite, install Git and tar, put sh on PATH, and replace the last argument with the path to a trusted [openGym repository](https://github.com/DuarteSantos8/openGym). Git Bash works on Windows.

```sh
node --test site/integrations/open-gym/adapter.test.mjs
node site/integrations/open-gym/test-upstream.mjs /path/to/openGym
```

The runner extracts the required native project files, server sources and fixtures from the [pinned commit](site/integrations/open-gym/upstream.json). It runs the vendored frontend tests in a temporary directory and cleans up afterwards. Upstream media and native apps stay outside the release. Running npm test without file arguments in the frontend directory alone lacks these fixtures. Use the [CI component test command](.github/workflows/ci.yml) for routine browser checks.
