import { env as bindings } from 'cloudflare:workers';
import { scopedEnvironment } from './space-context.mjs';

// Both Drizzle and raw D1/R2 consumers must use the SAME request-scoped bindings.
export const env: Cloudflare.Env = scopedEnvironment(bindings);
