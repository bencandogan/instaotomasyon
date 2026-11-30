import puppeteer, { Browser, Page } from 'puppeteer-core';
import { PlatformRepository } from '../store/repository';

export interface MultiPlatformPublishParams {
  videoPath: string;
  title: string;
  caption: string;
  browserURL?: string;
}

export interface MultiPlatformResult {
  youtube: boolean;
  tiktok: boolean;
  facebook: boolean;
  errors: string[];
}

export class MultiPlatformPublisher {
  private static defaultBrowserUrl = 'http://127.0.0.1:9222';

  /**
   * YouTube Shorts Yükleme
   */
  static async uploadToYouTubeShorts(params: {
    browser: Browser;
    videoPath: string;
    title: string;
    description: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { browser, videoPath, title, description } = params;
    let p: Page | null = null;

    try {
      console.log('[YOUTUBE_SHORTS] Sayfa açılıyor...');
      p = await browser.newPage();
      await p.setViewport({ width: 1366, height: 900 });

      console.log('[YOUTUBE_SHORTS] YouTube Studio açılıyor...');
      await p.goto('https://studio.youtube.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
      await new Promise((r) => setTimeout(r, 4000));

      // Click "Create" button
      console.log('[YOUTUBE_SHORTS] "Oluştur" (Create) butonu aranıyor...');
      const createBtn = await p.$(
        '#create-icon, ytcp-button#create-icon, button[aria-label="Create"], ytcp-button#create-button'
      );
      if (createBtn) {
        await createBtn.click();
      } else {
        await p.evaluate(() => {
          const b = Array.from(document.querySelectorAll('ytcp-button, button')).find(
            (x) => (x as HTMLElement).innerText?.includes('Create') || (x as HTMLElement).innerText?.includes('Oluştur')
          );
          if (b) (b as HTMLElement).click();
        });
      }
      await new Promise((r) => setTimeout(r, 2000));

      // Click "Upload videos"
      console.log('[YOUTUBE_SHORTS] "Video yükle" menüsü aranıyor...');
      const uploadItem = await p.$('tp-yt-paper-item#text-item-0, ytcp-text-menu tp-yt-paper-item');
      if (uploadItem) {
        await uploadItem.click();
      } else {
        await p.evaluate(() => {
          const item = Array.from(document.querySelectorAll('tp-yt-paper-item, ytcp-menu-service-item')).find(
            (x) => (x as HTMLElement).innerText?.includes('Upload') || (x as HTMLElement).innerText?.includes('Video yükle')
          );
          if (item) (item as HTMLElement).click();
        });
      }

      // Wait for file input
      console.log('[YOUTUBE_SHORTS] Dosya yükleme alanı bekleniyor...');
      const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
      if (!fileInput) throw new Error('YouTube file input bulunamadı');

      console.log('[YOUTUBE_SHORTS] Video yükleniyor:', videoPath);
      await (fileInput as any).uploadFile(videoPath);
      await new Promise((r) => setTimeout(r, 8000));

      // Fill Title (Strict YouTube limit: max 100 characters. Keep <= 70 to never trigger "Başlığınız çok uzun" validation)
      console.log('[YOUTUBE_SHORTS] Başlık yazılıyor...');
      let cleanTitle = (title || 'Aşk ve Huzur').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleanTitle.length > 70) {
        cleanTitle = cleanTitle.substring(0, 70).trim();
      }
      const fullTitle = cleanTitle.includes('#Shorts') ? cleanTitle : `${cleanTitle} #Shorts`;

      try {
        const titleBox = await p.waitForSelector(
          '#title-textarea #textbox, [aria-label*="Add a title" i], #textbox[contenteditable="true"]',
          { timeout: 15000 }
        );
        if (titleBox) {
          await titleBox.click();
          await p.keyboard.down('Control');
          await p.keyboard.press('KeyA');
          await p.keyboard.up('Control');
          await p.keyboard.press('Backspace');
          await p.keyboard.type(fullTitle, { delay: 10 });
        }
      } catch (e: any) {
        console.warn('[YOUTUBE_SHORTS] Başlık alanı uyarısı:', e.message);
      }
      await new Promise((r) => setTimeout(r, 1500));

      // Fill Description
      console.log('[YOUTUBE_SHORTS] Açıklama yazılıyor...');
      try {
        const descBox = await p.$(
          '#description-textarea #textbox, [aria-label*="Tell viewers about your video" i]'
        );
        if (descBox) {
          await descBox.click();
          await p.keyboard.type(description, { delay: 10 });
        }
      } catch (e: any) {
        console.warn('[YOUTUBE_SHORTS] Açıklama alanı uyarısı:', e.message);
      }
      await new Promise((r) => setTimeout(r, 1500));

      // Select "Not made for kids"
      console.log('[YOUTUBE_SHORTS] "Çocuklara özel değil" seçeneği işaretleniyor...');
      await p.evaluate(() => {
        const notForKids = document.querySelector(
          'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"], [name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]'
        );
        if (notForKids) (notForKids as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 2000));

      // Step 1 -> Next (wait until next-button is active)
      console.log('[YOUTUBE_SHORTS] İleri 1...');
      try {
        await p.waitForFunction(() => {
          const btn = document.querySelector('#next-button');
          return btn && !btn.hasAttribute('disabled') && btn.getAttribute('aria-disabled') !== 'true';
        }, { timeout: 20000 });
      } catch {}
      await p.evaluate(() => {
        const nextBtn = document.querySelector('#next-button') as HTMLElement;
        if (nextBtn) nextBtn.click();
      });
      await new Promise((r) => setTimeout(r, 2500));

      // Step 2 -> Next
      console.log('[YOUTUBE_SHORTS] İleri 2...');
      await p.evaluate(() => {
        const nextBtn = document.querySelector('#next-button') as HTMLElement;
        if (nextBtn) nextBtn.click();
      });
      await new Promise((r) => setTimeout(r, 2500));

      // Step 3 -> Next (Görünürlük)
      console.log('[YOUTUBE_SHORTS] İleri 3 (Görünürlük)...');
      await p.evaluate(() => {
        const nextBtn = document.querySelector('#next-button') as HTMLElement;
        if (nextBtn) nextBtn.click();
      });
      await new Promise((r) => setTimeout(r, 3000));

      // Select "Public" visibility
      console.log('[YOUTUBE_SHORTS] "Herkese Açık" (Public) seçiliyor...');
      await p.evaluate(() => {
        const publicRadio = document.querySelector(
          'tp-yt-paper-radio-button[name="PUBLIC"], [name="PUBLIC"]'
        ) as HTMLElement;
        if (publicRadio) publicRadio.click();
      });
      await new Promise((r) => setTimeout(r, 2000));

      // Click Done / Save
      console.log('[YOUTUBE_SHORTS] "Yayınla" butonuna tıklanıyor...');
      const published = await p.evaluate(() => {
        const doneBtn = (document.querySelector('#done-button') ||
          document.querySelector('#save-button') ||
          document.querySelector('ytcp-button#save-button')) as HTMLElement;
        if (doneBtn) {
          doneBtn.click();
          return true;
        }
        return false;
      });

      if (!published) {
        throw new Error('YouTube done-button / save-button bulunamadı');
      }

      // Wait until upload modal finishes or "Video yayınlandı" dialog appears
      console.log('[YOUTUBE_SHORTS] Yayınlanma onayı bekleniyor...');
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        const isDone = await p.evaluate(() => {
          const bodyText = document.body.innerText || '';
          return (
            bodyText.includes('Video yayınlandı') ||
            bodyText.includes('Video published') ||
            !!document.querySelector('ytcp-video-share-dialog')
          );
        });
        if (isDone) {
          console.log('[YOUTUBE_SHORTS] Video yayınlandı onayı alındı!');
          break;
        }
      }

      await new Promise((r) => setTimeout(r, 4000));
      console.log('[YOUTUBE_SHORTS] YouTube Shorts başarıyla yüklendi!');

      await PlatformRepository.log(
        'INFO',
        'SYSTEM',
        'YOUTUBE_SHORTS_PUBLISHED',
        `YouTube Shorts başarıyla yayınlandı: "${fullTitle}"`
      );

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[YOUTUBE_SHORTS_ERROR]', msg);
      await PlatformRepository.log(
        'WARN',
        'SYSTEM',
        'YOUTUBE_SHORTS_FAILED',
        `YouTube Shorts yükleme hatası: ${msg}`
      );
      return { success: false, error: msg };
    } finally {
      if (p) await p.close().catch(() => {});
    }
  }

  /**
   * TikTok Yükleme
   */
  static async uploadToTikTok(params: {
    browser: Browser;
    videoPath: string;
    caption: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { browser, videoPath, caption } = params;
    let p: Page | null = null;

    try {
      console.log('[TIKTOK] Sayfa açılıyor...');
      p = await browser.newPage();
      await p.setViewport({ width: 1366, height: 900 });

      console.log('[TIKTOK] TikTok Studio yükleme sayfasına gidiliyor...');
      await p.goto('https://www.tiktok.com/tiktokstudio/upload', {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      await new Promise((r) => setTimeout(r, 5000));

      console.log('[TIKTOK] Dosya yükleme alanı aranıyor...');
      const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
      if (!fileInput) throw new Error('TikTok file input bulunamadı');

      console.log('[TIKTOK] Video yükleniyor:', videoPath);
      await (fileInput as any).uploadFile(videoPath);
      await new Promise((r) => setTimeout(r, 8000));

      // Caption Editor (strip hashtags to avoid popup menu stealing focus)
      console.log('[TIKTOK] Açıklama kutusu dolduruluyor...');
      const cleanCaption = caption.replace(/#/g, '').trim();
      const finalCaption = cleanCaption.length > 250 ? cleanCaption.substring(0, 250) : cleanCaption;

      await p.evaluate((captionText) => {
        const editor = document.querySelector('div[contenteditable="true"], div.public-DraftEditor-content') as HTMLElement;
        if (editor) {
          editor.focus();
          const sel = window.getSelection();
          if (sel) {
            const range = document.createRange();
            range.selectNodeContents(editor);
            sel.removeAllRanges();
            sel.addRange(range);
          }
          document.execCommand('delete', false);
          document.execCommand('insertText', false, captionText);
        }
      }, finalCaption);
      await new Promise((r) => setTimeout(r, 2000));

      // Scroll Post button into view
      console.log('[TIKTOK] "Post / Yayınla" butonu aranıyor...');
      const postBtn = await p.waitForSelector(
        'button[data-e2e="post_video_button"], button.Button__root--type-primary',
        { timeout: 15000 }
      );
      if (!postBtn) throw new Error('TikTok post_video_button bulunamadı');

      await postBtn.evaluate((b) => b.scrollIntoView({ behavior: 'instant', block: 'center' }));
      await new Promise((r) => setTimeout(r, 1000));

      console.log('[TIKTOK] Post butonuna tıklanıyor...');
      await postBtn.click();
      await new Promise((r) => setTimeout(r, 2000));

      // Handle confirmation modal ("Continue to post?" / "Post now" / "Şimdi yayınla")
      console.log('[TIKTOK] Olası onay modalları kontrol ediliyor...');
      for (let i = 0; i < 15; i++) {
        const modalClicked = await p.evaluate(() => {
          const btns = Array.from(document.querySelectorAll('button, div[role="button"]'));
          const modalBtn = btns.find((b) => {
            const t = (b as HTMLElement).innerText?.trim();
            return (
              t === 'Post now' ||
              t === 'Şimdi yayınla' ||
              t === 'Continue to post' ||
              t === 'Post anyway'
            );
          });
          if (modalBtn) {
            (modalBtn as HTMLElement).click();
            return true;
          }
          return false;
        });

        if (modalClicked) {
          console.log('[TIKTOK] "Post now" / "Şimdi yayınla" modal butonu onaylandı!');
          break;
        }

        if (p.url().includes('/content') || p.url().includes('/manage')) {
          break;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }

      await new Promise((r) => setTimeout(r, 10000));
      console.log('[TIKTOK] TikTok videosu başarıyla yüklendi!');

      await PlatformRepository.log(
        'INFO',
        'SYSTEM',
        'TIKTOK_PUBLISHED',
        `TikTok videosu başarıyla yayınlandı: "${finalCaption.substring(0, 50)}..."`
      );

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[TIKTOK_ERROR]', msg);
      await PlatformRepository.log(
        'WARN',
        'SYSTEM',
        'TIKTOK_FAILED',
        `TikTok yükleme hatası: ${msg}`
      );
      return { success: false, error: msg };
    } finally {
      if (p) await p.close().catch(() => {});
    }
  }

  /**
   * Facebook Sayfasına Reel Yükleme
   */
  static async uploadToFacebookPage(params: {
    browser: Browser;
    videoPath: string;
    caption: string;
  }): Promise<{ success: boolean; error?: string }> {
    const { browser, videoPath, caption } = params;
    let p: Page | null = null;

    try {
      console.log('[FB_PAGE_REEL] Sayfa açılıyor...');
      p = await browser.newPage();
      await p.setViewport({ width: 1366, height: 900 });

      console.log('[FB_PAGE_REEL] Facebook Reel Studio açılıyor (https://www.facebook.com/reels/create)...');
      await p.goto('https://www.facebook.com/reels/create', {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      });
      await new Promise((r) => setTimeout(r, 4000));

      console.log('[FB_PAGE_REEL] Dosya yükleme alanı aranıyor...');
      const fileInput = await p.waitForSelector('input[type="file"]', { timeout: 15000 });
      if (!fileInput) throw new Error('Facebook file input bulunamadı');

      console.log('[FB_PAGE_REEL] Video yükleniyor:', videoPath);
      await (fileInput as any).uploadFile(videoPath);

      // Yükleme bitene kadar bekle
      for (let i = 0; i < 25; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const isUploading = await p.evaluate(() => document.body.innerText.includes('Uploading Video'));
        if (!isUploading) {
          console.log('[FB_PAGE_REEL] Video yüklemesi tamamlandı!');
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 1000));

      // 1. İleri (Ses/Kırpma adımını geç)
      console.log('[FB_PAGE_REEL] 1. İleri tıklanıyor...');
      await p.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
        const nextBtn = btns.find(
          (b) =>
            (b as HTMLElement).innerText?.trim() === 'Next' ||
            b.getAttribute('aria-label') === 'Next' ||
            (b as HTMLElement).innerText?.trim() === 'İleri'
        );
        if (nextBtn) (nextBtn as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 2500));

      // 2. İleri (Detaylar / Açıklama adımına geç)
      console.log('[FB_PAGE_REEL] 2. İleri tıklanıyor...');
      await p.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
        const nextBtn = btns.find(
          (b) =>
            (b as HTMLElement).innerText?.trim() === 'Next' ||
            b.getAttribute('aria-label') === 'Next' ||
            (b as HTMLElement).innerText?.trim() === 'İleri'
        );
        if (nextBtn) (nextBtn as HTMLElement).click();
      });
      await new Promise((r) => setTimeout(r, 2500));

      // Açıklama yaz
      console.log('[FB_PAGE_REEL] Açıklama yazılıyor...');
      const descBox = await p.$('div[role="textbox"], div[contenteditable="true"], textarea');
      if (descBox) {
        await descBox.click();
        await p.keyboard.type(caption, { delay: 10 });
      }
      await new Promise((r) => setTimeout(r, 1500));

      // Telif / İşleme kontrolü bitene kadar bekle
      console.log('[FB_PAGE_REEL] Telif kontrolü ve "Paylaş/Post" butonu bekleniyor...');
      for (let i = 0; i < 20; i++) {
        await new Promise((r) => setTimeout(r, 1500));
        const state = await p.evaluate(() => {
          const text = document.body.innerText;
          const checking = text.includes('Checking for copyrighted content');
          const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
          const pub = btns.find((b) =>
            ['Post', 'Publish', 'Paylaş', 'Yayınla'].includes((b as HTMLElement).innerText?.trim())
          );
          return { checking, hasPub: Boolean(pub) };
        });
        if (!state.checking && state.hasPub) {
          console.log('[FB_PAGE_REEL] Telif kontrolü tamamlandı, buton hazır!');
          break;
        }
      }

      // "Post / Paylaş" tıkla
      console.log('[FB_PAGE_REEL] "Post / Paylaş" butonuna tıklanıyor...');
      const posted = await p.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('div[role="button"], button'));
        const pub = btns.find((b) =>
          ['Post', 'Publish', 'Paylaş', 'Yayınla'].includes((b as HTMLElement).innerText?.trim())
        );
        if (pub) {
          (pub as HTMLElement).click();
          return true;
        }
        return false;
      });

      if (!posted) {
        throw new Error('Facebook Sayfası Post butonu bulunamadı');
      }

      await new Promise((r) => setTimeout(r, 8000));
      console.log('[FB_PAGE_REEL] Facebook Reel başarıyla yayınlandı!');

      await PlatformRepository.log(
        'INFO',
        'SYSTEM',
        'FACEBOOK_REEL_PUBLISHED',
        `Facebook Sayfasında ("Evlenmek isteyenler") Reel başarıyla yayınlandı!`
      );

      return { success: true };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[FB_PAGE_REEL_ERROR]', msg);
      await PlatformRepository.log(
        'WARN',
        'SYSTEM',
        'FACEBOOK_REEL_FAILED',
        `Facebook Sayfası Reel yükleme hatası: ${msg}`
      );
      return { success: false, error: msg };
    } finally {
      if (p) await p.close().catch(() => {});
    }
  }

