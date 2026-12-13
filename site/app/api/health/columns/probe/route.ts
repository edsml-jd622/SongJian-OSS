import { columnProbeManifest } from '@/lib/health-columns-probe';
export const dynamic = 'force-dynamic';
export async function GET() { return columnProbeManifest(); }
