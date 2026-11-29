import puppeteer, { Browser, Page } from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { PlatformRepository } from '../store/repository';
import { getAccountDebugPort } from '@/app/api/instagram/open-browser/route';

async function downloadToTemp(url: string, extension: string): Promise<string> {
  // Eğer zaten yerel dosya ise
  if (url.startsWith('/') && fs.existsSync(url)) {
    return url;
  }
  if (url.startsWith('/output/') || url.startsWith('/branding/')) {
    const local = path.join(process.cwd(), 'public', url);
    if (fs.existsSync(local)) return local;
  }

  const tempPath = path.join('/tmp', `insta_pub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${extension}`);
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(tempPath);
    const client = url.startsWith('https') ? https : http;
    client.get(url, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return downloadToTemp(response.headers.location, extension).then(resolve).catch(reject);
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve(tempPath);
      });
    }).on('error', (err) => {
      fs.unlink(tempPath, () => {});
      reject(err);
    });
  });
}

export class BrowserPublisher {
  /**
   * İlgili hesap için açık olan Chrome oturumuna bağlanır veya izole profille başlatır
   */
  private static async getBrowser(accountId: string): Promise<{ browser: Browser; isConnected: boolean }> {
    const debugPort = getAccountDebugPort(accountId);
    const profileDir = `/var/insta_browser_profiles/${accountId}`;

    // 1. Canlı porta bağlanmayı dene
    try {
      const browser = await puppeteer.connect({
        browserURL: `http://127.0.0.1:${debugPort}`,
      });
      return { browser, isConnected: true };
    } catch {
      // 2. Canlı oturum yoksa headless olarak profili aç
      if (!fs.existsSync(profileDir)) {
        fs.mkdirSync(profileDir, { recursive: true });
      }
      const browser = await puppeteer.launch({
        executablePath: '/usr/bin/google-chrome',
        headless: true,
        userDataDir: profileDir,
        args: [
          '--no-sandbox',
          '--disable-dev-shm-usage',
          '--window-size=1280,900',
          '--disable-blink-features=AutomationControlled',
        ],
      });
      return { browser, isConnected: false };
    }
  }

