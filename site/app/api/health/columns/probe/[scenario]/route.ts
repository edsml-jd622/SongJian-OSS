import { handleColumnProbe } from '@/lib/health-columns-probe';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: {params:Promise<{scenario:string}>}) { return handleColumnProbe(request,(await context.params).scenario); }
