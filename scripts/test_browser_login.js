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

    // Sayfadaki kullanıcı kimliğini kontrol et
    const pageInfo = await page.evaluate(() => {
      const title = document.title;
      const html = document.body.innerHTML;
      const hasLoginButton = html.includes('Giriş Yap') || html.includes('Log In');
      const hasFeed = document.querySelector('svg[aria-label="Ana Sayfa"]') || document.querySelector('svg[aria-label="Home"]') || document.querySelector('nav');
      
      // Çerezlerdeki kullanıcı adı veya ds_user_id
      const cookies = document.cookie;
      const isAuthCookie = cookies.includes('sessionid');

      return {
        title,
        hasLoginButton,
        isLoggedIn: isAuthCookie && !hasLoginButton,
        url: window.location.href
      };
    });

    console.log('[SONUÇ]', JSON.stringify(pageInfo, null, 2));

    if (pageInfo.isLoggedIn) {
      console.log('🎉 BAŞARILI! Instagram hesabı oturumu AKTİF ve doğrulanmış durumda.');
    } else {
      console.log('⚠️ Henüz oturum tam açılmamış veya giriş ekranında kalmış.');
    }

  } finally {
    if (!isConnected && browser) {
      await browser.close();
    }
  }
}

testLogin().catch(console.error);
