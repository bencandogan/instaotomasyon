import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import { PlatformRepository } from '@/lib/store/repository';

export function getAccountDebugPort(accountId: string): number {
  if (accountId === 'acc-main') return 9222;
  let hash = 0;
  for (let i = 0; i < accountId.length; i++) {
    hash = (hash << 5) - hash + accountId.charCodeAt(i);
    hash |= 0;
  }
  return 9223 + (Math.abs(hash) % 70);
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const accountId = body.accountId || 'acc-main';
    const profileDir = `/var/insta_browser_profiles/${accountId}`;
    const debugPort = getAccountDebugPort(accountId);

    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }

    // Sunucu X11 ekranında (:10) izole Chrome penceresini ve debug portunu aç
    const cmd = `DISPLAY=:10 XAUTHORITY=/root/.Xauthority nohup /usr/bin/google-chrome --user-data-dir=${profileDir} --remote-debugging-port=${debugPort} --no-sandbox --disable-dev-shm-usage --window-size=1280,900 https://www.instagram.com/accounts/login/ > /dev/null 2>&1 &`;
    exec(cmd);

    const vncUrl = 'http://193.111.78.197:6080/vnc.html?autoconnect=true&resize=remote';

    await PlatformRepository.log(
      'INFO',
      'INSTAGRAM',
      'BROWSER_OPENED',
      `Hesap için sunucuda izole tarayıcı açıldı (${accountId}, port: ${debugPort})`,
      { accountId, debugPort, vncUrl }
    );

    return NextResponse.json({
      success: true,
      vncUrl,
      debugPort,
      accountId,
      message: 'Sunucu izole web tarayıcısı açıldı. Web ekranı yükleniyor...',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
