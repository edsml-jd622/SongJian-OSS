import { createSiteClient, runBridge } from './bridge.mjs';
import { readBridgeSite, readConfig } from './config.mjs';
import { createInference, InferenceError } from './providers.mjs';

async function main() {
  const [command, ...rest] = process.argv.slice(2);
  if (rest.length || ![undefined, '--once', '--check-config', '--probe', '--help'].includes(command)) {
    throw Error('Use --help to see available options');
  }
  if (command === '--help') {
    console.log('node src/main.mjs [--check-config | --probe | --once]');
    return;
  }
  const config = readConfig();
  const report = code => console.error(`[songjian-ai] ${code}`);
  if (command === '--probe') {
    const infer = createInference({ ...config, fallback: null });
    await infer({ question: '请仅回复 OK。这是一条合成测试消息。', evidence: {} });
    console.log(`Synthetic inference passed using ${config.primary.kind}.`);
    return;
  }
  const site = readBridgeSite();
  if (command === '--check-config') {
    console.log(`Configuration valid. Primary: ${config.primary.kind}. Fallback: ${config.fallback?.kind ?? 'disabled'}.`);
    return;
  }
  const controller = new AbortController();
  process.once('SIGINT', () => controller.abort());
  process.once('SIGTERM', () => controller.abort());
  const infer = createInference(config, { onFallback: () => report('subscription_quota_using_configured_api') });
  console.log(`SongJian assistant bridge running with ${config.primary.kind}.`);
  await runBridge({ ...config, cloud: createSiteClient(site), infer, once: command === '--once', signal: controller.signal, report });
}

main().catch(error => {
  console.error(error instanceof InferenceError ? error.code : error.message);
  process.exitCode = 1;
});
