import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import util from 'util';
import path from 'path';
import { PlatformRepository } from '@/lib/store/repository';
import { getAccountDebugPort } from '../open-browser/route';

const execAsync = util.promisify(exec);

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const accountId = body.accountId || 'acc-main';
    const debugPort = getAccountDebugPort(accountId);

    const scriptPath = path.join(process.cwd(), 'scripts/detect_logged_in_username.js');
    const { stdout, stderr } = await execAsync(`node "${scriptPath}" "${accountId}" "${debugPort}"`);

    const userMatch = stdout.match(/\[KESIN TESPIT EDILEN KULLANICI ADI\]: @([a-zA-Z0-9_.-]+)/);
    const username = userMatch ? `@${userMatch[1]}` : null;
    const idMatch = stdout.match(/\(ID: ([0-9]+)\)/);
    const userId = idMatch ? idMatch[1] : null;

    if (username) {
      const acc = await PlatformRepository.getInstagramAccountById(accountId);
      if (acc) {
        acc.instagramUsername = username;
        if (!acc.name || acc.name === 'Yeni Instagram Hesabı' || acc.name.startsWith('acc-')) {
          acc.name = username;
          acc.facebookPageName = username;
        }
        if (userId) acc.instagramAccountId = userId;
        acc.isConnected = true;
        acc.isTestMode = false;
        acc.lastTokenRefresh = new Date().toISOString();
        await PlatformRepository.saveInstagramAccount(acc);
      }

      // Aktif hesapsa genel ayarları da güncelle
      const activeAcc = await PlatformRepository.getActiveInstagramAccount();
      if (activeAcc?.id === accountId) {
        const config = await PlatformRepository.getInstagramSettings();
        config.instagramUsername = username;
        if (userId) config.instagramAccountId = userId;
        config.isConnected = true;
        config.isTestMode = false;
        config.lastTokenRefresh = new Date().toISOString();
        await PlatformRepository.saveInstagramSettings(config);
      }

      await PlatformRepository.log(
        'INFO',
        'INSTAGRAM',
        'BROWSER_VERIFIED',
        `Instagram oturumu doğrulandı: ${username} (Hesap: ${accountId})`,
        { accountId, username, userId }
      );

      return NextResponse.json({
        success: true,
        username,
        userId,
        message: `Instagram oturumu başarıyla doğrulandı: ${username}`,
      });
    }

    return NextResponse.json({
      success: false,
      message: 'Oturum henüz açılmamış veya giriş ekranında kalınmış. Lütfen web ekranından giriş yapıp tekrar deneyin.',
      raw: stdout,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