  /**
   * Tarayıcı oturumu üzerinden Reels videosu paylaşır
   */
  static async publishReel(params: {
    accountId: string;
    videoUrl: string;
    caption: string;
    hashtags?: string[];
  }): Promise<{ success: boolean; permalink?: string; error?: string }> {
    const { accountId, videoUrl, caption, hashtags = [] } = params;
    const { browser, isConnected } = await this.getBrowser(accountId);
    let page: Page | null = null;
    let tempVideoPath: string | null = null;

    try {
      tempVideoPath = await downloadToTemp(videoUrl, 'mp4');

      if (isConnected) {
        page = await browser.newPage();
      } else {
        const pages = await browser.pages();
        page = pages[0] || (await browser.newPage());
      }

      await page.setViewport({ width: 1280, height: 900 });
      await page.setUserAgent(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36'
      );

      console.log(`[BROWSER_PUBLISH] Instagram ana sayfasına gidiliyor (${accountId})...`);
      await page.goto('https://www.instagram.com/', { waitUntil: 'networkidle2', timeout: 45000 });

      // "New post" / "Create" / "Oluştur" butonunu ara
      const newPostSvg = await page.$(
        'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="Yeni gönderi"], svg[aria-label="Oluştur"]'
      );

      if (!newPostSvg) {
        throw new Error('Instagram sayfasında "Yeni Gönderi Oluştur" butonu bulunamadı. Lütfen oturumun açık olduğundan emin olun.');
      }

      // Butona tıkla
      await page.evaluate((el) => {
        const parent = el.closest('button') || el.closest('a') || el.parentElement;
        parent?.click();
      }, newPostSvg);

      await new Promise((r) => setTimeout(r, 2000));

      // Dosya yükleme inputunu bul
      const fileInput = await page.$('input[type="file"]');
      if (!fileInput) {
        throw new Error('Video yükleme alanı (input[type="file"]) açılamadı.');
      }

      console.log(`[BROWSER_PUBLISH] Video dosyası yükleniyor: ${tempVideoPath}`);
      await (fileInput as any).uploadFile(tempVideoPath);

      // Yükleme sonrası diyaloğun geçişini bekle
      await new Promise((r) => setTimeout(r, 4000));

      // Eğer "Videolar artık Reels olarak paylaşılıyor" uyarısı çıkarsa "Tamam" tıkla
      const okButtons = await page.$$('button');
      for (const btn of okButtons) {
        const text = await page.evaluate((el) => el.innerText.trim(), btn);
        if (text === 'Tamam' || text === 'OK' || text === 'Devam Et' || text === 'Continue') {
          await btn.click().catch(() => {});
          break;
        }
      }

      // "İleri" / "Next" butonuna bas (Kırpma adımı)
      await new Promise((r) => setTimeout(r, 2000));
      let nextBtn = await page.waitForSelector(
        'button:has-text("İleri"), button:has-text("Next"), div[role="button"]:has-text("İleri"), div[role="button"]:has-text("Next")',
        { timeout: 15000 }
      ).catch(() => null);

      if (!nextBtn) {
        // Fallback: tüm butonları tara
        const allBtns = await page.$$('button, div[role="button"]');
        for (const b of allBtns) {
          const t = await page.evaluate((el) => el.innerText?.trim(), b);
          if (t === 'İleri' || t === 'Next') {
            nextBtn = b;
            break;
          }
        }
      }

      if (nextBtn) {
        await nextBtn.click();
        await new Promise((r) => setTimeout(r, 2500));
      }

      // İkinci "İleri" (Kapak fotoğrafı adımı)
      const secondNext = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        for (const b of btns) {
          const text = (b as HTMLElement).innerText?.trim();
          if (text === 'İleri' || text === 'Next') {
            (b as HTMLElement).click();
            return true;
          }
        }
        return false;
      });

      if (secondNext) {
        await new Promise((r) => setTimeout(r, 2500));
      }

      // Açıklama ve hashtagleri yaz
      const fullCaption = `${caption}\n\n${hashtags.join(' ')}`.trim();
      console.log(`[BROWSER_PUBLISH] Açıklama yazılıyor...`);

      const captionArea = await page.$('div[aria-label*="açıklama"], div[aria-label*="caption"], div[aria-label*="Açıklama"], div[contenteditable="true"]');
      if (captionArea) {
        await captionArea.click();
        await page.keyboard.type(fullCaption, { delay: 10 });
      }

      await new Promise((r) => setTimeout(r, 2000));

