import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import fs from 'fs';
import { PlatformRepository } from '@/lib/store/repository';
import { InstagramAccount } from '@/types';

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
    const accountId = body.accountId || `acc-${Date.now()}`;
    const profileDir = `/var/insta_browser_profiles/${accountId}`;
    const debugPort = getAccountDebugPort(accountId);

    if (!fs.existsSync(profileDir)) {
      fs.mkdirSync(profileDir, { recursive: true });
    }

    // Eğer veritabanında bu hesap henüz yoksa taslak olarak kaydet
    let existing = await PlatformRepository.getInstagramAccountById(accountId);
    if (!existing) {
      const now = new Date().toISOString();
      const draftName = body.name && body.name.trim() ? body.name.trim() : 'Yeni Instagram Hesabı';
      const draftAccount: InstagramAccount = {
        id: accountId,
        name: draftName,
        instagramUsername: 'Giriş bekleniyor...',
        instagramAccountId: '',
        facebookPageId: '',
        facebookPageName: draftName,
        accountType: 'BUSINESS',
        isConnected: false,
        isTestMode: false,
        tokenExpiresAt: new Date(Date.now() + 60 * 24 * 3600 * 1000).toISOString(),
        tokenDaysRemaining: 60,
        lastTokenRefresh: now,
        hasReelsPermission: true,
        hasInsightsPermission: true,
        appIdMasked: '••••••••••••••••',
        appSecretMasked: '••••••••••••••••',
        userAccessTokenMasked: '••••••••••••••••',
        isDefault: false,
        dailyTargetReels: Number(body.dailyTarget) || 5,
        categoryFocus: body.categoryFocus || 'Genel',
        notes: 'Sunucuda canlı izole tarayıcı açılarak bağlandı.',
        createdAt: now,
        updatedAt: now,
      };
      await PlatformRepository.saveInstagramAccount(draftAccount);
    }

    // Sunucu X11 ekranında (:10) izole Chrome penceresini ve debug portunu aç
    // Sıfır tarayıcı gibi Instagram ana sayfasına (Giriş Yap / Kayıt Ol) gider
    const cmd = `DISPLAY=:10 XAUTHORITY=/root/.Xauthority nohup /usr/bin/google-chrome --user-data-dir=${profileDir} --remote-debugging-port=${debugPort} --no-sandbox --disable-dev-shm-usage --window-size=1280,900 https://www.instagram.com/ > /dev/null 2>&1 &`;
    exec(cmd);

    const vncUrl = 'http://193.111.78.197:6080/vnc.html?autoconnect=true&resize=remote';

    await PlatformRepository.log(
      'INFO',
      'INSTAGRAM',
      'BROWSER_OPENED',
      `Hesap için sunucuda sıfır izole tarayıcı açıldı (${accountId}, port: ${debugPort})`,
      { accountId, debugPort, vncUrl }
    );

    return NextResponse.json({
      success: true,
      vncUrl,
      debugPort,
      accountId,
      accountName: existing?.name || body.name || 'Yeni Instagram Hesabı',
      message: 'Sunucuda sıfır izole web tarayıcısı açıldı. Instagram giriş/kayıt sayfası yükleniyor...',
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
