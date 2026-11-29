import { NextRequest, NextResponse } from 'next/server';
import { PlatformRepository } from '@/lib/store/repository';
import { FFmpegMontageService } from '@/lib/services/ffmpegMontageService';
import fs from 'fs';
import path from 'path';

export const dynamic = 'force-dynamic';
export const maxDuration = 120; // 2 dakikaya kadar montaj süresi ver

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const videoId = searchParams.get('id');

    if (!videoId) {
      return NextResponse.json({ error: 'Video ID gereklidir.' }, { status: 400 });
    }

    const video = await PlatformRepository.getVideoById(videoId);
    if (!video) {
      return NextResponse.json({ error: 'Video bulunamadı.' }, { status: 404 });
    }

    if (!video.videoUrl) {
      return NextResponse.json({ error: 'Bu videonun kaynak video URL adresi bulunamadı.' }, { status: 400 });
    }

    console.log(`[VIDEO_DOWNLOAD] Editlenmiş video indirme talebi alındı: "${video.title}" (${video.id})`);

    // 1. Videoyu indir ve montajla (9:16 Dikey, Üst Rozet, Orta Reklam Çıkartması, Outro Kartı, Türkçe Altyazı ve Telifsiz Fon Müziği)
    const montagedPath = await FFmpegMontageService.renderEditedReel({
      inputPath: video.videoUrl,
      subtitles: video.turkishSubtitles || [],
      durationSeconds: video.durationSeconds || 14,
      brandName: 'Evlilik İlanları',
    });

    if (!fs.existsSync(montagedPath)) {
      throw new Error('Montajlanmış video dosyası oluşturulamadı.');
    }

    const stat = fs.statSync(montagedPath);
    const fileStream = fs.createReadStream(montagedPath);

    // Temiz dosya ismi oluştur (Türkçe karakterleri güvenli ascii'ye dönüştür)
    const safeTitle = (video.title || 'Evlilik_Ilanlari_Reels')
      .replace(/[^a-zA-Z0-9_\-]/g, '_')
      .substring(0, 50);
    const filename = `${safeTitle}_montajli.mp4`;

    const headers = new Headers();
    headers.set('Content-Type', 'video/mp4');
    headers.set('Content-Length', stat.size.toString());
    headers.set('Content-Disposition', `attachment; filename="${filename}"`);

    // Node.js stream'ini Web ReadableStream'e dönüştür
    const webStream = new ReadableStream({
      start(controller) {
        fileStream.on('data', (chunk) => controller.enqueue(chunk));
        fileStream.on('end', () => {
          controller.close();
          // Geçici montaj dosyasını arka planda temizle
          setTimeout(() => {
            try {
              if (fs.existsSync(montagedPath)) fs.unlinkSync(montagedPath);
            } catch {}
          }, 10000);
        });
        fileStream.on('error', (err) => controller.error(err));
      },
      cancel() {
        fileStream.destroy();
      },
    });

    return new Response(webStream, { headers });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[VIDEO_DOWNLOAD_ERROR]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
