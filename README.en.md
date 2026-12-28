![SongJian · 松间](docs/demo/songjian.svg)

# SongJian · A self-hosted life journal

Look back at meals, workouts and journal entries on one calendar. Use it on your own or invite family members into separate private spaces.

[中文](README.md) · [Local setup](#try-it-locally) · [Cloud deployment](docs/DEPLOY.en.md) · [Privacy](docs/PRIVACY.md#english) · [Credits](#open-source-credits) · [v0.1.0-alpha](docs/releases/v0.1.0-alpha.md)

<p align="center">
  <img src="docs/demo/overview1280.png" width="74%" alt="Desktop overview with a calendar and a sample breakfast">
  <img src="docs/demo/meal390.png" width="22%" alt="Mobile meal log showing nutrition targets">
</p>

[Desktop overview](docs/demo/overview1280.png) · [Mobile overview](docs/demo/overview390.png) · [Desktop meals](docs/demo/meal1280.png) · [Mobile meals](docs/demo/meal390.png) · [Video](docs/demo/SongJian.webm)

## Try a sample breakfast

Download and extract the source archive, then open [demo/public/index.html](demo/public/index.html) and select English. Add oats to the meal log, change the portion, then switch to workouts or the journal. Refresh to reset the sample data. This small offline demo needs no installation, account or AI key.

For a tour of the full app, open the [offline gallery](docs/demo/index.html#en) after extraction. Switch between desktop and mobile views. Screenshots use fictional records and Chinese labels.

## Everyday use

- **Meal prep** · Save a marinade, enter a new batch weight and check off ingredients as you add them. Mark a day as untracked when portions are hard to estimate.
- **Training** · Log exercises, weights and sets with openGym in your browser. Check the synced session on a second device.
- **Review** · Find a journal entry or workout by date. Past days keep the nutrition targets that applied at the time.
- **Family spaces** · Share foods while keeping individual records in separate databases and buckets. Registration needs a spare slot, an invitation and email verification.

Other modules cover expenses, subscriptions, travel, media, belongings, pets and events. Try this alpha with synthetic records and test recovery before importing personal data.

## Where records live

The local demo stores records on your computer. For a longer-term installation, use your own [Cloudflare Workers, D1 and R2](docs/DEPLOY.en.md). The operator manages access and backups. Core logging works without AI. Barcode lookup, maps and optional AI can send data to external services. Read the [privacy guide](docs/PRIVACY.md#english) before inviting others.

[Operations](docs/OPERATIONS.md) · [Optional AI bridge](ai-bridge/) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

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

Search settings in My space. Language, reduced motion, navigation and theme sync per account. Choose Songjian Classic (default), Animal Island, Hyrule, Shinobi Scroll or Grand Line under Appearance. Animal Island uses Lucide icons for its animals and navigation. Voice services and push notifications require separate setup. Basic settings work without AI. Changes made while offline stay in browser storage until you reconnect, focus the page or the next foreground check runs. If two devices edit the same setting, choose the cloud or local value. Clearing browser storage discards unsent changes.

Before upgrading, back up your installation and apply the application database migrations through 0039 to every member database, using the instructions for your deployment. This migration does not apply to the authentication or shared food databases.

## Open-source credits

Special thanks to Duarte Santos and the contributors to [**openGym**](https://github.com/DuarteSantos8/openGym). SongJian integrates the web client from [openGym 1.4.4](https://github.com/DuarteSantos8/openGym/tree/4171d3cefa946cfa032b0b28f74cea85a2e28a7b) and adapts sign-in and workout sync to private spaces. See the [integration notes](site/integrations/open-gym/upstream.json) and [upstream credits](site/integrations/open-gym/upstream/NOTICE.md).

The navigation dock, mobile create menu, save bar and image transitions adapt examples from [Lucian UX/UI Prompt](https://github.com/Seokwoooo/lucian-uxui-prompt) by Seokwoooo.

| Used for | Projects |
| --- | --- |
| User interface | [React](https://github.com/react/react) · [TypeScript](https://github.com/microsoft/TypeScript) · [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) |
| Build and deployment | [Vinext](https://github.com/cloudflare/vinext) · [Vite](https://github.com/vitejs/vite) · [Wrangler](https://github.com/cloudflare/workers-sdk) |
| Database and validation | [Drizzle ORM](https://github.com/drizzle-team/drizzle-orm) · [Zod](https://github.com/colinhacks/zod) |
| Controls and icons | [Base UI](https://github.com/mui/base-ui) · [Radix Primitives](https://github.com/radix-ui/primitives) · [Lucide](https://github.com/lucide-icons/lucide) |
| Forms and notifications | [React Hook Form](https://github.com/react-hook-form/react-hook-form) · [Sonner](https://github.com/emilkowalski/sonner) |
| Journal editor and charts | [Tiptap](https://github.com/ueberdosis/tiptap) · [Recharts](https://github.com/recharts/recharts) |
| Travel maps | [MapLibre GL JS](https://github.com/maplibre/maplibre-gl-js) |
| Barcode scanning and OCR | [ZXing for JS](https://github.com/zxing-js/library) · [Tesseract.js](https://github.com/naptha/tesseract.js) · [Tesseract.js language data](https://github.com/naptha/tessdata) |
| Images, PDFs and archives | [Photon (cf-wasm)](https://github.com/cf-wasm/cf-wasm) · [PDF.js](https://github.com/mozilla/pdf.js) · [zip.js](https://github.com/gildas-lormeau/zip.js) |
| Exercise illustrations | [Workout Guide](https://github.com/bryllim/workout-guide) · [Everkinetic](https://github.com/everkinetic/data) |
| Muscle outlines and exercise text via openGym | [MuscleMap](https://github.com/melihcolpan/MuscleMap) · [ExerciseDB v1](https://exercisedb.dev/) · [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) |
| Workout UI tests | [Vitest](https://github.com/vitest-dev/vitest) · [Happy DOM](https://github.com/capricorn86/happy-dom) |
| Cloud file backup and recovery | [rclone](https://github.com/rclone/rclone) |

### Open data and online services

The food library uses [Taiwan FDA nutrition data](https://data.gov.tw/dataset/8543) and [USDA FoodData Central](https://fdc.nal.usda.gov/download-datasets/). Barcode searches query [Open Food Facts](https://github.com/openfoodfacts/openfoodfacts-server) online. Travel features use [Natural Earth](https://www.naturalearthdata.com/) boundaries, [GeoNames](https://www.geonames.org/export/) cities and [OpenFreeMap](https://github.com/hyperknot/openfreemap) map resources.

See [third-party notices](THIRD_PARTY_NOTICES.md), [exercise artwork credits](site/public/training/workout-guide/ATTRIBUTION.md) and [food data licenses](site/public/food-sources.txt). Exact npm versions are in the [site](site/package-lock.json) and [openGym](site/integrations/open-gym/upstream/frontend/package-lock.json) lockfiles.

## openGym development tests

After installing both frontends, run these commands from the SongJian root. The first checks the SongJian adapter. For the full suite, install Git and tar, put sh on PATH, and replace the last argument with the path to a trusted [openGym repository](https://github.com/DuarteSantos8/openGym). Git Bash works on Windows.

```sh
node --test site/integrations/open-gym/adapter.test.mjs
node site/integrations/open-gym/test-upstream.mjs /path/to/openGym
```

The runner extracts the required native project files, server sources and fixtures from the [pinned commit](site/integrations/open-gym/upstream.json). It runs the vendored frontend tests in a temporary directory and cleans up afterwards. Upstream media and native apps stay outside the release. Running npm test without file arguments in the frontend directory alone lacks these fixtures. Use the [CI component test command](.github/workflows/ci.yml) for routine browser checks.
