import { env } from '@/lib/space-env';
import { handleHealthSync } from '@/lib/health-server';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) { return handleHealthSync(request, env.DB); }
