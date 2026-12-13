import { handleHealthProbe } from '@/lib/health-probe';
export const dynamic = 'force-dynamic';
type Context = { params: Promise<{ scenario: string }> };
export async function POST(request: Request, { params }: Context) {
 return handleHealthProbe(request, (await params).scenario);
}
export async function GET(request: Request, { params }: Context) {
 return handleHealthProbe(request, (await params).scenario);
}
