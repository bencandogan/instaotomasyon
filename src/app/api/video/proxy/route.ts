import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  let urlParam = req.nextUrl.searchParams.get('url');
  if (!urlParam) {
    return new NextResponse('URL parametresi eksik', { status: 400 });
  }

  try {
    // 1. Pinterest HLS m3u8 linkini doğrudan yüksek kaliteli 720p MP4'e çevirmeyi dene
    if (urlParam.includes('/videos/iht/hls/') && urlParam.endsWith('.m3u8')) {
      const mp4Candidate = urlParam.replace('/videos/iht/hls/', '/videos/iht/expMp4/').replace('.m3u8', '_720w.mp4');
      try {
        const testRes = await fetch(mp4Candidate, { method: 'HEAD' });
        if (testRes.ok) {
          urlParam = mp4Candidate;
        }
      } catch {
        // Fallback: m3u8 olarak devam et
      }
    }

    const rangeHeader = req.headers.get('range');
    const isGoogleStorage = urlParam.includes('storage.googleapis.com') || urlParam.includes('firebasestorage.app');

    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    };
    if (!isGoogleStorage) {
      headers['Referer'] = 'https://www.pinterest.com/';
    }
    if (rangeHeader) {
      headers['Range'] = rangeHeader;
    }

    const res = await fetch(urlParam, { headers });
    if (!res.ok) {
      return new NextResponse(`Video alınamadı: ${res.statusText}`, { status: res.status });
    }

    // 2. Eğer m3u8 çalma listesi ise içindeki göreceli (relative) URL'leri proxy URL'ine dönüştür
    if (urlParam.includes('.m3u8')) {
      const text = await res.text();
      const baseUrl = urlParam.substring(0, urlParam.lastIndexOf('/') + 1);
      const lines = text.split('\n');
      const rewritten = lines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) {
          // #EXT-X-MEDIA URI="..." kontrolü
          return line.replace(/URI="([^"]+)"/, (_m, uri) => {
            const absolute = uri.startsWith('http') ? uri : baseUrl + uri;
            return `URI="/api/video/proxy?url=${encodeURIComponent(absolute)}"`;
          });
        }
        const absolute = trimmed.startsWith('http') ? trimmed : baseUrl + trimmed;
        return `/api/video/proxy?url=${encodeURIComponent(absolute)}`;
      }).join('\n');

      return new NextResponse(rewritten, {
        status: 200,
        headers: {
          'Content-Type': 'application/vnd.apple.mpegurl',
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Cache-Control': 'public, max-age=3600',
        },
      });
    }

    const contentType = res.headers.get('content-type') || 'video/mp4';
    const contentLength = res.headers.get('content-length');
    const contentRange = res.headers.get('content-range');

    const responseHeaders = new Headers();
    responseHeaders.set('Content-Type', contentType);
    responseHeaders.set('Access-Control-Allow-Origin', '*');
    responseHeaders.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    responseHeaders.set('Accept-Ranges', 'bytes');
    if (contentLength) responseHeaders.set('Content-Length', contentLength);
    if (contentRange) responseHeaders.set('Content-Range', contentRange);

    return new NextResponse(res.body, {
      status: res.status,
      headers: responseHeaders,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return new NextResponse(`Proxy hatası: ${msg}`, { status: 500 });
  }
}
