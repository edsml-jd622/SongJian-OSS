import { env } from '@/lib/space-env';
import { handleHealthNativeSync } from '@/lib/health-native';
export const dynamic = 'force-dynamic';
export async function POST(request: Request) { return handleHealthNativeSync(request, env.DB); }
