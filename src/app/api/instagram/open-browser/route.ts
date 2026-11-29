import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import { PlatformRepository } from '@/lib/store/repository';

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const accountId = body.accountId || 'acc-main';
    const profileDir = `/var/www/instaotomasyon/browser_profiles/${accountId}`;

    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }

    // Sunucu X11 ekranında (:10) izole Chrome penceresini aç
    const cmd = `DISPLAY=:10 XAUTHORITY=/root/.Xauthority nohup /usr/bin/google-chrome --user-data-dir=${profileDir} --no-sandbox --disable-dev-shm-usage --window-size=1280,900 https://www.instagram.com/accounts/login/ > /dev/null 2>&1 &`;
    exec(cmd);

    const vncUrl = 'http://193.111.78.197:6080/vnc.html?autoconnect=true&resize=remote';

    await PlatformRepository.log(
      'INFO',
      'INSTAGRAM',
      'BROWSER_OPENED',
      `Hesap için sunucuda izole tarayıcı açıldı (${accountId})`,
      { accountId, vncUrl }
    );

    return NextResponse.json({
      success: true,
      vncUrl,
      message: 'Sunucu izole web tarayıcısı açıldı. Web ekranı yükleniyor...',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
