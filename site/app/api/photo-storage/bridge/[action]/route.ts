import { env } from '@/lib/space-env';
import { handlePhotoBridge } from '@/lib/photo-storage';
export const dynamic = 'force-dynamic';
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) { return handlePhotoBridge(request, (await params).action, env.DB, env.BUCKET, env.PHOTO_STORAGE_SECRET); }
