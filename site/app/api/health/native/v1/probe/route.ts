import { nativeProbeManifest } from '@/lib/health-native-probe';
export const dynamic = 'force-dynamic';
export async function GET() { return nativeProbeManifest(); }