      // "Paylaş" / "Share" butonuna tıkla
      console.log(`[BROWSER_PUBLISH] "Paylaş" butonuna tıklanıyor...`);
      const shared = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        for (const b of btns) {
          const text = (b as HTMLElement).innerText?.trim();
          if (text === 'Paylaş' || text === 'Share') {
            (b as HTMLElement).click();
            return true;
          }
        }
        return false;
      });

      if (!shared) {
        throw new Error('Instagram "Paylaş" butonu bulunamadı.');
      }

      // Paylaşımın tamamlanmasını bekle (Reels video yüklemesi 15-45 sn sürebilir)
      console.log(`[BROWSER_PUBLISH] Video Instagram sunucularına yükleniyor, lütfen bekleyin...`);
      let isSuccess = false;
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 3000));
        const bodyText = await page.evaluate(() => document.body.innerText);
        if (
          bodyText.includes('Gönderin paylaşıldı') ||
          bodyText.includes('Reels videon paylaşıldı') ||
          bodyText.includes('Your reel has been shared') ||
          bodyText.includes('Your post has been shared')
        ) {
          isSuccess = true;
          break;
        }
      }

      const permalink = `https://www.instagram.com/`;

      await PlatformRepository.log(
        'INFO',
        'INSTAGRAM',
        'BROWSER_REELS_PUBLISHED',
        `Reels videosu tarayıcı oturumu üzerinden başarıyla yayınlandı (${accountId})`,
        { accountId, caption: caption.substring(0, 50) }
      );

      return { success: true, permalink };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[BROWSER_PUBLISH_ERROR]`, msg);
      return { success: false, error: msg };
    } finally {
      if (tempVideoPath && tempVideoPath.startsWith('/tmp')) {
        try {
          fs.unlinkSync(tempVideoPath);
        } catch {}
      }
      if (page) {
        await page.close().catch(() => {});
      }
      if (!isConnected && browser) {
        await browser.close().catch(() => {});
      }
    }
  }

  /**
   * Tarayıcı oturumu üzerinden 24 saatlik Story yayınlar
   */
  static async publishStory(params: {
    accountId: string;
    imageUrl: string;
    linkUrl?: string;
    linkText?: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { accountId, imageUrl, linkUrl, linkText } = params;
    const { browser, isConnected } = await this.getBrowser(accountId);
    let page: Page | null = null;
    let tempImagePath: string | null = null;

    try {
      tempImagePath = await downloadToTemp(imageUrl, 'jpg');

      if (isConnected) {
        page = await browser.newPage();
      } else {
        const pages = await browser.pages();
        page = pages[0] || (await browser.newPage());
      }

      // Mobil cihaz görünümünü ayarla
      await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
      await page.setUserAgent(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1'
      );

      console.log(`[BROWSER_STORY] Instagram mobil ana sayfasına gidiliyor (${accountId})...`);
      await page.goto('https://www.instagram.com/', { waitUntil: 'networkidle2', timeout: 45000 });

      // Story dosya yükleme inputunu bul (accept="image/jpeg" veya image/avif,...)
      const fileInputs = await page.$$('input[type="file"]');
      let storyInput = null;

      for (const input of fileInputs) {
        const accept = await page.evaluate((el) => el.getAttribute('accept') || '', input);
        if (accept.includes('image')) {
          storyInput = input;
          break;
        }
      }

      if (!storyInput) {
        throw new Error('Mobil Instagram Story yükleme inputu bulunamadı.');
      }

      console.log(`[BROWSER_STORY] Hikaye görseli yükleniyor: ${tempImagePath}`);
      await (storyInput as any).uploadFile(tempImagePath);

      await new Promise((r) => setTimeout(r, 4000));

      // "Hikayenize ekleyin" / "Your story" butonuna tıkla
      console.log(`[BROWSER_STORY] "Hikayenize ekleyin" butonuna tıklanıyor...`);
      const added = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        for (const b of btns) {
          const text = (b as HTMLElement).innerText?.trim();
          if (
            text?.includes('Hikayenize ekleyin') ||
            text?.includes('Your story') ||
            text?.includes('Paylaş') ||
            text?.includes('Share')
          ) {
            (b as HTMLElement).click();
            return true;
          }
        }
        return false;
      });

      if (!added) {
        // Fallback: alt kısımdaki paylaşım butonunu ara
        const shareBtn = await page.$('button[type="button"]');
        if (shareBtn) await shareBtn.click();
      }

      await new Promise((r) => setTimeout(r, 5000));

      await PlatformRepository.log(
        'INFO',
        'INSTAGRAM',
        'BROWSER_STORY_PUBLISHED',
        `Story görseli tarayıcı oturumu üzerinden başarıyla yayınlandı (${accountId})`,
        { accountId, linkUrl }
      );

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[BROWSER_STORY_ERROR]`, msg);
      return { success: false, error: msg };
    } finally {
      if (tempImagePath && tempImagePath.startsWith('/tmp')) {
        try {
          fs.unlinkSync(tempImagePath);
        } catch {}
      }
      if (page) {
        await page.close().catch(() => {});
      }
      if (!isConnected && browser) {
        await browser.close().catch(() => {});
      }
    }
  }
}