  /**
   * Tüm Platformlara (YouTube Shorts, TikTok, Facebook Sayfası) Eş Zamanlı / Sıralı Dağıtım
   * NOT: Instagram'ın çalışmasını kesinlikle bozmaz (izole try/catch ve bağımsız oturum sayfaları)
   */
  static async broadcastToAll(params: MultiPlatformPublishParams): Promise<MultiPlatformResult> {
    const { videoPath, title, caption, browserURL = this.defaultBrowserUrl } = params;
    const errors: string[] = [];
    let youtubeSuccess = false;
    let tiktokSuccess = false;
    let facebookSuccess = false;

    let browser: Browser | null = null;
    let isConnected = false;

    try {
      browser = await puppeteer.connect({ browserURL });
      isConnected = true;
    } catch (e: any) {
      console.warn(`[MULTI_PLATFORM] Canlı tarayıcıya (${browserURL}) bağlanılamadı:`, e.message);
      return {
        youtube: false,
        tiktok: false,
        facebook: false,
        errors: [`Tarayıcı bağlantısı kurulamadı: ${e.message}`],
      };
    }

    // 1. YouTube Shorts Dağıtımı
    try {
      console.log('[MULTI_PLATFORM] 1/3: YouTube Shorts dağıtımı başlatılıyor...');
      const ytRes = await this.uploadToYouTubeShorts({
        browser,
        videoPath,
        title,
        description: caption,
      });
      youtubeSuccess = ytRes.success;
      if (!ytRes.success && ytRes.error) errors.push(`YouTube: ${ytRes.error}`);
    } catch (ytErr: any) {
      errors.push(`YouTube Exception: ${ytErr.message}`);
    }

    // 2. TikTok Dağıtımı
    try {
      console.log('[MULTI_PLATFORM] 2/3: TikTok dağıtımı başlatılıyor...');
      const ttRes = await this.uploadToTikTok({
        browser,
        videoPath,
        caption,
      });
      tiktokSuccess = ttRes.success;
      if (!ttRes.success && ttRes.error) errors.push(`TikTok: ${ttRes.error}`);
    } catch (ttErr: any) {
      errors.push(`TikTok Exception: ${ttErr.message}`);
    }

    // 3. Facebook Sayfası Dağıtımı
    try {
      console.log('[MULTI_PLATFORM] 3/3: Facebook Sayfası Reel dağıtımı başlatılıyor...');
      const fbRes = await this.uploadToFacebookPage({
        browser,
        videoPath,
        caption,
      });
      facebookSuccess = fbRes.success;
      if (!fbRes.success && fbRes.error) errors.push(`Facebook: ${fbRes.error}`);
    } catch (fbErr: any) {
      errors.push(`Facebook Exception: ${fbErr.message}`);
    }

    if (isConnected && browser) {
      browser.disconnect();
    }

    console.log(
      `[MULTI_PLATFORM_SUMMARY] Tamamlandı: YouTube=${youtubeSuccess}, TikTok=${tiktokSuccess}, Facebook=${facebookSuccess}`
    );

    return {
      youtube: youtubeSuccess,
      tiktok: tiktokSuccess,
      facebook: facebookSuccess,
      errors,
    };
  }
}
