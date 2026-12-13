import { probeManifest } from '@/lib/health-probe';
export const dynamic = 'force-dynamic';
export async function GET() { return probeManifest(); }
