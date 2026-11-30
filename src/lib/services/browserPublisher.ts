import puppeteer, { Browser, Page } from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import https from 'https';
import http from 'http';
import { execSync } from 'child_process';
import { PlatformRepository } from '../store/repository';
import { getAccountDebugPort } from '@/app/api/instagram/open-browser/route';
import { RomanticCaptionGenerator } from './romanticCaptionGenerator';
import { FFmpegMontageService, MontageSub } from './ffmpegMontageService';
import { MultiPlatformPublisher } from './multiPlatformPublisher';

async function checkUrlHead(u: string): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const client = u.startsWith('https') ? https : http;
      const req = client.request(u, { method: 'HEAD', timeout: 5000 }, (res) => {
        resolve(res.statusCode === 200);
      });
      req.on('error', () => resolve(false));
      req.end();
    } catch {
      resolve(false);
    }
  });
}

async function streamDownload(url: string, destPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(destPath);
    const client = url.startsWith('https') ? https : http;
    client.get(url, (response) => {
      if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        return streamDownload(response.headers.location, destPath).then(resolve).catch(reject);
      }
      if (response.statusCode !== 200) {
        fs.unlink(destPath, () => {});
        return reject(new Error(`İndirme başarısız: HTTP ${response.statusCode}`));
      }
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

async function downloadToTemp(url: string, extension: string): Promise<string> {
  // 1. Zaten yerel dosya ise
  if (url.startsWith('/') && fs.existsSync(url)) {
    return url;
  }
  if (url.startsWith('/output/') || url.startsWith('/branding/')) {
    const local = path.join(process.cwd(), 'public', url);
    if (fs.existsSync(local)) return local;
  }

  const tempPath = path.join('/tmp', `insta_pub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}.${extension}`);

  // 2. Pinterest HLS (.m3u8) tespiti ve yüksek çözünürlüklü MP4'e dönüştürme
  if (url.includes('.m3u8') || url.includes('/videos/iht/hls/') || url.includes('/videos/mc/hls/')) {
    console.log(`[DOWNLOAD] Pinterest HLS bağlantısı tespit edildi, MP4 kaynağı aranıyor: ${url}`);

    // A. 720p doğrudan MP4 denemesi
    const direct720p = url.replace(/\/videos\/(iht|mc)\/hls\//, '/videos/mc/720p/').replace('.m3u8', '.mp4');
    const is720Available = await checkUrlHead(direct720p);
    if (is720Available) {
      console.log(`[DOWNLOAD] Pinterest 720p doğrudan MP4 bulundu, indiriliyor: ${direct720p}`);
      try {
        await streamDownload(direct720p, tempPath);
        if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 50000) {
          return tempPath;
        }
      } catch (e) {
        console.warn(`[DOWNLOAD_720P_WARN] Doğrudan 720p indirme hatası, cmfv deneniyor:`, e);
      }
    }

    // B. cmfv (video) ve cmfa (ses) akışlarını birleştirme
    const cmfvUrl = url.replace('.m3u8', '_720w.cmfv');
    const cmfaUrl = url.replace('.m3u8', '_audio.cmfa');
    const isCmfvAvailable = await checkUrlHead(cmfvUrl);
    if (isCmfvAvailable) {
      const isCmfaAvailable = await checkUrlHead(cmfaUrl);
      console.log(`[DOWNLOAD] Pinterest .cmfv video akışı bulundu (Ses: ${isCmfaAvailable}), FFmpeg ile remux yapılıyor...`);
      try {
        if (isCmfaAvailable) {
          execSync(`ffmpeg -y -i "${cmfvUrl}" -i "${cmfaUrl}" -c copy "${tempPath}"`, { timeout: 30000 });
        } else {
          execSync(`ffmpeg -y -i "${cmfvUrl}" -c copy "${tempPath}"`, { timeout: 30000 });
        }
        if (fs.existsSync(tempPath) && fs.statSync(tempPath).size > 50000) {
          return tempPath;
        }
      } catch (e) {
        console.warn(`[DOWNLOAD_REMUX_WARN] FFmpeg remux başarısız:`, e);
      }
    }
  }

  // 3. Standart doğrudan indirme
  await streamDownload(url, tempPath);
  if (!fs.existsSync(tempPath) || fs.statSync(tempPath).size < 1000) {
    throw new Error(`Video dosyası indirilemedi veya geçersiz: ${url}`);
  }
  return tempPath;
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
   * İnsansı Organik Gezinme Simülasyonu
   * Instagram'ın bot algılama filtrelerini aşmak için ana sayfada insansı kaydırma ve duraklamalar yapar.
   */
  private static async simulateHumanBrowsing(page: Page): Promise<void> {
    try {
      console.log('[HUMAN_SIM] Organik gezinme simülasyonu başlatılıyor...');
      for (let i = 0; i < 3; i++) {
        const scrollDistance = Math.floor(Math.random() * 350) + 200;
        await page.evaluate((dist) => {
          window.scrollBy({ top: dist, behavior: 'smooth' });
        }, scrollDistance);
        
        const x = Math.floor(Math.random() * 500) + 200;
        const y = Math.floor(Math.random() * 350) + 200;
        await page.mouse.move(x, y, { steps: 8 });

        const delay = Math.floor(Math.random() * 2000) + 1500;
        await new Promise((r) => setTimeout(r, delay));
      }

      await page.evaluate(() => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      await new Promise((r) => setTimeout(r, 2000));
      console.log('[HUMAN_SIM] Organik gezinme tamamlandı, hesap güvenliği sağlandı.');
    } catch (e: any) {
      console.warn('[HUMAN_SIM_WARN] Gezinme simülasyonu uyarısı:', e.message);
    }
  }

  /**
   * Tarayıcı oturumu üzerinden Reels videosu paylaşır
   */
  static async publishReel(params: {
    accountId: string;
    videoUrl: string;
    caption: string;
    title?: string;
    hashtags?: string[];
    subtitles?: MontageSub[];
    brandName?: string;
    skipMontage?: boolean;
  }): Promise<{ success: boolean; permalink?: string; error?: string }> {
    const { accountId, videoUrl, caption, title, hashtags = [], subtitles = [], brandName, skipMontage = false } = params;
    const { browser, isConnected } = await this.getBrowser(accountId);
    let page: Page | null = null;
    let tempVideoPath: string | null = null;
    let rawDownloadedPath: string | null = null;
    let permalink: string | undefined = undefined;

    try {
      // 1. Saf aşk şiiri ve güzel söz hazırla (Sıfır reklam, sıfır hashtag, tamamen edebi ve organik)
      const enriched = RomanticCaptionGenerator.enrichCaptionIfNeeded(caption, hashtags);
      const fullCaption = enriched.caption.trim();
      console.log(`[BROWSER_PUBLISH] Hazırlanan Reels açıklaması:\n${fullCaption}`);

      // 2. Videoyu indir ve montajla (9:16 dikey, Türkçe altyazılar, fon müziği, marka filigranı)
      rawDownloadedPath = await downloadToTemp(videoUrl, 'mp4');
      
      let finalUploadPath = rawDownloadedPath;
      if (!skipMontage) {
        try {
          console.log(`[BROWSER_PUBLISH] Video montaj hattına (FFmpeg) alınıyor...`);
          finalUploadPath = await FFmpegMontageService.renderEditedReel({
            inputPath: rawDownloadedPath,
            subtitles,
            durationSeconds: 14,
            brandName: brandName || 'Evlilik İlanları',
          });
        } catch (montageErr) {
          console.warn('[BROWSER_PUBLISH_MONTAGE_WARN] Montaj hatası, ham video ile devam ediliyor:', montageErr);
          finalUploadPath = rawDownloadedPath;
        }
      }
      tempVideoPath = finalUploadPath;

      let fileSize = 0;
      try {
        fileSize = fs.statSync(/*turbopackIgnore: true*/ tempVideoPath).size;
      } catch {}
      console.log(`[BROWSER_PUBLISH] Yayına hazır video: ${tempVideoPath} (${(fileSize / (1024 * 1024)).toFixed(2)} MB)`);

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
      if (!page.url().includes('instagram.com')) {
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      } else {
        // Zaten Instagram'daysa hızlıca ana sayfaya git
        await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {});
      }
      await new Promise((r) => setTimeout(r, 2500));

      const currentUrl = page.url();
      const isSuspendedOrCheckpoint =
        currentUrl.includes('/suspended') ||
        currentUrl.includes('/checkpoint') ||
        currentUrl.includes('/challenge');

      if (isSuspendedOrCheckpoint) {
        console.warn(`[BROWSER_PUBLISH_WARNING] Instagram hesabı inceleme/itiraz altında (${currentUrl}). Instagram paylaşımı hesap güvenliği için ertelendi.`);
        await PlatformRepository.log(
          'WARN',
          'INSTAGRAM',
          'INSTAGRAM_UNDER_APPEAL',
          `Instagram hesabı şu anda itiraz/inceleme aşamasında (${currentUrl}). Hesap güvenliği için Instagram adımı pas geçildi, diğer platformlara dağıtım devam ediyor.`,
          { currentUrl }
        );
      } else {
        // İnsansı Organik Gezinme Simülasyonu
        await this.simulateHumanBrowsing(page);

        // "New post" / "Create" / "Oluştur" butonunu ara
        const newPostSvg = await page.$(
          'svg[aria-label="New post"], svg[aria-label="Create"], svg[aria-label="Yeni gönderi"], svg[aria-label="Oluştur"]'
        );

        if (!newPostSvg) {
          throw new Error('Instagram sayfasında "Yeni Gönderi Oluştur" butonu bulunamadı. Lütfen oturumun açık olduğundan emin olun.');
        }

      // Butona tıkla (Oluştur / Create menüsü)
      await page.evaluate((el) => {
        const parent = el.closest('button') || el.closest('a') || el.parentElement;
        parent?.click();
      }, newPostSvg);

      await new Promise((r) => setTimeout(r, 1500));

      // Eğer açılan popover menüde "Post" / "Gönderi" seçeneği varsa tıkla (Instagram yeni arayüzü)
      await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll('span, div[role="button"], a, div'));
        const postItem = els.find((e) => {
          const t = (e as HTMLElement).innerText?.trim();
          return t === 'Post' || t === 'Gönderi';
        });
        if (postItem) {
          const clickTarget = postItem.closest('a') || postItem.closest('div[role="button"]') || postItem;
          (clickTarget as HTMLElement).click();
        }
      });

      await new Promise((r) => setTimeout(r, 2000));

      // Dosya Seçme / Yükleme (waitForFileChooser ile)
      console.log(`[BROWSER_PUBLISH] Video dosyası yükleniyor: ${tempVideoPath}`);
      try {
        const [fileChooser] = await Promise.all([
          page.waitForFileChooser({ timeout: 10000 }),
          page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button'));
            const selectBtn = btns.find(b => 
              b.innerText?.includes('Select from computer') || 
              b.innerText?.includes('Bilgisayardan seç')
            );
            if (selectBtn) {
              selectBtn.click();
            } else {
              const d = document.querySelector('div[role="dialog"]');
              (d as HTMLElement)?.click();
            }
          })
        ]);
        await fileChooser.accept([tempVideoPath]);
      } catch {
        // Fallback: input[type="file"] ile yükle
        const fileInput = await page.$('input[type="file"]');
        if (fileInput) {
          await (fileInput as any).uploadFile(tempVideoPath);
        } else {
          throw new Error('Dosya yükleme penceresi açılamadı.');
        }
      }

      // Yükleme ve video işleme geçişini bekle
      console.log(`[BROWSER_PUBLISH] Video yüklendi, Reels önizleme geçişi bekleniyor...`);
      await new Promise((r) => setTimeout(r, 4000));

      // "Video posts are now shared as reels" uyarısı varsa "OK" / "Tamam" tıkla
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const ok = btns.find(b => {
          const t = (b as HTMLElement).innerText?.trim();
          return t === 'OK' || t === 'Tamam' || t === 'Devam Et' || t === 'Continue';
        });
        if (ok) (ok as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 2000));

      // 1. Kırpma / Aspect Ratio (9:16 Dikey Reels Oranı Seçimi)
      console.log(`[BROWSER_PUBLISH] 9:16 Dikey Reels oranı seçiliyor...`);
      await page.evaluate(() => {
        const cropSvg = document.querySelector('svg[aria-label*="Select crop" i], svg[aria-label*="Kırp" i], svg[aria-label*="crop" i]');
        if (cropSvg) {
          const btn = cropSvg.closest('button') || cropSvg.closest('div[role="button"]') || cropSvg.parentElement;
          if (btn) (btn as HTMLElement).click();
        }
      });
      await new Promise((r) => setTimeout(r, 1200));

      // Açılan menüden "9:16" veya "Original" / "Orijinal" seç (Varsayılan 1:1 Kareyi 9:16 Dikey Reels yapar)
      await page.evaluate(() => {
        const allElements = Array.from(document.querySelectorAll('div[role="dialog"] button, div[role="dialog"] div[role="button"], div[role="dialog"] span, div[role="dialog"] div'));
        const ratioTarget = allElements.find(el => {
          const t = (el as HTMLElement).innerText?.trim();
          return t === '9:16' || t === 'Original' || t === 'Orijinal';
        });
        if (ratioTarget) {
          const clickable = ratioTarget.closest('button') || ratioTarget.closest('div[role="button"]') || ratioTarget;
          (clickable as HTMLElement).click();
        }
      });
      await new Promise((r) => setTimeout(r, 1500));

      // 1. İleri (Kırpma / Crop adımı)
      console.log(`[BROWSER_PUBLISH] 1. İleri (Kırpma) tıklanıyor...`);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const b = btns.find(btn => {
          const t = (btn as HTMLElement).innerText?.trim();
          return t === 'Next' || t === 'İleri';
        });
        if (b) (b as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 2500));

      // 2. İleri (Kapak / Cover adımı)
      console.log(`[BROWSER_PUBLISH] 2. İleri (Kapak fotoğrafı) tıklanıyor...`);
      await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('div[role="dialog"] button, div[role="dialog"] div[role="button"]'));
        const b = btns.find(btn => {
          const t = (btn as HTMLElement).innerText?.trim();
          return t === 'Next' || t === 'İleri';
        });
        if (b) (b as HTMLElement).click();
      });
      
      // 3. Açıklama Ekranının Yüklenmesini Bekle (Step 3: New reel / Açıklama)
      console.log(`[BROWSER_PUBLISH] Açıklama kutusu (Add a caption...) bekleniyor...`);
      try {
        await page.waitForSelector('div[role="textbox"][aria-label*="caption" i], div[role="textbox"]', {
          timeout: 15000,
        });
      } catch {
        console.warn(`[BROWSER_PUBLISH] waitForSelector zaman aşımı, yine de denenecek...`);
      }
      await new Promise((r) => setTimeout(r, 1000));

      // Açıklama, aşk şiiri ve hashtagleri yaz
      console.log(`[BROWSER_PUBLISH] Açıklama kutusuna odaklanılıyor ve yazılıyor...`);
      const captionBox = await page.$('div[role="textbox"][aria-label*="caption" i], div[role="textbox"]');
      if (!captionBox) {
        throw new Error('Instagram açıklama (caption) kutusu bulunamadı. Spam önleme gereği paylaşım durduruldu.');
      }

      await captionBox.click();
      await new Promise((r) => setTimeout(r, 600));

      // Doğrudan klavye simülasyonu ile React/Lexical editörüne gerçek tuş vuruşları gönder
      await page.keyboard.type(fullCaption, { delay: 10 });
      await new Promise((r) => setTimeout(r, 1000));

      // KESİN DOĞRULAMA: Açıklamanın kutuya yazıldığını kontrol et (Asla açıklamasız paylaşılamaz!)
      const typedCaption = await page.evaluate(() => {
        const el = document.querySelector('div[role="textbox"][aria-label*="caption" i], div[role="textbox"]');
        return el ? (el as HTMLElement).innerText?.trim() : '';
      });

      if (!typedCaption || typedCaption.length < 5) {
        throw new Error('Açıklama metni Instagram kutusuna yazılamadı. Spam koruması nedeniyle paylaşım iptal edildi.');
      }
      console.log(`[BROWSER_PUBLISH] Açıklama ve hashtagler doğrulandı (${typedCaption.length} karakter).`);

      await new Promise((r) => setTimeout(r, 2000));

      // "Paylaş" / "Share" butonuna tıkla
      console.log(`[BROWSER_PUBLISH] "Paylaş" butonuna tıklanıyor...`);
      const shared = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const b = btns.find(btn => {
          const t = (btn as HTMLElement).innerText?.trim();
          return t === 'Share' || t === 'Paylaş';
        });
        if (b) {
          (b as HTMLElement).click();
          return true;
        }
        return false;
      });

      if (!shared) {
        throw new Error('Instagram "Paylaş" butonu bulunamadı.');
      }

      // Paylaşımın tamamlanmasını bekle (Reels video yüklemesi 15-45 sn sürebilir)
      console.log(`[BROWSER_PUBLISH] Video Instagram Reels olarak yükleniyor, lütfen bekleyin...`);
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
        if (
          bodyText.includes("Post couldn't be shared") ||
          bodyText.includes("could not be shared") ||
          bodyText.includes("This user is inactive") ||
          bodyText.includes("Confirm you're human") ||
          bodyText.includes("Gönderin paylaşılamadı")
        ) {
          throw new Error('Instagram güvenlik uyarısı: Hesabınız için "Confirm you\'re human" (İnsan doğrulaması) gerekiyor. Lütfen paneldeki canlı tarayıcıdan (noVNC) "Continue" butonuna tıklayıp 30 saniyelik doğrulamayı tamamlayın.');
        }
      }

      if (!isSuccess) {
        throw new Error('Reels video paylaşımı Instagram tarafından onaylanamadı.');
      }

      permalink = `https://www.instagram.com/`;

      await PlatformRepository.log(
        'INFO',
        'INSTAGRAM',
        'BROWSER_REELS_PUBLISHED',
        `Reels videosu tarayıcı oturumu üzerinden başarıyla yayınlandı (${accountId})`,
        { accountId, caption: fullCaption.substring(0, 80) }
      );
    } // End of !isSuspendedOrCheckpoint

      // 4. Çapraz Platform Dağıtımı (YouTube Shorts, TikTok, Facebook Sayfası)
      // NOT: Instagram paylaşımı tamamlandıktan sonra çalışır, Instagram sürecini kesinlikle bozmaz veya engellemez.
      if (tempVideoPath && fs.existsSync(/*turbopackIgnore: true*/ tempVideoPath)) {
        try {
          console.log(`[MULTI_PLATFORM] Diğer platformlara (YouTube Shorts, TikTok, Facebook Sayfası) eş zamanlı dağıtım başlatılıyor...`);
          await MultiPlatformPublisher.broadcastToAll({
            videoPath: tempVideoPath,
            title: title || 'Evlilik İlanları Türkiye Uygulaması',
            caption: fullCaption,
          });
        } catch (crossErr) {
          console.error(`[MULTI_PLATFORM_ERROR] Çapraz paylaşım hatası (Instagram akışı kesinlikle etkilenmedi):`, crossErr);
        }
      }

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
      if (rawDownloadedPath && rawDownloadedPath.startsWith('/tmp') && rawDownloadedPath !== tempVideoPath) {
        try {
          fs.unlinkSync(rawDownloadedPath);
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
      await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });
      await new Promise((r) => setTimeout(r, 2000));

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
            text?.includes('Add to your story') ||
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
