import { env } from '@/lib/space-env';
import { contactService } from './task-notify-core.mjs';
export async function wakeService(channel:string){await contactService(env,channel);}
export async function serviceState(channel: string, legacyReady: boolean, legacyCapabilities: Record<string, unknown> = {}) {
  const live = await contactService(env, channel, 'probe');
  return live === null ? { online: legacyReady, ready: legacyReady, capabilities: legacyCapabilities } : { online: live.ok, ready: live.ready, capabilities: live.capabilities ?? {} };
}
