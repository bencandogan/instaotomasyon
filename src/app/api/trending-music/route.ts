import { NextRequest, NextResponse } from 'next/server';
import { TrendingMusicService } from '@/lib/services/trendingMusicService';

export const maxDuration = 300; // 5 dakikaya kadar indirme izin ver

export async function GET() {
  try {
    const manifest = TrendingMusicService.getManifest();
    const fallback = TrendingMusicService.getFallbackTrack();
    return NextResponse.json({
      success: true,
      manifest,
      fallback,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const force = Boolean(body.force);

    console.log(`[API_TRENDING_MUSIC] Trend müzik yenileme isteği alındı (force=${force})`);
    const result = await TrendingMusicService.refreshWeeklyTrending(force);

    return NextResponse.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
