import { handleHealthNativeProbe } from '@/lib/health-native-probe';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ scenario: string }> }) {
 return handleHealthNativeProbe(request, (await context.params).scenario);
}
