import { env } from '@/lib/space-env';
import { handleHealthColumns } from '@/lib/health-columns';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, context: { params: Promise<{ action: string }> }) {
 return handleHealthColumns(request, env.DB, env.BUCKET, (await context.params).action);
}
