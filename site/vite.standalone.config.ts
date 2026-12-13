import vinext from 'vinext';
import { defineConfig } from 'vite';
import { prepareOcrAssets } from './scripts/prepare-ocr-assets.mjs';
import { prepareOpenGym } from './scripts/prepare-open-gym.mjs';

// Separate from Sites: no Sites mock sign-in or connector preview middleware.
export default defineConfig(async () => {
  process.env.CLOUDFLARE_CF_FETCH_ENABLED ??= 'false';
  process.env.WRANGLER_SEND_METRICS ??= 'false';
  process.env.WRANGLER_WRITE_LOGS ??= 'false';
  await prepareOcrAssets();
  await prepareOpenGym();
  const { cloudflare } = await import('@cloudflare/vite-plugin');
  return {
    plugins: [vinext(), cloudflare({
      configPath: './wrangler.jsonc',
      auxiliaryWorkers: [{ configPath: './wrangler.open-gym.jsonc' }],
      viteEnvironment: { name: 'rsc', childEnvironments: ['ssr'] },
      inspectorPort: false,
      persistState: { path: '.wrangler/state' },
    })],
  };
});
