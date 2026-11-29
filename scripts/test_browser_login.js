const puppeteer = require('puppeteer-core');

async function testLogin() {
  console.log('[TEST] Instagram izole tarayıcı oturumu kontrol ediliyor...');
  let browser;
  let isConnected = false;

  // 1. Önce açık olan porta (9222) bağlanmayı dene
  try {
    browser = await puppeteer.connect({ browserURL: 'http://127.0.0.1:9222' });
    isConnected = true;
    console.log('[OK] Açık olan Chrome tarayıcısına (Port 9222) başarıyla bağlandı!');
  } catch (e) {
    console.log('[INFO] Port 9222 açık değil, izole profil diziniyle yeni bir oturum test edilecek...');
  }

  // 2. Eğer açık porta bağlanamadıysa profili doğrudan headless aç
  if (!browser) {
    try {
      browser = await puppeteer.launch({
        executablePath: '/usr/bin/google-chrome',
        headless: 'new',
        userDataDir: '/var/www/instaotomasyon/browser_profiles/acc-main',
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--window-size=1280,900'
        ]
      });
      console.log('[OK] İzole Chrome profili headless olarak başarıyla başlatıldı!');
    } catch (err) {
      console.error('[HATA] Tarayıcı açılamadı (Profil kilitli olabilir):', err.message);
      return;
    }
  }

  try {
    const pages = await browser.pages();
    const page = pages.length > 0 ? pages[0] : await browser.newPage();
    
    console.log('[TEST] Instagram ana sayfası kontrol ediliyor...');
    await page.goto('https://www.instagram.com/', { waitUntil: 'domcontentloaded', timeout: 30000 });

    const cookies = await page.cookies('https://www.instagram.com');
    const cookieNames = cookies.map(c => c.name);
    const hasSessionId = cookieNames.includes('sessionid');
    const dsUser = cookies.find(c => c.name === 'ds_user_id');

    console.log('[COOKIES] Toplam Instagram Çerezi:', cookies.length);
    console.log('[COOKIES] Çerez İsimleri:', cookieNames.join(', '));
    console.log('[AUTH] sessionid mevcut mu?:', hasSessionId ? 'EVET ✅' : 'HAYIR ❌');
    console.log('[AUTH] Instagram Kullanıcı ID (ds_user_id):', dsUser ? dsUser.value : 'Bulunamadı');

    const pageTitle = await page.title();
    console.log('[PAGE] Sayfa Başlığı:', pageTitle);
    console.log('[PAGE] URL:', page.url());

    if (hasSessionId) {
      console.log('🎉 BAŞARILI! Instagram hesabı oturumu AKTİF ve doğrulanmış durumda.');
    } else {
      console.log('⚠️ sessionid çerezi bulunamadı.');
    }

  } finally {
    if (!isConnected && browser) {
      await browser.close();
    }
  }
}

testLogin().catch(console.error);
